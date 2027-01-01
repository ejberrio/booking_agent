"""Feature 066: estadía mínima y abrir o cerrar fechas en Hostex.

Igual que en `test_hostex_prices.py`, el Hostex de estas pruebas sale de la documentación pública:
comprueban las reglas de StayLever, no cómo responde Hostex de verdad.
"""

from __future__ import annotations

import ast
import json
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from app.channels.base import CalendarEntry
from app.channels.errors import AuthError, ChannelError, RequestRejected
from app.channels.hostex import DATES, MIN_STAY, PRICES, HostexAdapter
from app.models.calendar import CalendarDay
from app.models.enums import SyncIssueKind
from app.models.property import UnitType
from app.models.sync import SyncIssue
from app.schemas.pricing import RangeSelection
from app.services import availability_service, min_stay_service, sync_service
from tests.test_hostex_prices import AIRBNB, BOOKING, CHILD, A, Hostex as PriceHostex, day
from tests.test_hostex_prices import client as client  # noqa: F401  (fixture)

pytestmark = pytest.mark.anyio
VRBO = ("vrbo", "V", "COP", 100, False)


class Hostex(PriceHostex):
    """Suma fechas, reservas y restricciones. `lag` = relecturas antes de mostrar lo escrito."""

    def __init__(self, listings=(BOOKING, AIRBNB), *, closed=(), stays=(), through=None, **kw):
        super().__init__(list(listings), **kw)
        self.closed, self.through = set(closed), through or {}
        # (estado, llegada, salida)
        self.stays = [{"status": s, "check_in_date": a and a.isoformat(), "stay_code": f"s{i}",
                       "check_out_date": b and b.isoformat(), "property_id": 7}
                      for i, (s, a, b) in enumerate(stays)]
        self.min_stay: dict = {}
        self.dates: list[dict] = []
        self.rules: list[dict] = []
        self.reads = 0

    def reservations(self, request):
        assert request.url.params["property_id"] == "7"
        return self.fail.get("reservations") or {"reservations": self.stays}

    def availabilities(self, request):
        if request.method == "POST":
            body = json.loads(request.content)
            if code := self.fail.get("open" if body["available"] else "close"):
                return code, None
            self.dates.append(body)
            return {}
        self.reads += 1
        if self.reads > self.lag:
            for x in self.dates:
                days = {date.fromisoformat(d) for d in x["dates"]}
                self.closed = self.closed - days if x["available"] else self.closed | days
        a, b = (date.fromisoformat(request.url.params[k]) for k in ("start_date", "end_date"))
        return {"properties": [{"id": 7, "availabilities": [
            {"date": d.isoformat(), "available": d not in self.closed}
            for d in (a + timedelta(days=i) for i in range((b - a).days + 1))]}]}

    def listings_restrictions(self, request):
        body = json.loads(request.content)
        if code := self.fail.get(body["listing_id"]):
            return code, None
        self.rules.append(body)
        for x in body["restrictions"]:
            a, b = date.fromisoformat(x["start_date"]), date.fromisoformat(x["end_date"])
            for i in range((b - a).days + 1):
                self.min_stay[body["listing_id"], a + timedelta(days=i)] = x["min_stay_on_arrival"]
        return {}

    def listings_calendar(self, request):
        data = super().listings_calendar(request)
        for x in data["listings"]:
            for d in x["calendar"] if not self.lag else []:
                key = x["listing_id"]
                d["restrictions"] = {
                    "min_stay_on_arrival": self.min_stay.get((key, date.fromisoformat(d["date"])), 1),
                    **({"min_stay_through": self.through[key]} if key in self.through else {})}
        return data


def cm(hx, writes=(PRICES, MIN_STAY, DATES), **kw) -> HostexAdapter:
    return HostexAdapter(token="x", retry_base_delay=0, writes=writes, **kw,
                         client=httpx.AsyncClient(transport=httpx.MockTransport(hx)))


