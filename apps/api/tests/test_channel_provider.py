"""Feature 064: el Channel Manager de cada cuenta, la protección de moneda y los avisos."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal as D

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from app.channels import factory
from app.channels.base import RemoteFixedPrice, RemoteProperty, RemoteRate, RemoteRoom
from app.channels.beds24_v2 import Beds24V2Adapter
from app.channels.errors import AuthError, PlanRequired
from app.channels.hostex import HostexAdapter
from app.core.context import RequestContext, current_identity
from app.db.session import get_session
from app.main import app
from app.models.calendar import Rate
from app.models.enums import ConnectionStatus, IssueStatus, Provider, WebhookResult
from app.models.property import Property, UnitType
from app.models.sync import ChannelManagerConnection, SyncIssue
from app.services import connection_service as conn_svc
from app.services import (
    currency_guard,
    offer_promotion_service,
    price_extension_service,
    pricing_app_service,
    secret_service,
    sync_service,
    webhook_service,
)
from tests.test_connection_wizard import FakeMail, FakePush
from tests.test_webhooks import FakeCM

pytestmark = pytest.mark.anyio
TODAY = date.today()
END = TODAY + timedelta(days=2)


class CM(FakeCM):
    """Una propiedad 7 con la habitación 7, como la de Hostex (los dos ids son iguales)."""

    def __init__(self, currency="COP", price="270000", **kw):
        super().__init__(**kw)
        self.currency, self.price = currency, D(price)

    async def get_properties(self):
        return [RemoteProperty("7", "Apto", self.currency, [RemoteRoom("7", "3BR", 1)])]

    async def get_rates(self, room, df, dt):
        return [RemoteRate(room, df + timedelta(days=i), self.price, 1)
                for i in range((dt - df).days + 1)]

    async def set_calendar_entries(self, *a, **k):
        raise AssertionError("no debía escribir")

    async def set_fixed_price(self, fp: RemoteFixedPrice):
        raise AssertionError("no debía escribir")


class PerListing(CM):
    """Proveedor con una moneda por anuncio, como Hostex."""

    def __init__(self, currencies, **kw):
        super().__init__(**kw)
        self.currencies = currencies

    async def price_currencies(self, room):
        return self.currencies


async def _use(session, provider):
    conn = await conn_svc.get(session)
    conn.provider = provider
    await session.flush()
    return await factory.load_provider(session)


async def _import(session, cm):
    return await sync_service.import_remote(session, cm, TODAY, END)


async def _all(session, model):
    return list((await session.execute(select(model).order_by(model.id))).scalars())


# --- canal por cuenta ---


async def test_sin_conexion_guardada_la_cuenta_usa_beds24(session):
    assert await factory.load_provider(session) == "beds24"
    assert factory.provider_name(session) == "Beds24"


async def test_el_adaptador_y_la_clave_son_los_del_canal_de_la_cuenta(session, monkeypatch):
    monkeypatch.setattr(factory.settings, "channel_mode", "real")
    monkeypatch.setattr(factory.settings, "beds24_api_version", "v2")
    secret_service._cache.clear()
    secret_service._cache[(1, factory.REFRESH_TOKEN)] = "token-beds24"
    a = factory.get_adapter(session)
    assert isinstance(a, Beds24V2Adapter)
    await a.aclose()

    await _use(session, Provider.hostex)
    assert not factory.has_credentials(session)  # la de Beds24 no sirve para Hostex
    secret_service._cache[(1, factory.HOSTEX_TOKEN)] = "clave-hostex"
    assert factory.has_credentials(session)
    for version in ("v1", "v2"):  # el entorno de la cuenta nº 1 es de Beds24: no manda aquí
        monkeypatch.setattr(factory.settings, "beds24_api_version", version)
        a = factory.get_adapter(session)
        assert isinstance(a, HostexAdapter) and a._token == "clave-hostex"
        assert not (await a.set_rate_range("7", TODAY, END, D("1"))).ok  # y no escribe
        await a.aclose()
    secret_service._cache.clear()


async def test_el_mismo_id_en_beds24_y_hostex_no_se_confunde(session):
    await _use(session, Provider.beds24)
    await _import(session, CM())
    await _use(session, Provider.hostex)
    await _import(session, CM(price="900000"))
    await _import(session, CM(price="900000"))  # y repetir no duplica
    props = await _all(session, Property)
    assert [(p.provider, p.external_ref) for p in props] == [("beds24", "7"), ("hostex", "7")]
    units = await _all(session, UnitType)
    assert [u.property_id for u in units] == [p.id for p in props]
    prices = {(r.unit_type_id, r.base_price) for r in await _all(session, Rate)}
    assert prices == {(units[0].id, D("270000")), (units[1].id, D("900000"))}
    assert await _all(session, SyncIssue) == []  # el precio de uno no se compara con el del otro


async def test_un_aviso_de_beds24_no_sincroniza_una_cuenta_de_hostex(session):
    await _use(session, Provider.hostex)
    cm = CM()
    ev = await webhook_service.handle(session, cm, webhook_service.BookingHint(booking_id="9"))
    assert ev.result == WebhookResult.ignored and await _all(session, Property) == []


# --- protección de moneda ---


async def test_el_silencio_o_un_cambio_de_moneda_no_convierte_los_precios(session):
    await _import(session, CM())
    prop = (await _all(session, Property))[0]
    await _import(session, CM(currency=""))
    assert (prop.currency, prop.remote_currency) == ("COP", "COP")

    run = await _import(session, CM(currency="USD", price="70"))
    await _import(session, CM(currency="USD", price="70"))  # una sola incidencia, no 3 por noche
    assert (prop.currency, prop.remote_currency, run.issue_count) == ("COP", "USD", 1)
    issues = await _all(session, SyncIssue)
    assert len(issues) == 1 and "USD" in issues[0].detail and issues[0].status == IssueStatus.open
    assert {r.base_price for r in await _all(session, Rate)} == {D("270000")}

    await _import(session, CM())  # se corrigió en el canal
    assert issues[0].status == IssueStatus.resolved and currency_guard.mismatch(prop) is None


async def test_sin_precios_todavia_se_acepta_la_moneda_del_canal(session):
    await _import(session, CM(currency="", price="0"))
    prop = (await _all(session, Property))[0]
    assert (prop.currency, prop.remote_currency) == ("COP", None)
    await _import(session, CM(currency="USD", price="70"))
    assert prop.currency == "USD" and await _all(session, SyncIssue) == []


async def _unit(session, **kw):
    await _import(session, CM(**kw))
    return (await _all(session, UnitType))[0]


@pytest.mark.parametrize("cm", [
    PerListing({"COP", "USD"}), PerListing({"COP", ""}), PerListing({""}), PerListing({"USD"}),
])
async def test_ninguna_escritura_de_precio_llega_a_otra_moneda(session, cm):
    unit = await _unit(session)
    await _assert_blocked(session, cm, unit)


async def test_beds24_en_otra_moneda_tampoco_recibe_precios(session):
    unit = await _unit(session)
    await _import(session, CM(currency="USD", price="70"))
    await _assert_blocked(session, CM(currency="USD"), unit)


async def _assert_blocked(session, cm, unit):
    res = await pricing_app_service.set_day_price(
        session, cm, unit_type_id=unit.id, day=TODAY, price=D("300000"))
    assert res.publish_issues == 1 and cm.writes == 0
    params = price_extension_service.ExtensionParams(
        unit_type_id=unit.id, until=TODAY + timedelta(days=40), weekend_pct=D(0))
    with pytest.raises(price_extension_service.ExtensionError, match="moneda|está en"):
        await price_extension_service.apply(session, cm, params, "x", today=TODAY)
    with pytest.raises(offer_promotion_service.PromotionError, match="moneda|está en"):
        await offer_promotion_service.apply(
            session, cm, unit_type_id=unit.id, first_night=TODAY, last_night=END, name="Promo",
            discount_pct=D(10))


async def test_con_la_misma_moneda_se_publica_igual_que_siempre(session):
    unit = await _unit(session)
    for cm in (CM(), PerListing({"COP"})):
        res = await pricing_app_service.set_day_price(
            session, cm, unit_type_id=unit.id, day=TODAY, price=D("300000"))
        assert res.publish_issues == 0 and cm.writes == 1


async def test_hostex_informa_la_moneda_de_cada_anuncio():
    def handler(_req):
        return httpx.Response(200, json={"error_code": 200, "data": {"total": 2, "properties": [
            {"id": 7, "title": "A", "channels": [
                {"channel_type": "airbnb", "listing_id": "1", "currency": "USD"},
                {"channel_type": "booking.com", "listing_id": "2", "currency": "COP"}]},
            {"id": 8, "title": "B", "channels": []}]}})

    cm = HostexAdapter(token="x", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    assert await cm.price_currencies("7") == {"COP", "USD"}
    assert await cm.price_currencies("8") == {""}  # sin anuncios no se sabe: no se escribe


# --- avisos ---


async def _owner(session):
    from datetime import UTC, datetime

    from app.models.auth import AppUser, Membership
    from app.services import push_service

    user = AppUser(name="Ana", email="ana@example.com", password_hash="x", language="es",
                   email_verified_at=datetime.now(UTC))
    session.add(user)
    await session.flush()
    session.add(Membership(user_id=user.id, account_id=1, role="owner"))
    await push_service.register_device(session, token="tok-1")
    await session.flush()


async def test_plan_vencido_y_clave_rechazada_son_avisos_distintos(session):
    await _owner(session)
    await _use(session, Provider.hostex)
    push, mail = FakePush(), FakeMail()
    kw = {"push_sender": push, "email_sender": mail}

    assert await conn_svc.record_failure(session, AuthError("x"), **kw)
    assert not await conn_svc.record_failure(session, AuthError("x"), **kw)
    # Arregló la clave, pero ahora el problema es el plan: hay que decírselo.
    assert await conn_svc.record_failure(session, PlanRequired("x"), **kw)
    assert not await conn_svc.record_failure(session, PlanRequired("x"), **kw)
    first, second = mail.sent
    assert "Hostex" in first.subject and "conexión" in first.subject
    assert "plan de Hostex" in second.subject and "clave sigue siendo válida" in second.text
    assert "Beds24" not in "".join(m.subject + m.text + m.html for m in mail.sent)
    assert "{" not in "".join(m.subject + m.text for m in mail.sent)
    assert len(push.sent) == 2 and "plan" in push.sent[1].title
    conn = await conn_svc.get(session)
    assert conn_svc.health(conn)["reason"] == "plan" and conn.status == ConnectionStatus.invalid

    await conn_svc.record_ok(session)
    assert conn_svc.health(conn)["reason"] is None


async def test_todos_los_correos_de_conexion_se_arman_en_los_tres_idiomas():
    from app.email import templates

    for lang in ("es", "en", "pt"):
        for build in (templates.connection_lost, templates.connection_reminder):
            for plan in (False, True):
                m = build("a@example.com", lang, "https://x/onboarding", "Ana", cm="Hostex", plan=plan)
                assert "Hostex" in m.subject and "https://x/onboarding" in m.text
                assert "{" not in m.subject + m.text and "Beds24" not in m.html


async def test_la_corrida_diaria_marca_el_plan_vencido(session, monkeypatch):
    from scripts import scan_daily

    class NoPlan(CM):
        async def get_properties(self):
            raise PlanRequired("x")

    await _use(session, Provider.hostex)
    await session.commit()
    monkeypatch.setattr(scan_daily, "get_adapter", lambda s: NoPlan())
    monkeypatch.setattr("app.services.auth_service.get_email_sender", lambda: None)
    assert "PlanRequired" in await scan_daily.sync_account(session, TODAY)
    h = conn_svc.health(await conn_svc.get(session))
    assert (h["status"], h["reason"]) == ("invalid", "plan") and "plan de Hostex" in h["error"]


# --- rutas: el estado dice el canal, y nada permite pasarse a Hostex ---


@pytest_asyncio.fixture
async def client(session):
    async def _override():
        yield session

    app.dependency_overrides[get_session] = _override
    app.dependency_overrides[current_identity] = lambda: RequestContext(
        account_id=1, user_id=None, is_platform_admin=True)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def test_el_estado_informa_canal_y_causa(client, session):
    st = (await client.get("/connection")).json()
    assert (st["provider"], st["reason"]) == ("beds24", None)
    await _use(session, Provider.hostex)
    conn_svc.mark_invalid(await conn_svc.get(session), conn_svc.PLAN)
    st = (await client.get("/connection")).json()
    assert (st["provider"], st["reason"], st["has_token"]) == ("hostex", "plan", False)


async def test_el_asistente_de_beds24_no_toca_una_cuenta_de_hostex(client, session):
    await _use(session, Provider.hostex)
    for method, url, body in (
        ("POST", "/connection/beds24/redeem", {"code": "x"}),
        ("GET", "/connection/beds24/rooms", None),
        ("PUT", "/connection/beds24/selection", {"room_ids": ["1"]}),
        ("PUT", "/connection/beds24/link", {"room_ids": ["1"], "links": {}}),
    ):
        r = await client.request(method, url, json=body)
        assert r.status_code == 409 and "Hostex" in r.json()["detail"], url


def test_ningun_codigo_activa_hostex_todavia():
    """Sin escrituras probadas, una cuenta en Hostex no podría aplicar precios. Quien construya
    la activación (entrega 3) quita esta prueba a propósito."""
    import re
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    sets = re.compile(r"\.provider\s*=(?!=)|provider\s*=\s*Provider\.hostex|provider\s*=\s*'hostex'")
    assert sets.search("conn.provider = x") and not sets.search("Property.provider == x")
    found = []
    for folder in ("app", "scripts", "migrations"):
        for f in (root / folder).rglob("*.py"):
            for line in f.read_text().splitlines():
                if sets.search(line):
                    found.append(f"{f.name}: {line.strip()}")
    # Feature 067: marcan una reserva y el apartamento inventado de la prueba (que se deshace), no
    # la conexión de la cuenta.
    assert sorted(found) == [
        "booking_match.py: row.provider = provider",
        'hostex_service.py: prop = Property(name="Apartamento de ejemplo", provider=Provider.hostex.value,',
        "sync_service.py: existing_booking.provider = provider  # entró mientras se desplegaba la 067",
    ]


async def test_una_conexion_nueva_nace_en_beds24(session):
    session.add(ChannelManagerConnection())
    await session.flush()
    assert (await _all(session, ChannelManagerConnection))[0].provider == Provider.beds24
