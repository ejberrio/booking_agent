"""Feature 053: estadía mínima por defecto y excepciones por fechas (Beds24 minStay)."""

from __future__ import annotations

from datetime import date, timedelta

import httpx
import pytest
from sqlalchemy import select

from app.agent import platform_tools
from app.channels.base import RemoteRate, WriteResult
from app.models.calendar import CalendarDay, MinStayChange
from app.models.property import Property, UnitType
from app.services import min_stay_service as ms
from app.services import pricing_app_service
from tests.test_beds24_v2_adapter import _token_ok, adapter_with

pytestmark = pytest.mark.anyio
TODAY = date(2026, 12, 16)


class MinStayCM:
    """Canal falso con calendario de estadía mínima en memoria."""

    def __init__(self, default=2, exceptions=None):
        self.days = {TODAY + timedelta(days=i): default for i in range(ms.HORIZON_DAYS + 1)}
        self.days.update(exceptions or {})
        self.writes: list[tuple[date, date, int]] = []

    async def get_min_stay(self, room, df, dt):
        return {d: n for d, n in self.days.items() if df <= d <= dt}

    async def set_min_stay_range(self, room, df, dt, nights):
        self.writes.append((df, dt, nights))
        d = df
        while d <= dt:
            self.days[d] = nights
            d += timedelta(days=1)
        return WriteResult(True, True)

    async def aclose(self):
        return None


async def _unit(session):
    prop = Property(name="Casa", city="Sabaneta", external_ref="p1", currency="COP")
    session.add(prop)
    await session.flush()
    unit = UnitType(property_id=prop.id, name="Apto", external_ref="697411", units_count=1)
    session.add(unit)
    await session.flush()
    for i in range(10):
        session.add(CalendarDay(unit_type_id=unit.id, date=TODAY + timedelta(days=i), units_available=1, min_stay=2))
    await session.flush()
    return unit


async def test_excepcion_por_fechas_y_auditoria(session):
    unit = await _unit(session)
    cm = MinStayCM()
    res = await ms.apply_range(session, cm, unit_type_id=unit.id, date_from=TODAY - timedelta(days=3),
                               date_to=TODAY + timedelta(days=1), nights=1, today=TODAY, origin="chat")
    assert cm.writes == [(TODAY, TODAY + timedelta(days=1), 1)]  # lo pasado se omite
    assert res["days"] == 2 and res["verified"]
    local = await ms.local(session, unit.id, TODAY, TODAY + timedelta(days=3))
    assert local[TODAY] == 1 and local[TODAY + timedelta(days=2)] == 2
    log = (await session.execute(select(MinStayChange))).scalar_one()
    assert (log.nights, log.origin, log.date_from) == (1, "chat", TODAY)
    view = await pricing_app_service.get_calendar(session, unit.id, TODAY, TODAY + timedelta(days=2))
    assert [d.min_stay for d in view] == [1, 1, 2]
    for bad in (0, 31, "x"):
        with pytest.raises(ms.MinStayError):
            await ms.apply_range(session, cm, unit_type_id=unit.id, date_from=TODAY, date_to=TODAY,
                                 nights=bad, today=TODAY)
    with pytest.raises(ms.MinStayError, match="ya pasaron"):
        await ms.apply_range(session, cm, unit_type_id=unit.id, date_from=date(2026, 1, 1),
                             date_to=date(2026, 1, 2), nights=2, today=TODAY)


async def test_por_defecto_respeta_excepciones(session):
    unit = await _unit(session)
    concert = TODAY + timedelta(days=5)
    cm = MinStayCM(default=2, exceptions={concert: 1})
    res = await ms.apply_default(session, cm, unit_type_id=unit.id, nights=3, today=TODAY)
    assert res["previous"] == 2 and res["kept_exceptions"] == 1
    assert cm.days[concert] == 1 and cm.days[TODAY] == 3 and cm.days[TODAY + timedelta(days=600)] == 3
    assert len(cm.writes) == 2  # dos tramos: antes y después del concierto
    assert unit.min_stay_default == 3
    info = await ms.overview(session, unit.id, TODAY, days=30)
    assert info["default"] == 3 and info["exceptions"] == [
        {"from": concert.isoformat(), "to": concert.isoformat(), "nights": 1}]