def iso(*ns):
    return [day(n).isoformat() for n in ns]


# --- permisos ---


@pytest.mark.parametrize("mine", [(), (PRICES,), (MIN_STAY,), (DATES,)])
async def test_cada_permiso_abre_solo_lo_suyo(mine):
    paths = {PRICES: "listings/prices", MIN_STAY: "listings/restrictions", DATES: "availabilities"}
    hx = Hostex()
    a = cm(hx, mine)
    for kind, path in paths.items():
        if kind not in mine:
            with pytest.raises(ChannelError, match="solo lectura"):
                await a._request("POST", path)
    for path in ("listings/inventories", "reservations", "listings/airbnb/price_and_rules"):
        with pytest.raises(ChannelError, match="solo lectura"):
            await a._request("POST", path)
    results = {PRICES: lambda: a.set_rate("7", A, D(1)), DATES: lambda: a.set_availability_range("7", A, A, 1),
               MIN_STAY: lambda: a.set_min_stay_range("7", A, A, 2)}
    for kind, call in results.items():
        if kind not in mine:
            res = await call()
            assert not res.ok and "no escribe" in res.detail
    assert hx.calls == []


def test_solo_la_prueba_con_datos_de_ejemplo_puede_escribir():
    """Quien active Hostex de verdad cambia esta prueba a propósito, no por descuido."""
    root = Path(__file__).resolve().parents[1]
    found = [f.name for folder in ("app", "scripts") for f in (root / folder).rglob("*.py")
             for node in ast.walk(ast.parse(f.read_text())) if isinstance(node, ast.Call)
             for kw in node.keywords if kw.arg == "writes"]
    assert found == ["hostex_service.py"]


# --- cerrar y abrir ---


async def test_cierra_en_un_solo_envio_y_confirma_releyendo():
    hx = Hostex(lag=2)
    res = await cm(hx).set_availability_range("7", day(0), day(2), 0)
    assert (res.ok, res.verified, res.detail, res.unconfirmed) == (True, True, None, 0)
    assert hx.dates == [{"property_ids": [7], "available": False, "dates": iso(0, 1, 2)}]
    assert hx.reads == 3 and ("GET", "reservations") not in hx.calls


async def test_un_cierre_sin_confirmar_avisa_que_podria_seguir_a_la_venta(session):
    hx = Hostex(lag=99)
    await sync_service.import_remote(session, cm(hx), A, day(1))
    unit = (await session.execute(select(UnitType))).scalar_one()
    run = await sync_service.publish_availability(session, cm(hx), unit_type_id=unit.id, date_from=A,
                                                  date_to=day(1), num_avail=0)
    assert run.status.value == "partial" and len(hx.dates) == 1
    issue = (await session.execute(select(SyncIssue))).scalar_one()
    assert issue.kind is SyncIssueKind.write_unverified
    assert "2 noche(s) todavía figuran abiertas: podrían seguir a la venta" in issue.detail


async def test_cierra_aunque_ya_se_lea_cerrada():
    """Una apertura anterior podría seguir en cola: el último envío debe ser el cierre."""
    hx = Hostex(closed=[A])
    assert (await cm(hx).set_availability_range("7", A, A, 0)).verified
    assert hx.dates[0]["available"] is False


@pytest.mark.parametrize("status", ["accepted", "wait_accept", "wait_pay", "algo_nuevo"])
async def test_no_abre_noches_con_reserva_ni_solicitud(status):
    # Llega la noche 1 y sale la 3: la 3 queda libre. La otra termina justo el primer día.
    hx = Hostex(closed=[day(n) for n in range(5)],
                stays=[(status, day(1), day(3)), (status, day(-3), day(0))])
    res = await cm(hx).set_availability_range("7", day(0), day(4), 1)
    assert hx.dates == [{"property_ids": [7], "available": True, "dates": iso(0, 3, 4)}]
    assert res.ok and not res.verified and res.unconfirmed == 2
    assert res.detail == "2 noche(s) tienen una reserva o una solicitud en Hostex y no se abren"


