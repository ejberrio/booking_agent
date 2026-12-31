"""Feature 065: envío de precios a Hostex.

El Hostex de estas pruebas está hecho con la documentación pública. Comprueban las reglas de
StayLever; no son evidencia de cuánto tarda Hostex ni de cómo responde de verdad.
"""

from __future__ import annotations

import json
import re
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from app.channels.base import CalendarEntry
from app.channels.errors import ChannelError, RequestRejected
from app.channels.hostex import HostexAdapter, Ratio
from app.core.context import RequestContext, require_ctx
from app.db.session import get_session
from app.main import app
from app.models.calendar import Rate
from app.models.enums import SyncIssueKind
from app.models.property import UnitType
from app.models.sync import SyncIssue
from app.services import hostex_service, sync_service

pytestmark = pytest.mark.anyio
A = date.today() + timedelta(days=10)


def day(n: int) -> date:
    return A + timedelta(days=n)


class Hostex:
    """Un Hostex con memoria. `lag` = relecturas del calendario antes de mostrar lo escrito."""

    def __init__(self, listings, *, lag=0, fail=None, available=True):
        # (canal, anuncio, moneda, proporción | None = no informada, solo lectura)
        self.listings, self.lag, self.fail, self.available = listings, lag, fail or {}, available
        self.saved: dict = {}
        self.queue: list = []
        self.sent: list[dict] = []
        self.calls: list[tuple[str, str]] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path.rsplit("/v3/", 1)[-1]
        self.calls.append((request.method, path))
        reply = getattr(self, path.replace("/", "_"))(request)
        code, data = reply if isinstance(reply, tuple) else (200, reply)
        return httpx.Response(200, json={"error_code": code, "request_id": "RT1", "data": data})

    def properties(self, _):
        return {"total": 1, "properties": [{"id": 7, "title": "Apto", "channels": [
            {"channel_type": c, "listing_id": i, "currency": m} for c, i, m, _, _ in self.listings]}]}

    def pricing_ratios(self, request):
        assert request.url.params["property_id"] == "7"
        return {"channels": [{"channel_type": c, "listing_id": i, "ratio": r, "readonly": ro}
                             for c, i, _, r, ro in self.listings if r is not None]}

    def reservations(self, _):
        return {"reservations": []}

    def availabilities(self, request):
        assert request.method == "GET", "abrir o cerrar fechas no es de esta entrega"
        a, b = (date.fromisoformat(request.url.params[k]) for k in ("start_date", "end_date"))
        return {"properties": [{"id": 7, "availabilities": [
            {"date": (a + timedelta(days=i)).isoformat(), "available": self.available}
            for i in range((b - a).days + 1)]}]}

    def listings_prices(self, request):
        body = json.loads(request.content)
        if code := self.fail.get(body["listing_id"]):
            return code, None
        self.sent.append(body)
        self.queue.append([self.lag, body])
        return {}

    def listings_calendar(self, request):
        for item in list(self.queue):
            if item[0] <= 0:
                self.queue.remove(item)
                for x in item[1]["prices"]:
                    assert type(x["price"]) is int
                    a, b = date.fromisoformat(x["start_date"]), date.fromisoformat(x["end_date"])
                    for i in range((b - a).days + 1):
                        self.saved[item[1]["listing_id"], a + timedelta(days=i)] = x["price"]
            item[0] -= 1
        body = json.loads(request.content)
        a, b = date.fromisoformat(body["start_date"]), date.fromisoformat(body["end_date"])
        return {"listings": [{**x, "calendar": [
            {"date": d.isoformat(), "price": self.saved.get((x["listing_id"], d), 0), "inventory": 1}
            for d in (a + timedelta(days=i) for i in range((b - a).days + 1))]}
            for x in body["listings"]]}


BOOKING, AIRBNB = ("booking.com", "B", "COP", 100, False), ("airbnb", "A", "COP", 110, False)
CHILD = ("airbnb", "A-plan", "COP", -1, True)