async def test_adaptador_beds24_lee_escribe_y_verifica():
    sent = []
    state = {"minStay": 2}

    def handler(request: httpx.Request) -> httpx.Response:
        if (r := _token_ok(request)) is not None:
            return r
        if request.method == "POST":
            body = __import__("json").loads(request.content)
            sent.append(body)
            state["minStay"] = body[0]["calendar"][0]["minStay"]
            return httpx.Response(200, json=[{"success": True}])
        assert request.url.params["includeMinStay"] == "true"
        return httpx.Response(200, json={"success": True, "data": [{"roomId": 697411, "calendar": [
            {"from": "2027-03-14", "to": "2027-03-15", "minStay": state["minStay"]}]}]})

    a = adapter_with(handler)
    assert await a.get_min_stay("697411", date(2027, 3, 14), date(2027, 3, 15)) == {
        date(2027, 3, 14): 2, date(2027, 3, 15): 2}
    res = await a.set_min_stay_range("697411", date(2027, 3, 14), date(2027, 3, 15), 1)
    assert res.ok and res.verified
    assert sent == [[{"roomId": 697411, "calendar": [{"from": "2027-03-14", "to": "2027-03-15", "minStay": 1}]}]]


async def test_sync_guarda_el_minimo(session):
    from app.services import sync_service
    from tests.test_push import FakeCM as SyncCM

    class CM(SyncCM):
        async def get_rates(self, room, df, dt):
            return [RemoteRate("697411", df, __import__("decimal").Decimal("270000"), 1, min_stay=3)]

    await sync_service.import_remote(session, CM([]), TODAY, TODAY + timedelta(days=2))
    days = (await session.execute(select(CalendarDay))).scalars().all()
    assert days and all(d.min_stay == 3 for d in days)


async def test_chat_propone_y_aplica(session, monkeypatch):
    unit = await _unit(session)
    cm = MinStayCM()
    monkeypatch.setattr(platform_tools, "get_adapter", lambda s: cm)
    monkeypatch.setattr(platform_tools, "local_today", lambda: TODAY)
    p = await platform_tools.build_proposal(session, "propose_min_stay", {
        "unit_type_id": unit.id, "nights": 1, "date_from": "2027-03-14"})
    assert p.arguments == {"unit_type_id": unit.id, "nights": 1, "date_from": "2027-03-14", "date_to": "2027-03-14"}
    assert "1 noche" in p.summary and "el 2027-03-14" in p.summary
    out = await platform_tools.apply_proposal(session, p.tool, p.arguments)
    assert out.status == "applied" and cm.days[date(2027, 3, 14)] == 1
    p = await platform_tools.build_proposal(session, "propose_min_stay", {"unit_type_id": unit.id, "nights": 2})
    assert "por defecto" in p.summary and p.arguments == {"unit_type_id": unit.id, "nights": 2}
    with pytest.raises(ValueError):
        await platform_tools.build_proposal(session, "propose_min_stay", {"unit_type_id": unit.id, "nights": 40})
    r = await platform_tools.exec_read(session, "get_min_stay", {"unit_type_id": unit.id})
    assert r["default"] == 2


async def test_otra_cuenta_no_toca_la_unidad(session, other_session):
    unit = await _unit(session)
    await session.commit()
    with pytest.raises(ms.MinStayError, match="no existe"):
        await ms.apply_range(other_session, MinStayCM(), unit_type_id=unit.id, date_from=TODAY,
                             date_to=TODAY, nights=1, today=TODAY)
    with pytest.raises(ms.MinStayError, match="no existe"):
        await ms.apply_default(other_session, MinStayCM(), unit_type_id=unit.id, nights=3, today=TODAY)
    assert (await other_session.execute(select(MinStayChange))).scalars().all() == []