@pytest.mark.parametrize("status", ["cancelled", "denied", "timeout"])
async def test_una_reserva_que_no_ocupa_no_impide_abrir(status):
    hx = Hostex(closed=[A], stays=[(status, A, day(2))])
    assert (await cm(hx).set_availability_range("7", A, A, 1)).verified


async def test_una_estancia_que_cubre_todo_no_envia_nada():
    hx = Hostex(closed=[A], stays=[("accepted", day(-20), day(40))])
    res = await cm(hx).set_availability_range("7", A, day(1), 1)
    assert hx.dates == [] and not res.ok and res.unconfirmed == 2


async def test_si_no_puede_ver_las_reservas_no_abre_ninguna():
    hx = Hostex(closed=[A], fail={"reservations": (400, None)})
    with pytest.raises(RequestRejected):
        await cm(hx).set_availability_range("7", A, A, 1)
    odd = Hostex(closed=[A], stays=[("accepted", None, day(3))])
    with pytest.raises(RequestRejected, match="no se abre ninguna"):
        await cm(odd).set_availability_range("7", A, A, 1)
    assert hx.dates == odd.dates == []


async def test_cierra_antes_de_abrir_y_si_falla_el_cierre_no_abre():
    wanted = {day(0): True, day(1): False, day(2): True}
    hx = Hostex(closed=[day(0), day(2)])
    done = await cm(hx).write_dates("7", wanted)
    assert [x["available"] for x in hx.dates] == [False, True]
    assert HostexAdapter.dates_result(done).verified

    bad = Hostex(closed=[day(0), day(2)], fail={"close": 422})
    with pytest.raises(RequestRejected):
        await cm(bad).write_dates("7", wanted)
    assert bad.dates == []

    half = Hostex(closed=[day(0), day(2)], fail={"open": 422})
    res = HostexAdapter.dates_result(await cm(half).write_dates("7", wanted))
    assert res.ok and not res.verified and res.unconfirmed == 2 and "no se pudieron abrir 2" in res.detail


@pytest.mark.parametrize(("room", "when", "why"), [
    ("7", date.today() - timedelta(days=1), "desde hoy"),
    ("7", date.today() + timedelta(days=1200), "3 años"),
    ("abc", A, "identificador"),
])
async def test_fechas_o_propiedad_invalidas_no_salen(room, when, why):
    hx = Hostex()
    with pytest.raises(RequestRejected, match=why):
        await cm(hx).set_availability_range(room, when, when, 0)
    assert hx.calls == []


@pytest.mark.parametrize("code", [401, 403])
async def test_clave_de_solo_lectura_no_marca_la_conexion_como_caida(code):
    with pytest.raises(RequestRejected, match="permiso de escritura"):
        await cm(Hostex(fail={"close": code})).set_availability_range("7", A, A, 0)
    with pytest.raises(AuthError):  # leyendo, un 401 sí es una clave rechazada
        await cm(Hostex(fail={"reservations": (401, None)})).set_availability_range("7", A, A, 1)


async def test_bloquear_y_reabrir_desde_el_calendario(session):
    hx = Hostex()
    await sync_service.import_remote(session, cm(hx), A, day(2))
    unit = (await session.execute(select(UnitType))).scalar_one()

    async def run(action):
        sel = RangeSelection(date_from=A, date_to=day(2))
        prev = await availability_service.preview(session, unit_type_id=unit.id, selection=sel, action=action)
        return await availability_service.apply(session, cm(hx), unit_type_id=unit.id, selection=sel,
                                                action=action, fingerprint=prev.fingerprint)

    out = await run("block")
    assert (out.published, out.publish_issues, hx.closed) == (3, 0, {day(0), day(1), day(2)})
    out = await run("open")
    assert (out.published, out.publish_issues, hx.closed) == (3, 0, set())


