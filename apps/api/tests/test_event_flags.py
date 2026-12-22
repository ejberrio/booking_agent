"""Feature 057: el anfitrión marca un evento como equivocado y deja de contar para su cuenta."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

from app.db.session import get_session
from app.main import app

from app.models.enums import EventKind, Relevance, SuggestionStatus
from app.models.market import Event, PriceSuggestion
from app.models.property import Property, UnitType
from app.services import event_flag_service as flags
from app.services import event_report_service, event_service, pricing_service

pytestmark = pytest.mark.anyio

TODAY = date.today()
DAY = TODAY + timedelta(days=20)


async def _prop(session):
    prop = Property(name="Apto", city="Sabaneta", external_ref="x1")
    session.add(prop)
    await session.flush()
    unit = UnitType(property_id=prop.id, name="3BR", external_ref="u1")
    session.add(unit)
    await session.flush()
    for i in range(40):
        await pricing_service.set_base_price(session, unit_type_id=unit.id,
                                             day=TODAY + timedelta(days=i), new_price=Decimal("300000"))
    return unit


async def _event(session, name, rel=Relevance.high, day=DAY):
    return await event_service.upsert_event(session, name=name, start_date=day,
                                            kind=EventKind.concert, relevance=rel,
                                            location="DAVIarena", city="sabaneta")


async def _pending(session, unit, day=DAY):
    return (await session.execute(select(PriceSuggestion).where(
        PriceSuggestion.unit_type_id == unit.id, PriceSuggestion.date_from <= day,
        PriceSuggestion.date_to >= day,
        PriceSuggestion.status == SuggestionStatus.proposed))).scalars().all()


def _event_factor(sug):
    return next((f["event"] for f in sug.rationale["factors"] if f.get("kind") == "event"), None)


async def test_marcar_oculta_el_evento_y_quita_su_sugerencia(session):
    unit = await _prop(session)
    ev = await _event(session, "Siddhartha | Tú y Yo y Tour 2027")
    await event_report_service._regenerate(session, DAY, DAY, TODAY)
    sug = await _pending(session, unit)
    assert sug and _event_factor(sug[0])["id"] == ev.id
    assert _event_factor(sug[0])["start_date"] == DAY.isoformat()

    await flags.flag(session, event_id=ev.id, today=TODAY)
    assert await _pending(session, unit) == []  # su única señal era el evento equivocado
    assert await event_report_service.list_events(session, DAY, DAY) == []
    # Marcar dos veces no duplica.
    await flags.flag(session, event_id=ev.id, today=TODAY)
    assert len(await flags.list_flags(session)) == 1

    # La búsqueda diaria lo vuelve a crear con otro nombre parecido: sigue oculto.
    await session.delete(ev)
    await session.flush()
    await _event(session, "Siddhartha · Tú y Yo y Tour")
    await event_report_service._regenerate(session, DAY, DAY, TODAY)
    assert await _pending(session, unit) == []
    assert await event_report_service.list_events(session, DAY, DAY) == []


async def test_otro_evento_real_el_mismo_dia_sigue_contando(session):
    unit = await _prop(session)
    real = await _event(session, "Melendi · Pop Rock Tour")
    wrong = await _event(session, "Siddhartha | Tú y Yo y Tour 2027", rel=Relevance.medium)
    await event_report_service._regenerate(session, DAY, DAY, TODAY)
    await flags.flag(session, event_id=wrong.id, today=TODAY)
    sug = await _pending(session, unit)
    assert sug and _event_factor(sug[0])["id"] == real.id
    names = [e["name"] for e in await event_report_service.list_events(session, DAY, DAY)]
    assert names == ["Melendi · Pop Rock Tour"]


async def test_deshacer_y_marcar_por_nombre(session):
    unit = await _prop(session)
    await _event(session, "Concierto equivocado en DAVIarena")
    # Sugerencias viejas sin id: se marca por nombre + fecha.
    f = await flags.flag(session, name="Concierto equivocado en DAVIarena", start_date=DAY,
                         today=TODAY)
    assert await _pending(session, unit) == []
    await flags.unflag(session, f.id, today=TODAY)
    assert await flags.list_flags(session) == []
    assert await _pending(session, unit)  # vuelve a contar
    with pytest.raises(flags.FlagError):
        await flags.flag(session, name="  ", start_date=DAY)
    with pytest.raises(LookupError):
        await flags.flag(session, event_id=999999)


async def test_reportarlo_como_real_quita_la_marca(session):
    await _prop(session)
    ev = await _event(session, "Hebert Vargas · Éxito tras Éxito")
    await flags.flag(session, event_id=ev.id, today=TODAY)
    res = await event_report_service.report(session, name="Hebert Vargas", start_date=DAY,
                                            today=TODAY)
    assert res.status == event_report_service.EXISTS
    assert await flags.list_flags(session) == []
    assert [e["name"] for e in await event_report_service.list_events(session, DAY, DAY)]


async def test_la_marca_es_solo_de_la_cuenta(session, other_session):
    await _prop(session)
    ev = await _event(session, "Siddhartha | Tú y Yo y Tour 2027")
    await flags.flag(session, event_id=ev.id, today=TODAY)
    await session.commit()
    assert await flags.list_flags(other_session) == []
    # El evento compartido sigue existiendo para los demás.
    assert (await other_session.execute(select(Event).where(Event.id == ev.id))).scalar_one()


@pytest_asyncio.fixture
async def client(session):
    async def _override():
        yield session

    app.dependency_overrides[get_session] = _override
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.pop(get_session, None)


async def test_rutas_de_la_api(client, session):
    await _prop(session)
    ev = await _event(session, "Siddhartha | Tú y Yo y Tour 2027")
    listed = (await client.get("/events", params={"date_from": DAY.isoformat(),
                                                  "date_to": DAY.isoformat()})).json()
    assert listed[0]["id"] == ev.id
    res = await client.post("/events/flags", json={"event_id": ev.id})
    assert res.status_code == 200
    body = res.json()["flags"]
    assert [(f["name"], f["start_date"]) for f in body] == [(ev.name, DAY.isoformat())]
    assert (await client.get("/events", params={"date_from": DAY.isoformat(),
                                                "date_to": DAY.isoformat()})).json() == []
    assert (await client.post("/events/flags", json={"event_id": 999999})).status_code == 404
    assert (await client.post("/events/flags", json={"name": ""})).status_code == 422
    res = await client.delete(f"/events/flags/{body[0]['id']}")
    assert res.status_code == 200 and res.json()["flags"] == []
    assert (await client.delete(f"/events/flags/{body[0]['id']}")).status_code == 404


async def test_herramienta_del_chat(session):
    from app.agent.tools import exec_read

    await _prop(session)
    ev = await _event(session, "Siddhartha | Tú y Yo y Tour 2027")
    out = await exec_read(session, "flag_event", {"event_id": ev.id})
    assert out["status"] == "hidden"
    assert await exec_read(session, "get_events", {"date_from": DAY.isoformat(),
                                                   "date_to": DAY.isoformat()}) == []
    assert "error" in await exec_read(session, "flag_event", {"event_id": 999999})
