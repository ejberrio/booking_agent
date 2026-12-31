"""Feature 063: lector de Hostex (Open API v3) y la comprobación de la conexión.

Las respuestas de estas pruebas siguen la documentación pública; NO se han contrastado con una
cuenta real. Prueban que StayLever interpreta bien lo documentado, no que Hostex se comporte así.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from decimal import Decimal as D

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from app.channels.base import ChannelManager
from app.channels.errors import AuthError, ChannelError, PlanRequired, RateLimited, RequestRejected
from app.channels.hostex import HostexAdapter, reference_listing
from app.channels.hostex_demo import demo_client
from app.core.context import RequestContext, require_ctx
from app.db.session import get_session
from app.main import app
from app.models.booking import Booking
from app.models.property import Property
from app.models.sync import ChannelManagerConnection
from app.services import hostex_service, messages_service, secret_service, sync_service

pytestmark = pytest.mark.anyio
TODAY = date.today()
TOKEN = "CLAVE-SECRETA-HOSTEX"


def ok(**data):
    return httpx.Response(200, json={"request_id": "RT1", "error_code": 200, "error_msg": "Done.",
                                     "data": data})


def fail(code):
    return httpx.Response(200, json={
        "request_id": "RT9", "error_code": code, "error_msg": f"{TOKEN} guest@example.com"})


def cm(handler, **kw) -> HostexAdapter:
    return HostexAdapter(token=TOKEN, retry_base_delay=0,
                         client=httpx.AsyncClient(transport=httpx.MockTransport(handler)), **kw)


def prop(pid=7, channels=(("airbnb", "A1", "USD"), ("booking.com", "B1-R1", "COP"))):
    return {"id": pid, "title": "Apto", "address": "", "latitude": "6.15", "longitude": None,
            "channels": [{"channel_type": c, "listing_id": i, "currency": m} for c, i, m in channels]}


def stay(code, status="accepted", **kw):
    return {"reservation_code": "0-1", "stay_code": code, "property_id": 7,
            "channel_type": "airbnb", "status": status, "check_in_date": "2027-02-01",
            "check_out_date": "2027-02-03", "guest_name": "Ana Pérez", "guest_phone": "3001234567",
            "guest_email": "ana@example.com", "check_in_details": {"lock_code": "9988"},
            "rates": {"total_rate": {"currency": "COP", "amount": 900},
                      "rate": {"currency": "COP", "amount": 300},
                      "commission": {"currency": "COP", "amount": 45}}, **kw}


# --- transporte ---


@pytest.mark.parametrize(("code", "error", "calls"), [
    (401, AuthError, 1), (420, PlanRequired, 1), (400, RequestRejected, 1), (403, RequestRejected, 1),
    (404, RequestRejected, 1), (422, RequestRejected, 1), (501, RequestRejected, 1), (500, ChannelError, 3), (429, RateLimited, 3),
])
async def test_los_errores_llegan_con_http_200_y_solo_se_reintenta_lo_que_sirve(
    code, error, calls, caplog
):
    seen = []

    def handler(request):
        seen.append(request.headers["Hostex-Access-Token"])
        return fail(code)

    with pytest.raises(error) as exc:
        await cm(handler).get_properties()
    assert type(exc.value) is error and seen == [TOKEN] * calls
    # Lo suficiente para diagnosticar, sin la clave ni la respuesta.
    for text in (str(exc.value), caplog.text):
        assert str(code) in text and "RT9" in text
        assert TOKEN not in text and "example.com" not in text


async def test_limite_largo_o_por_errores_no_espera():
    for headers in ({"Retry-After": "3600"}, {"X-RateLimit-Scope": "endpoint_error"}):
        seen = []

        def handler(request, headers=headers, seen=seen):
            seen.append(1)
            return httpx.Response(200, headers=headers, json={"error_code": 429})

        with pytest.raises(RateLimited):
            await cm(handler).get_properties()
        assert len(seen) == 1


async def test_se_recupera_de_una_falla_pasajera_y_de_una_respuesta_que_no_es_json():
    replies = [httpx.Response(502, text="<html>"), fail(503), ok(properties=[prop()], total=1)]
    assert [p.external_id for p in await cm(lambda r: replies.pop(0)).get_properties()] == ["7"]


async def test_sin_permiso_ninguna_escritura_sale_hacia_hostex():
    """Como lo construyen la fábrica y la comprobación. Con permiso: `test_hostex_prices.py`."""

    def handler(request):  # pragma: no cover — no debe llamarse
        raise AssertionError("salió una petición")

    a = cm(handler)
    for method, path in (("POST", "listings/prices"), ("POST", "availabilities"),
                         ("POST", "listings/restrictions"), ("POST", "conversations/1"),
                         ("DELETE", "properties"), ("POST", "reservations")):
        with pytest.raises(ChannelError, match="solo lectura"):
            await a._request(method, path)
    for res in (await a.set_rate("7", TODAY, D(1)), await a.set_rate_range("7", TODAY, TODAY, D(1)),
                await a.set_availability_range("7", TODAY, TODAY, 1),
                await a.set_calendar_entries("7", []),
                await a.set_min_stay_range("7", TODAY, TODAY, 2),
                await a.set_channel_price_adjustment("7", "airbnb", D("1.1")),
                await a.disable_fixed_price(1, "7")):
        assert not res.ok and not res.verified and "no escribe" in res.detail
    assert isinstance(a, ChannelManager) and not messages_service.supports(a)


# --- propiedades, precios y disponibilidad ---


async def test_pagina_hasta_el_total():
    offsets = []

    def handler(request):
        offset = int(request.url.params["offset"])
        offsets.append(offset)
        n = 100 if offset == 0 else 5
        return ok(properties=[prop(offset + i + 1) for i in range(n)], total=105)

    assert len(await cm(handler).get_properties()) == 105 and offsets == [0, 100]


async def test_la_moneda_y_los_precios_salen_del_mismo_anuncio():
    asked = []

    def handler(request):
        path = request.url.path
        if path.endswith("/properties"):
            return ok(properties=[prop()], total=1)
        if path.endswith("/availabilities"):
            return ok(properties=[{"id": 7, "availabilities": [
                {"date": TODAY.isoformat(), "available": True},
                {"date": (TODAY + timedelta(days=1)).isoformat(), "available": False}]}])
        if path.endswith("/pricing_ratios"):
            return ok(channels=[])
        body = json.loads(request.content)
        asked.extend(body["listings"])
        return ok(listings=[{**x, "calendar": [
            {"date": TODAY.isoformat(), "price": 350000, "inventory": 1,
             "restrictions": {"min_stay_on_arrival": 2, "min_stay_through": 3}},
            {"date": (TODAY + timedelta(days=1)).isoformat(), "price": 0, "inventory": 1},
        ]} for x in body["listings"]])

    a = cm(handler)
    (p,) = await a.get_properties()
    assert (p.currency, p.latitude, p.longitude, p.address) == ("COP", 6.15, None, None)
    assert [(r.external_id, r.units_count) for r in p.rooms] == [("7", 1)]
    rates = await a.get_rates("7", TODAY, TODAY + timedelta(days=5))
    # El de Airbnb está en USD: leerlo como pesos sería un precio 4.000 veces menor.
    assert asked == [{"channel_type": "booking.com", "listing_id": "B1-R1"}]
    assert [(r.price, r.available, r.min_stay) for r in rates] == [(D(350000), 1, 3), (D(0), 0, None)]


async def test_sin_moneda_o_sin_anuncios_no_se_supone_nada():
    a = cm(lambda r: ok(properties=[prop(7, ()), prop(8, (("airbnb", "A", None),))], total=2))
    assert [p.currency for p in await a.get_properties()] == ["", ""]
    assert reference_listing(await a.listings("7")) is None


# --- reservas ---


async def test_reservas_solo_las_reales_por_estancia_y_sin_datos_de_mas():
    params = {}

    def handler(request):
        params.update(request.url.params)
        return ok(reservations=[
            stay("0-1-a"), stay("0-1-b"),  # un pedido con dos estancias
            stay("0-2", "cancelled", channel_type="booking.com"),
            stay("0-3", "wait_accept"), stay("0-4", "wait_pay"),
            stay("0-5", "denied"), stay("0-6", "timeout"),
            stay("0-7", property_id=0),  # sin asignar
            stay("0-8", channel_type="booking_site"),  # la web propia NO es Booking.com
        ])

    got = await cm(handler).get_bookings("7", date(2026, 1, 1))
    assert [(b.external_id, b.status, b.channel) for b in got] == [
        ("0-1-a", "confirmed", "airbnb"), ("0-1-b", "confirmed", "airbnb"),
        ("0-2", "cancelled", "booking"), ("0-8", "confirmed", "direct")]
    assert (got[0].amount, got[0].commission, got[0].currency) == (D(300), D(45), "COP")
    assert got[0].guest_name == "Ana Pérez"
    for private in ("3001234567", "ana@example.com", "9988"):
        assert private not in repr(got)
    assert params["property_id"] == "7" and params["start_check_out_date"] == "2026-01-01"
    assert date.fromisoformat(params["end_check_out_date"]) > TODAY + timedelta(days=900)


async def test_comision_en_otra_moneda_no_se_mezcla():
    rates = {"rate": {"currency": "COP", "amount": 300}, "commission": {"currency": "USD", "amount": 9}}
    (b,) = await cm(lambda r: ok(reservations=[stay("x", rates=rates)])).get_bookings("7")
    assert (b.amount, b.commission) == (D(300), None)


async def test_la_sincronizacion_entiende_lo_que_entrega_el_adaptador(session):
    a = HostexAdapter(token="demo", client=demo_client(), retry_base_delay=0)
    run = await sync_service.import_remote(session, a, TODAY, TODAY + timedelta(days=10))
    assert run.status.value == "success" and run.issue_count == 0
    p = (await session.execute(select(Property))).scalar_one()
    assert (p.external_ref, p.currency) == ("1001", "COP")
    rows = (await session.execute(select(Booking).order_by(Booking.external_ref))).scalars().all()
    assert [(b.external_ref, b.channel_kind.value, b.status.value) for b in rows] == [
        ("0-DEMO1", "airbnb", "confirmed"), ("0-DEMO2", "booking", "confirmed"),
        ("0-DEMO3", "booking", "cancelled"), ("0-DEMO5", "airbnb", "confirmed")]


# --- la comprobación ---


async def test_resumen_sin_datos_de_huespedes_y_con_avisos():
    def handler(request):
        path = request.url.path
        if path.endswith("/properties"):
            return ok(properties=[prop(), prop(8, ())], total=2)
        if path.endswith("/channel_accounts"):
            return ok(channel_accounts=[{"channel_type": "airbnb", "auth_status": "disconnected",
                                         "username": "dueno@example.com"}], total=1)
        if path.endswith("/room_types"):
            return ok(room_types=[{"id": 1, "properties": [{"id": 8}]}], total=1)
        if path.endswith("/reservations"):
            return ok(reservations=[stay("a"), stay("b", "cancelled")])
        if path.endswith("/availabilities"):
            assert request.url.params["property_ids"] == "7,8"
            return ok(properties=[{"id": 7, "availabilities": [
                {"date": TODAY.isoformat(), "available": True}]}])
        return ok(listings=[{**x, "calendar": [{"date": TODAY.isoformat(), "price": 10}]}
                            for x in json.loads(request.content)["listings"]])

    r = await hostex_service.check(cm(handler), date(2027, 1, 1) if TODAY < date(2027, 1, 1) else TODAY)
    text = json.dumps(r)
    assert "Ana" not in text and "example.com" not in text and TOKEN not in text
    assert r["channels"] == [{"channel": "airbnb", "status": "disconnected"}]
    one, two = r["properties"]
    assert "mixed_currency" in one["flags"] and [x["reference"] for x in one["listings"]] == [False, True]
    assert one["bookings"]["cancelled"] == 1 and one["bookings"]["with_amount"] == 1
    assert two["flags"] == ["no_listings", "room_type"] and two["currency"] is None


async def test_una_consulta_que_falla_no_tumba_las_demas():
    def handler(request):
        path = request.url.path
        if path.endswith("/properties"):
            return ok(properties=[prop()], total=1)
        if path.endswith("/reservations"):
            return ok(reservations=[{**stay("a"), "rates": "otra cosa"}])
        if path.endswith("/availabilities"):
            return ok(properties=[{"id": 7, "availabilities": [
                {"date": TODAY.isoformat(), "available": True}]}])
        return fail(400)

    r = await hostex_service.check(cm(handler))
    assert {u["part"]: u["detail"] for u in r["unread"]} == {
        "channels": "Hostex rechazó la consulta (código 400, ref. RT9)",
        "room_types": "Hostex rechazó la consulta (código 400, ref. RT9)",
        "prices": "Hostex rechazó la consulta (código 400, ref. RT9)",
        "ratios": "Hostex rechazó la consulta (código 400, ref. RT9)",
        "bookings": "respuesta con una forma inesperada"}
    assert r["channels"] is None and r["properties"][0]["bookings"] is None
    assert r["properties"][0]["free_nights"] == 1 and "no_prices" not in r["properties"][0]["flags"]

    def expired(request):
        return ok(properties=[prop()], total=1) if request.url.path.endswith("/properties") else fail(420)

    with pytest.raises(PlanRequired):  # esto afecta a todo: se detiene
        await hostex_service.check(cm(expired))


@pytest_asyncio.fixture
async def client(session, monkeypatch):
    import app.api.routes.connection as routes

    monkeypatch.setattr(routes.settings, "channel_mode", "real")
    monkeypatch.setattr(routes.settings, "beds24_api_key", None)
    secret_service._cache.clear()

    def fake(_s, token=None):
        good = (token or secret_service.get_secret(hostex_service.SECRET, 1)) == TOKEN
        return HostexAdapter(token="demo" if good else "vencida", client=demo_client(),
                             retry_base_delay=0)

    monkeypatch.setattr(routes.hostex_service, "adapter", fake)

    async def _override():
        yield session

    app.dependency_overrides[get_session] = _override
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()
    secret_service._cache.clear()


async def test_comprobar_guarda_la_clave_solo_si_sirve_y_no_cambia_la_conexion(client, session):
    url = "/connection/hostex/check"
    assert (await client.post(url, json={})).status_code == 422  # aún no hay clave
    assert (await client.post(url, json={"token": "con espacio"})).status_code == 422
    bad = await client.post(url, json={"token": "otra"})
    assert bad.status_code == 422 and "rechazó" in bad.json()["detail"]
    assert (await client.get("/connection/hostex")).json()["has_token"] is False
    good = await client.post(url, json={"token": f" {TOKEN} "})
    assert good.status_code == 200 and TOKEN not in good.text and "ejemplo" in good.text
    assert "Huésped" not in good.text
    assert (await client.get("/connection/hostex")).json()["has_token"] is True
    assert (await client.post(url, json={})).status_code == 200  # con la guardada
    # Nada de la cuenta cambió: ni propiedades, ni reservas, ni la conexión.
    for model in (Property, Booking, ChannelManagerConnection):
        assert (await session.execute(select(model))).first() is None


async def test_respuesta_con_otra_forma_es_un_aviso_claro(client, monkeypatch):
    import app.api.routes.connection as routes

    monkeypatch.setattr(routes.hostex_service, "adapter",
                        lambda s, t=None: cm(lambda r: ok(properties=[{"id": 1, "channels": ["x"]}], total=1)))
    r = await client.post("/connection/hostex/check", json={"token": TOKEN})
    assert r.status_code == 502 and "no entiende" in r.json()["detail"]


async def test_en_pruebas_usa_datos_de_ejemplo_y_no_guarda_la_clave(client, monkeypatch):
    import app.api.routes.connection as routes

    monkeypatch.undo()
    monkeypatch.setattr(routes.settings, "channel_mode", "simulated")
    r = await client.post("/connection/hostex/check", json={"token": "una-clave-real"})
    assert r.status_code == 200 and r.json()["sample"] is True
    b = r.json()["properties"][0]["bookings"]
    assert (b["upcoming"], b["past"], b["cancelled"], b["with_amount"]) == (2, 1, 1, 3)
    assert r.json()["properties"][0]["flags"] == []
    assert (await client.get("/connection/hostex")).json() == {"sandbox": True, "has_token": False}
    kept = await client.put("/settings/secrets/hostex_access_token", json={"value": "una-clave-real"})
    assert kept.status_code == 409
    assert (await client.get("/connection/hostex")).json()["has_token"] is False
    for token, word in (("vencida", "rechazó"), ("sin-plan", "plan")):
        bad = await client.post("/connection/hostex/check", json={"token": token})
        assert bad.status_code == 422 and word in bad.json()["detail"]


async def test_solo_el_administrador_la_ve(client):
    app.dependency_overrides[require_ctx] = lambda: RequestContext(account_id=1, user_id=5)
    assert (await client.get("/connection/hostex")).status_code == 403
    assert (await client.post("/connection/hostex/check", json={})).status_code == 403
    names = [s["name"] for s in (await client.get("/settings/secrets")).json()["secrets"]]
    assert "hostex_access_token" not in names and "beds24_refresh_token" in names
    r = await client.put("/settings/secrets/hostex_access_token", json={"value": "x"})
    assert r.status_code == 404