# --- precio y apertura juntos (extender precios) ---


async def test_abre_solo_despues_de_confirmar_el_precio():
    entries = [CalendarEntry(day(0), day(1), D(300_000), 1), CalendarEntry(day(2), day(2), D(300_000))]
    hx = Hostex(closed=[day(0), day(1), day(2)])
    res = await cm(hx).set_calendar_entries("7", entries)
    assert res.verified and res.detail is None and hx.closed == {day(2)}
    writes = [p for m, p in hx.calls if (m, p) in {("POST", "listings/prices"), ("POST", "availabilities")}]
    assert writes == ["listings/prices"] * 2 + ["availabilities"]

    slow = Hostex(closed=[day(0), day(1)], lag=99)
    assert not (await cm(slow).set_calendar_entries("7", entries)).verified
    assert slow.dates == []


@pytest.mark.parametrize(("kw", "missing", "why"), [
    ({"stays": [("accepted", day(1), day(2))]}, 1, "1 noche(s) tienen una reserva"),
    ({"fail": {"open": 422}}, 2, "rechazó la consulta"),
])
async def test_si_no_abre_el_precio_sigue_confirmado_y_dice_cuantas(kw, missing, why):
    hx = Hostex(closed=[day(0), day(1)], **kw)
    res = await cm(hx).set_calendar_entries("7", [CalendarEntry(day(0), day(1), D(300_000), 1)])
    assert res.ok and res.verified and res.unconfirmed == missing
    assert res.detail.startswith("precio confirmado; ") and why in res.detail


# --- estadía mínima ---


async def test_estadia_minima_por_anuncio_en_tramos():
    hx = Hostex([AIRBNB, BOOKING, CHILD, VRBO])
    writes = await cm(hx).write_min_stay("7", {day(0): 2, day(1): 2, day(2): 3, day(5): 3})
    assert [(w.listing.listing_id, w.status) for w in writes] == [
        ("A", "confirmed"), ("B", "confirmed"), ("A-plan", "skipped"), ("V", "skipped")]
    assert [b["listing_id"] for b in hx.rules] == ["B", "A"]
    assert hx.rules[0]["restrictions"] == [
        {"start_date": day(a).isoformat(), "end_date": day(b).isoformat(), "min_stay_on_arrival": n}
        for a, b, n in ((0, 1, 2), (2, 2, 3), (5, 5, 3))]
    res = HostexAdapter.min_stay_result(writes)
    # El plan copiado de Airbnb no se menciona (Airbnb sí la recibió); Vrbo sí.
    assert res.verified and res.detail == "StayLever no cambia la estadía mínima de Vrbo"


async def test_ida_y_vuelta_de_la_estadia_minima(session):
    hx = Hostex([VRBO, AIRBNB])  # el precio podría leerse de Vrbo; la estadía mínima, no
    await sync_service.import_remote(session, cm(hx), A, day(2))
    unit = (await session.execute(select(UnitType))).scalar_one()
    out = await min_stay_service.apply_range(session, cm(hx), unit_type_id=unit.id, date_from=A,
                                             date_to=day(1), nights=4, today=date.today())
    assert out["verified"]
    run = await sync_service.import_remote(session, cm(hx), A, day(2))
    assert run.issue_count == 0
    rows = (await session.execute(select(CalendarDay.min_stay).order_by(CalendarDay.date))).scalars()
    assert list(rows) == [4, 4, 1]


async def test_si_el_canal_exige_mas_noches_por_otra_regla_lo_dice():
    hx = Hostex(through={"B": 5})
    res = await cm(hx).set_min_stay_range("7", A, day(1), 2)
    assert res.ok and not res.verified
    assert res.detail == "Booking.com conserva otra regla que exige más noches: cámbiala en Hostex"
    assert "min_stay_through" not in json.dumps(hx.rules)
    assert (await cm(Hostex(through={"B": 5})).set_min_stay_range("7", A, A, 5)).verified