def cm(hx: Hostex, **kw) -> HostexAdapter:
    return HostexAdapter(token="x", retry_base_delay=0, price_writes=True, **kw,
                         client=httpx.AsyncClient(transport=httpx.MockTransport(hx)))


# --- ida y vuelta ---


def test_deshacer_la_proporcion_es_exacto_desde_100():
    for percent in (100, D("100.5"), 107, 110, 115, D("123.45"), 200):
        ratio = Ratio(D(percent))
        assert all(ratio.undo(ratio.apply(D(p))) == p for p in (*range(1, 400), 329_999, 1_234_567))
    assert Ratio(D("123.450")).label == "123.45"
    low = Ratio(D(50))  # por esto no se escribe si todos están por debajo de 100
    assert low.apply(D(9)) == low.apply(D(10)) and low.undo(low.apply(D(9))) != 9


@pytest.mark.parametrize("listings", [
    [AIRBNB, BOOKING, CHILD],
    [CHILD, ("booking.com", "B", "COP", 117, False), ("airbnb", "A", "COP", 123.45, False)],
    [("booking.com", "B", "COP", 85, False), ("airbnb", "A", "COP", 100, False)],
    [("booking.com", "B", "COP", -1, True), AIRBNB],
])
async def test_lo_publicado_no_abre_diferencias_en_la_siguiente_sincronizacion(session, listings):
    hx = Hostex(listings)
    await sync_service.import_remote(session, cm(hx), A, day(3))
    unit = (await session.execute(select(UnitType))).scalar_one()
    for i, price in enumerate((333_333, 333_333, 401_001, 299_999)):
        session.add(Rate(unit_type_id=unit.id, date=day(i), base_price=D(price)))
        run = await sync_service.publish_price(session, cm(hx), unit_type_id=unit.id,
                                               date_from=day(i), date_to=day(i), price=D(price))
        assert run.status.value == "success"
    run = await sync_service.import_remote(session, cm(hx), A, day(3))
    assert (run.issue_count, run.created_count, run.updated_count) == (0, 0, 0)
    assert "A-plan" not in {b["listing_id"] for b in hx.sent}


async def test_la_comprobacion_distingue_solo_lectura_de_proporcion_sin_informar():
    async def first(listings):
        hx = Hostex(listings)
        hx.channel_accounts = lambda _: {"channel_accounts": [], "total": 0}
        hx.room_types = lambda _: {"room_types": [], "total": 0}
        (p,) = (await hostex_service.check(cm(hx)))["properties"]
        return p["listings"][0], "no_ratio" in p["flags"]

    row, flag = await first([CHILD, BOOKING])
    assert (row["readonly"], row["ratio"], flag) == (True, None, False)
    row, flag = await first([("airbnb", "A", "COP", None, False), BOOKING])
    assert (row["readonly"], row["ratio"], flag) == (False, None, True)


async def test_un_envio_por_anuncio_con_tramos_y_el_de_referencia_primero():
    hx = Hostex([AIRBNB, BOOKING, CHILD])
    res = await cm(hx).set_calendar_entries("7", [
        CalendarEntry(day(0), day(2), D(300_000)), CalendarEntry(day(3), day(3), D(300_000)),
        CalendarEntry(day(4), day(5), D(350_005)), CalendarEntry(day(8), day(8), D(350_005))])
    assert (res.ok, res.verified, res.detail) == (True, True, None)

    def body(kind, ref, low, high):
        return {"channel_type": kind, "listing_id": ref, "prices": [
            {"start_date": day(a).isoformat(), "end_date": day(b).isoformat(), "price": p}
            for a, b, p in ((0, 3, low), (4, 5, high), (8, 8, high))]}

    assert hx.sent == [body("booking.com", "B", 300_000, 350_005),
                       body("airbnb", "A", 330_000, 385_006)]  # 385.005,5 se redondea hacia arriba


# --- confirmación ---


async def test_espera_a_que_el_precio_se_vea():
    hx = Hostex([BOOKING, AIRBNB], lag=2)
    assert (await cm(hx).set_rate("7", A, D(300_000))).verified
    assert hx.calls.count(("POST", "listings/calendar")) == 3


