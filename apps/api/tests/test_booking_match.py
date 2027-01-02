"""Feature 067: reconocer las reservas al cambiar de Channel Manager.

Las respuestas de Hostex y Beds24 son inventadas. Que los dos informen el mismo número de reserva
en cada canal es un supuesto: se comprueba con una cuenta real antes de activar.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal as D

import pytest
from sqlalchemy import func, select

from app.channels.base import RemoteBooking, RemoteProperty, RemoteRoom
from app.channels.factory import PROVIDER_KEY
from app.models.booking import Booking
from app.models.enums import BookingStatus, ChannelKind, IssueStatus, SyncIssueKind
from app.models.property import Property, UnitType
from app.models.registration import GuestRegistration
from app.models.sync import SyncIssue
from app.services import profitability_service, sync_service
from app.services.booking_match import Incoming, match
from tests.test_hostex_prices import client as client  # noqa: F401  (fixture)

pytestmark = pytest.mark.anyio
T = date.today()
OK, OFF = BookingStatus.confirmed, BookingStatus.cancelled
BOOK, AIR = ChannelKind.booking, ChannelKind.airbnb


def d(n: int) -> date:
    return T + timedelta(days=n)


class Fake:
    """Un Channel Manager que devuelve lo que se le ponga en `stays`."""

    def __init__(self, *stays):
        self.stays = list(stays)

    async def get_properties(self):
        return [RemoteProperty("7", "Apto", "COP", [RemoteRoom("7", "Apto")])]

    async def get_rates(self, *_):
        return []

    async def get_bookings(self, _prop, since=None):
        return self.stays


def remote(ref, number=None, a=10, b=13, *, status="confirmed", channel="booking", amount="900",
           **kw) -> RemoteBooking:
    return RemoteBooking(ref, "7", d(a), d(b), status=status, channel=channel, channel_ref=number,
                         amount=D(amount), commission=D(90), currency="COP", **kw)


async def switched(session, *rows) -> int:
    """Cuenta ya cambiada a Hostex, con `rows` = (ref, número, llegada, salida, extras) de Beds24."""
    prop = Property(name="Apto", provider="hostex", external_ref="7")
    session.add(prop)
    await session.flush()
    unit = UnitType(property_id=prop.id, name="Apto", external_ref="7")
    session.add(unit)
    await session.flush()
    for ref, number, a, b, *kw in rows:
        session.add(Booking(**{
            "unit_type_id": unit.id, "channel_kind": BOOK, "check_in": d(a), "check_out": d(b),
            "status": OK, "external_ref": ref, "channel_ref": number, "provider": "beds24",
            "amount": D(1000), "commission": D(150), "currency": "COP", **(kw[0] if kw else {})}))
    await session.flush()
    session.info[PROVIDER_KEY] = "hostex"
    return unit.id


async def sync(session, *stays):
    events: list = []
    run = await sync_service.import_remote(session, Fake(*stays), T, T, events)
    return run, events


async def rows(session) -> list[Booking]:
    return list((await session.execute(select(Booking).order_by(Booking.id))).scalars())


async def issues(session) -> list[SyncIssue]:
    return list((await session.execute(select(SyncIssue).where(
        SyncIssue.kind == SyncIssueKind.booking_unmatched))).scalars())


# --- lo que no puede pasar: duplicar, perder datos del anfitrión o avisar de más ---


async def test_reconoce_la_reserva_y_conserva_la_fila(session):
    await switched(session, ("111", "5001", 10, 13, {"cleaning_cost": D(70), "guest_name": "Ana"}))
    (old,) = await rows(session)
    session.add(GuestRegistration(booking_id=old.id, token="t" * 20, status="pending"))
    await session.flush()
    run, events = await sync(session, remote("0-9-a", " 5001 "))
    (b,) = await rows(session)
    assert (b.id, b.external_ref, b.provider, b.adopted_on) == (old.id, "0-9-a", "hostex", T)
    assert (b.cleaning_cost, b.guest_name, b.amount) == (D(70), "Ana", D(900))
    assert (await session.execute(select(GuestRegistration.booking_id))).scalar_one() == b.id
    assert events == [] and run.created_count == 0 and await issues(session) == []
    # La segunda vez ya es una reserva conocida.
    run, events = await sync(session, remote("0-9-a", "5001"))
    assert len(await rows(session)) == 1 and events == [] and run.updated_count == 0


async def test_los_cambios_reales_si_se_avisan(session):
    await switched(session, ("1", "5001", 10, 13), ("2", "5002", 20, 22))
    _, events = await sync(session, remote("h1", "5001", 11, 15),
                           remote("h2", "5002", 20, 22, status="cancelled"))
    a, b = await rows(session)
    assert (a.check_in, a.check_out, b.status) == (d(11), d(15), OFF)
    assert sorted(e.kind for e in events) == ["cancelled", "modified"]


async def test_el_valor_de_las_estancias_terminadas_no_se_mueve(session):
    unit = await switched(session, ("1", "5001", -25, -20), ("2", "5002", 40, 43))

    async def income():
        out = await profitability_service.report(session, unit)
        return [(m["gross"], m["commission"]) for m in out["months"] if not m["future"]]

    await sync_service.import_remote(session, Fake(), T, T)
    before = await income()
    assert sum(g for g, _ in before) >= 1000
    for _ in range(2):  # tampoco en las siguientes sincronizaciones
        await sync(session, remote("h1", "5001", -25, -20), remote("h2", "5002", 40, 43))
        past, coming = await rows(session)
        assert (past.external_ref, past.amount, past.commission) == ("h1", D(1000), D(150))
        assert coming.amount == D(900)
    assert await income() == before


async def test_la_que_no_llega_se_conserva_y_queda_una_sola_incidencia(session):
    await switched(session, ("1", "5001", 10, 13), ("2", "5002", -9, -7), ("3", "5003", 30, 31, {"status": OFF}))
    run, events = await sync(session)
    assert [b.status for b in await rows(session)] == [OK, OK, OFF] and events == []
    (i,) = await issues(session)
    assert run.issue_count == 1 and "Booking.com" in i.detail and "5001" not in i.detail
    assert (await sync(session))[0].issue_count == 0 and len(await issues(session)) == 1
    i.status = IssueStatus.resolved  # el anfitrión la cerró: no insiste
    await sync(session)
    assert [x.status for x in await issues(session)] == [IssueStatus.resolved]


async def test_la_incidencia_se_cierra_sola_al_reconocerla(session):
    await switched(session, ("1", "5001", 10, 13))
    await sync(session)
    await sync(session, remote("h1", "5001"))
    assert [x.status for x in await issues(session)] == [IssueStatus.resolved]


async def test_ida_y_vuelta(session):
    await switched(session, ("1", "5001", 10, 13))
    await sync(session, remote("h1", "5001"))
    session.info[PROVIDER_KEY] = "beds24"
    (await session.execute(select(Property))).scalar_one().provider = "beds24"
    await session.flush()
    await sync(session, remote("1", "5001"))
    (b,) = await rows(session)
    assert (b.external_ref, b.provider) == ("1", "beds24")


async def test_no_toca_reservas_del_anfitrion_ni_de_ical(session):
    await switched(session, ("host-1", None, 10, 13, {"provider": None, "source": "host"}),
                   ("ical:booking:x", None, 40, 42, {"provider": None}),
                   # aunque alguien la marcara con un Channel Manager, sigue siendo del anfitrión
                   ("host-2", "5001", 10, 13, {"source": "host"}))
    await sync(session, remote("h1", "5001"))
    refs = {b.external_ref for b in await rows(session)}
    assert refs == {"host-1", "host-2", "ical:booking:x", "h1"} and await issues(session) == []


async def test_la_estancia_pasada_dudosa_no_se_importa_y_la_futura_si(session):
    await switched(session, ("1", None, -9, -7), ("2", None, -9, -7), ("3", None, 10, 13), ("4", None, 10, 13))
    await sync(session, remote("h1", None, -9, -7), remote("h2", None, 10, 13))
    assert [b.external_ref for b in await rows(session)] == ["1", "2", "3", "4", "h2"]
    assert len(await issues(session)) == 2


async def test_otra_cuenta_no_se_toca(session, other_session):
    await switched(session, ("1", "5001", 10, 13))
    await session.commit()
    prop = Property(name="B", provider="hostex", external_ref="8")
    other_session.add(prop)
    await other_session.flush()
    unit = UnitType(property_id=prop.id, name="B", external_ref="8")
    other_session.add(unit)
    await other_session.flush()
    other_session.info[PROVIDER_KEY] = "hostex"
    cm = Fake(replace(remote("h1", "5001"), room_external_id="8"))

    async def props():
        return [RemoteProperty("8", "B", "COP", [RemoteRoom("8", "B")])]

    cm.get_properties = props
    await sync_service.import_remote(other_session, cm, T, T)
    await other_session.commit()
    assert [b.external_ref for b in await rows(session)] == ["1"]
    assert [b.external_ref for b in await rows(other_session)] == ["h1"]


# --- la conexión actual (Beds24) sigue igual ---


async def test_en_beds24_solo_se_completa_el_numero(session):
    await switched(session, ("1", None, 10, 13))
    session.info[PROVIDER_KEY] = "beds24"
    (await session.execute(select(Property))).scalar_one().provider = "beds24"
    await session.flush()
    run, events = await sync(session, remote("1", "5001", amount="1000"), remote("2", "5002", 10, 13))
    a, b = await rows(session)
    assert (a.channel_ref, a.adopted_on, b.external_ref, b.provider) == ("5001", None, "2", "beds24")
    # Solo la nueva cuenta como cambio; completar el número no avisa ni suma.
    assert [e.ref for e in events] == ["2"] and (run.created_count, run.updated_count) == (1, 0)
    a.provider = None  # creada por la versión anterior durante el despliegue
    await sync(session, remote("1", None))  # el silencio no borra
    assert (a.channel_ref, a.provider) == ("5001", "beds24")


# --- reglas para emparejar ---


def local(i, number, a=10, b=13, kind=BOOK, status=OK, unit=1) -> Booking:
    return Booking(id=i, unit_type_id=unit, channel_kind=kind, check_in=d(a), check_out=d(b),
                   status=status, channel_ref=number)


def new(ref, number, a=10, b=13, kind=BOOK, status=OK, unit=1) -> Incoming:
    return Incoming(remote(ref, number, a, b), unit, kind, status)


@pytest.mark.parametrize(("mine", "theirs", "pairs", "doubtful"), [
    # mismo número
    ([local(1, "5001")], [new("a", "5001", 30, 32)], {"a": 1}, set()),
    ([local(1, "hm ab1")], [new("a", "HMAB1")], {"a": 1}, set()),
    # el número manda sobre las fechas
    ([local(1, "5001"), local(2, "5002", 20, 22)],
     [new("a", "5002"), new("b", "5001", 20, 22)], {"a": 2, "b": 1}, set()),
    # un pedido con varias estancias: por fechas, y la que cambió es la que queda
    ([local(1, "5001"), local(2, "5001", 20, 22)],
     [new("a", "5001", 20, 22), new("b", "5001", 11, 14)], {"a": 2, "b": 1}, set()),
    # dos que cambiaron a la vez: no se adivina
    ([local(1, "5001"), local(2, "5001", 20, 22)],
     [new("a", "5001", 11, 14), new("b", "5001", 21, 23)], {}, {"a", "b"}),
    # otro canal u otra unidad no es la misma
    ([local(1, "5001")], [new("a", "5001", kind=AIR)], {}, set()),
    ([local(1, "5001")], [new("a", "5001", unit=2)], {}, set()),
    # sin número, o con números de tipos distintos: por fechas exactas
    ([local(1, None)], [new("a", "5001")], {"a": 1}, set()),
    ([local(1, "HMAB1")], [new("a", "99001")], {"a": 1}, set()),
    ([local(1, None)], [new("a", "5001", 10, 14)], {}, set()),
    ([local(1, None)], [new("a", "5001", status=OFF)], {}, set()),
    # mismas fechas pero números que se contradicen: es otra reserva
    ([local(1, "5001")], [new("a", "5002")], {}, set()),
    # dos candidatas de cualquiera de los lados: no se adivina
    ([local(1, None), local(2, None)], [new("a", None)], {}, {"a"}),
    ([local(1, None)], [new("a", None), new("b", None)], {}, {"a", "b"}),
    # una reserva dudosa por número no se reparte después por fechas
    ([local(1, "5001"), local(2, "5001", 20, 22)],
     [new("a", "5001", 11, 14), new("b", "5001", 21, 23), new("c", None)], {}, {"a", "b"}),
])
def test_reglas(mine, theirs, pairs, doubtful):
    plan = match(mine, theirs)
    assert ({n.remote.external_id: r.id for r, n in plan.pairs}, plan.doubtful) == (pairs, doubtful)


# --- de dónde sale el número ---


async def test_cada_adaptador_trae_el_numero_del_canal():
    import httpx

    from app.channels.beds24_v2 import Beds24V2Adapter
    from app.channels.hostex import HostexAdapter

    b = {"id": 1, "roomId": 7, "arrival": "2027-02-01", "departure": "2027-02-03",
         "status": "new", "channel": "booking"}
    beds = Beds24V2Adapter(refresh_token="x")

    async def fake(*_, **__):
        return {"data": [{**b, "apiReference": " 5001 "}, {**b, "id": 2, "apiReference": ""}, {**b, "id": 3}]}

    beds._request = fake
    assert [x.channel_ref for x in await beds.get_bookings("7")] == ["5001", None, None]

    stay = {"property_id": 7, "channel_type": "airbnb", "status": "accepted",
            "check_in_date": "2027-02-01", "check_out_date": "2027-02-03"}
    hostex = HostexAdapter(token="x", client=httpx.AsyncClient(transport=httpx.MockTransport(
        lambda _: httpx.Response(200, json={"error_code": 200, "data": {"reservations": [
            {**stay, "stay_code": "a", "channel_id": "HM1"}, {**stay, "stay_code": "b"}]}}))))
    assert [x.channel_ref for x in await hostex.get_bookings("7")] == ["HM1", None]


# --- la prueba del ambiente de pruebas ---


async def test_demostracion_del_cambio(client, session):  # noqa: F811
    async def count():
        return [(await session.execute(select(func.count()).select_from(m))).scalar_one()
                for m in (Booking, Property, UnitType, SyncIssue)]

    before = await count()
    r = (await client.post("/connection/hostex/demo-switch")).json()
    got = {c["case"]: (c["result"], c["alert"]) for c in r["cases"]}
    assert got == {"same": ("number", None), "moved": ("number", "modified"),
                   "cancelled": ("number", "cancelled"), "by_dates": ("dates", None),
                   "finished": ("number", None), "only_new": ("new", "new"), "only_old": ("kept", None)}
    assert (r["bookings_before"], r["bookings_after"]) == (6, 7)
    assert D(r["past_income_before"]) == D(r["past_income_after"]) == D(1_440_000)
    assert len(r["notices"]) == 1
    assert await count() == before and session.info.get(PROVIDER_KEY) != "hostex"


async def test_la_demostracion_no_existe_fuera_del_ambiente_de_pruebas(client, session, monkeypatch):  # noqa: F811
    import app.api.routes.connection as routes
    from app.services import hostex_service

    async def never(*_):
        raise AssertionError("no debe correr")

    monkeypatch.setattr(routes.settings, "channel_mode", "live")
    monkeypatch.setattr(hostex_service, "demo_switch", never)
    assert not routes.settings.sandbox
    assert (await client.post("/connection/hostex/demo-switch")).status_code == 404


async def test_la_demostracion_es_solo_del_administrador(client, session):  # noqa: F811
    from app.core.context import RequestContext, require_ctx
    from app.main import app

    app.dependency_overrides[require_ctx] = lambda: RequestContext(account_id=1, user_id=5)
    assert (await client.post("/connection/hostex/demo-switch")).status_code == 403