async def test_estadia_minima_que_no_se_ve_o_falla_en_un_canal():
    slow = await cm(Hostex(lag=99)).set_min_stay_range("7", A, A, 3)
    assert slow.ok and not slow.verified and "todavía no la muestra en Booking.com, Airbnb" in slow.detail
    part = await cm(Hostex(fail={"A": 422})).set_min_stay_range("7", A, A, 3)
    assert not part.ok and "enviada a Booking.com, pero no a Airbnb" in part.detail
    first = Hostex(fail={"B": 422})
    with pytest.raises(RequestRejected):
        await cm(first).set_min_stay_range("7", A, A, 3)
    assert first.rules == []


@pytest.mark.parametrize(("listings", "nights", "why"), [
    ([VRBO, CHILD], 2, "ningún anuncio"), ([], 2, "ningún anuncio"), ([BOOKING], 0, "al menos una")])
async def test_estadia_minima_invalida_no_sale(listings, nights, why):
    hx = Hostex(listings)
    with pytest.raises(RequestRejected, match=why):
        await cm(hx).set_min_stay_range("7", A, A, nights)
    assert hx.rules == []


# --- la prueba del ambiente de pruebas ---

URL = "/connection/hostex/demo-write"


async def send(api, action, scenario="ok", **kw):
    # Lejos de las reservas de ejemplo.
    a = date.today() + timedelta(days=60)
    return await api.post(URL, json={"action": action, "scenario": scenario, "date_from": a.isoformat(),
                                        "date_to": (a + timedelta(days=2)).isoformat(), **kw})


async def test_demostracion_de_fechas(client):  # noqa: F811
    def nights(r):
        return [(d["before"], d["after"], d["status"]) for d in r["days"]]

    r = (await send(client, "block")).json()
    assert r["confirmed"] and nights(r) == [(True, False, "confirmed")] * 3
    r = (await send(client, "open")).json()
    assert r["confirmed"] and nights(r) == [(False, True, "confirmed")] * 3
    r = (await send(client, "open", "booked")).json()
    assert not r["confirmed"] and "1 noche(s) tienen una reserva" in r["detail"]
    assert nights(r) == [(False, False, "occupied")] + [(False, True, "confirmed")] * 2
    r = (await send(client, "block", "slow")).json()
    assert nights(r) == [(True, True, "pending")] * 3 and "seguir a la venta" in r["detail"]
    r = (await send(client, "block", "rejected")).json()
    assert not r["sent"] and "rechazó" in r["detail"] and r["days"] == []


async def test_demostracion_de_estadia_minima(client):  # noqa: F811
    async def rows(scenario):
        r = (await send(client, "min_stay", scenario, nights=4)).json()
        return r, {x["channel"]: (x["status"], x["after"]) for x in r["listings"]}

    r, got = await rows("ok")
    assert r["confirmed"] and got["booking"] == got["airbnb"] == ("confirmed", "4")
    assert got["vrbo"][0] == "skipped" and "Vrbo" in r["detail"]
    r, got = await rows("stricter")
    assert not r["confirmed"] and got["booking"] == ("stricter", "30") and got["airbnb"][0] == "confirmed"
    r, got = await rows("partial")
    assert got["airbnb"][0] == "rejected" and "pero no a Airbnb" in r["detail"]
    r, got = await rows("slow")
    assert got["booking"][0] == got["airbnb"][0] == "pending" and not r["confirmed"]


async def test_la_demostracion_pide_lo_que_falta(client):  # noqa: F811
    assert (await send(client, "price")).status_code == 422
    assert (await send(client, "min_stay")).status_code == 422
    assert (await send(client, "block", "currency")).status_code == 422
    assert (await send(client, "borrar")).status_code == 422