async def test_si_no_se_ve_queda_sin_confirmar_y_no_se_reenvia(session):
    hx = Hostex([BOOKING, AIRBNB], lag=99)
    await sync_service.import_remote(session, cm(hx), A, A)
    unit = (await session.execute(select(UnitType))).scalar_one()
    run = await sync_service.publish_price(session, cm(hx), unit_type_id=unit.id, date_from=A,
                                           date_to=A, price=D(300_000))
    assert run.status.value == "partial" and len(hx.sent) == 2
    issue = (await session.execute(select(SyncIssue))).scalar_one()
    assert issue.kind is SyncIssueKind.write_unverified
    assert issue.detail == ("Hostex recibió el precio, pero todavía no lo muestra en Booking.com, Airbnb")


async def test_si_la_relectura_falla_no_se_da_por_error_ni_por_confirmado():
    hx = Hostex([BOOKING])
    hx.listings_calendar = lambda _: (400, None)
    res = await cm(hx).set_rate("7", A, D(300_000))
    assert res.ok and not res.verified and len(hx.sent) == 1


# --- fallas ---


async def test_si_falla_el_de_referencia_no_se_envia_a_los_demas():
    hx = Hostex([AIRBNB, BOOKING], fail={"B": 422})
    with pytest.raises(RequestRejected):
        await cm(hx).set_rate("7", A, D(300_000))
    assert hx.sent == []


@pytest.mark.parametrize(("code", "reached"), [(422, ["B", "E"]), (420, ["B"])])
async def test_si_falla_una_parte_dice_cual(code, reached):
    hx = Hostex([AIRBNB, BOOKING, ("expedia", "E", "COP", 100, False)], fail={"A": code})
    res = await cm(hx).set_rate("7", A, D(300_000))
    assert not res.ok and not res.verified
    assert [b["listing_id"] for b in hx.sent] == reached  # sin plan, el tercero ni se intenta
    assert "precio enviado a Booking.com" in res.detail and "no a Airbnb" in res.detail


@pytest.mark.parametrize("code", [401, 403])
async def test_clave_de_solo_lectura_tiene_su_propio_aviso(code):
    hx = Hostex([BOOKING], fail={"B": code})
    # No es AuthError: eso marcaría la conexión como caída, y para leer sirve.
    with pytest.raises(RequestRejected, match="permiso de escritura"):
        await cm(hx).set_rate("7", A, D(300_000))


@pytest.mark.parametrize(("listings", "price", "when", "why"), [
    ([BOOKING, ("airbnb", "A", "USD", 100, False)], 300_000, A, "monedas"),
    ([("booking.com", "B", None, 100, False)], 300_000, A, "monedas"),
    ([("booking.com", "B", "USD", -1, True), AIRBNB], 300_000, A, "monedas"),
    ([BOOKING], D("300000.5"), A, "enteros"),
    ([BOOKING], 0, A, "enteros"),
    ([BOOKING], 300_000, date.today() + timedelta(days=1200), "3 años"),
    ([("booking.com", "B", "COP", 90, False)], 300_000, A, "menor que"),
    ([("booking.com", "B", "COP", None, False)], 300_000, A, "ningún anuncio"),
    ([("booking.com", "B", "COP", 0, False)], 300_000, A, "ningún anuncio"),
    ([("hostex_direct", "H", "COP", 100, False)], 300_000, A, "ningún anuncio"),
    ([], 300_000, A, "ningún anuncio"),
])
async def test_ante_la_duda_no_envia_nada(listings, price, when, why):
    hx = Hostex(listings)
    with pytest.raises(RequestRejected, match=why):
        await cm(hx).set_rate("7", when, D(price))
    assert hx.sent == []


# --- lo que sigue sin escribirse ---


async def test_no_abre_fechas_y_avisa_cuantas_faltan():
    entries = [CalendarEntry(day(0), day(2), D(300_000), 1)]
    hx = Hostex([BOOKING], available=False)
    res = await cm(hx).set_calendar_entries("7", entries)
    assert res.verified and res.unconfirmed == 3 and "3 noche(s)" in res.detail
    assert ("POST", "availabilities") not in hx.calls
    ready = await cm(Hostex([BOOKING])).set_calendar_entries("7", entries)
    assert ready.verified and not ready.unconfirmed and ready.detail is None


async def test_con_permiso_solo_se_escriben_precios():
    hx = Hostex([BOOKING])
    a = cm(hx)
    for method, path in (("POST", "availabilities"), ("POST", "listings/restrictions"),
                         ("POST", "listings/inventories"), ("POST", "reservations")):
        with pytest.raises(ChannelError, match="solo lectura"):
            await a._request(method, path)
    for res in (await a.set_availability_range("7", A, A, 1), await a.set_min_stay_range("7", A, A, 2),
                await a.set_channel_price_adjustment("7", "airbnb", D("1.1"))):
        assert not res.ok and "no escribe" in res.detail
    assert hx.calls == []


def test_solo_la_prueba_con_datos_de_ejemplo_puede_escribir():
    """Quien active Hostex de verdad cambia esta prueba a propósito, no por descuido."""
    root = Path(__file__).resolve().parents[1]
    found = [f.name for folder in ("app", "scripts") for f in (root / folder).rglob("*.py")
             for _ in re.findall(r"price_writes\s*=\s*True(?!`)", f.read_text())]
    assert found == ["hostex_service.py"]


# --- la prueba del ambiente de pruebas ---


@pytest_asyncio.fixture
async def client(session, monkeypatch):
    import app.api.routes.connection as routes

    monkeypatch.setattr(routes.settings, "channel_mode", "simulated")

    async def _override():
        yield session

    app.dependency_overrides[get_session] = _override
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


URL = "/connection/hostex/demo-price"


def payload(scenario="ok", **kw):
    return {"price": 350000, "date_from": A.isoformat(), "date_to": day(2).isoformat(),
            "scenario": scenario, **kw}


async def test_demostracion_de_cada_caso(client):
    r = (await client.post(URL, json=payload())).json()
    assert r["sent"] and r["confirmed"] and r["matches"] and r["nights"] == 3
    assert D(r["read_back"]) == 350_000
    rows = {x["channel"]: x for x in r["listings"]}
    assert (rows["booking"]["sent"], rows["airbnb"]["sent"]) == ("350000", "385000")
    assert rows["booking"]["status"] == rows["airbnb"]["status"] == "confirmed"
    assert rows["vrbo"]["status"] == "skipped" and rows["vrbo"]["before"] == rows["vrbo"]["after"]

    assert (rows["booking"]["ratio"], rows["airbnb"]["ratio"], rows["vrbo"]["ratio"]) == (
        "100", "110", None)

    slow = (await client.post(URL, json=payload("slow"))).json()
    assert not slow["confirmed"] and not slow["matches"]
    assert all(x["after"] == x["before"] for x in slow["listings"])

    part = (await client.post(URL, json=payload("partial"))).json()
    assert {x["channel"]: x["status"] for x in part["listings"]} == {
        "booking": "confirmed", "airbnb": "rejected", "vrbo": "skipped"}

    for body, word in ((payload("currency"), "monedas"), (payload(price=350000.5), "enteros")):
        no = (await client.post(URL, json=body)).json()
        assert not no["sent"] and word in no["detail"] and no["listings"] == []


async def test_la_demostracion_valida_las_fechas(client):
    past = (date.today() - timedelta(days=1)).isoformat()
    for bad in ({"date_from": past}, {"date_to": day(-1).isoformat()}, {"date_to": day(60).isoformat()}):
        assert (await client.post(URL, json=payload(**bad))).status_code == 422


async def test_la_demostracion_no_existe_en_produccion(client, monkeypatch):
    import app.api.routes.connection as routes

    monkeypatch.setattr(routes.settings, "channel_mode", "real")
    assert (await client.post(URL, json=payload())).status_code == 404
    monkeypatch.setattr(routes.settings, "channel_mode", "simulated")
    app.dependency_overrides[require_ctx] = lambda: RequestContext(account_id=1, user_id=5)
    assert (await client.post(URL, json=payload())).status_code == 403
