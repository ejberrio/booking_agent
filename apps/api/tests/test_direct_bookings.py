"""Feature 052: reservas directas del anfitrión (lo que pagaron por la estancia) y servicios
por mes en Rentabilidad."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models.booking import Booking
from app.models.calendar import CalendarDay
from app.models.enums import BookingStatus, ChannelKind
from app.models.property import Property, UnitType
from app.services import direct_booking_service as direct
from app.services import pricing_app_service, profitability_service
from app.services.availability_service import preview
from app.schemas.pricing import RangeSelection
from tests.test_agent_orchestrator import FakeCM

pytestmark = pytest.mark.anyio
TODAY = date(2026, 12, 15)


async def _unit(session, units=1):
    prop = Property(name="Casa", city="Sabaneta", external_ref="p1", currency="COP")
    session.add(prop)
    await session.flush()
    unit = UnitType(property_id=prop.id, name="Apto", external_ref="u1", units_count=units)
    session.add(unit)
    await session.flush()
    return unit


async def _block(session, cm, unit, first, last):
    from app.services import availability_service

    sel = RangeSelection(first, last)
    prev = await preview(session, unit_type_id=unit.id, selection=sel, action="block")
    await availability_service.apply(session, cm, unit_type_id=unit.id, selection=sel, action="block",
                                     fingerprint=prev.fingerprint)


async def test_crear_cierra_noches_y_respeta_bloqueos_previos(session):
    unit = await _unit(session)
    cm = FakeCM()
    # El anfitrión ya había bloqueado el 20; registra la reserva del 19 al 22 (3 noches).
    await _block(session, cm, unit, date(2026, 12, 20), date(2026, 12, 20))
    cm.published.clear()
    res = await direct.create(session, cm, unit_type_id=unit.id, check_in=date(2026, 12, 19),
                              check_out=date(2026, 12, 22), amount="700000", cleaning_cost=60000,
                              guest_name="  Ana   Gómez ", today=TODAY)
    b = res.booking
    assert res.closed_nights == 2  # 19 y 21 (el 20 ya estaba cerrado)
    closed = set()
    for _, df, dt, n in cm.published:
        assert n == 0
        d = df
        while d <= dt:
            closed.add(d)
            d += timedelta(days=1)
    assert closed == {date(2026, 12, 19), date(2026, 12, 21)}
    assert (b.source, b.channel_kind, b.amount, b.commission, b.guest_name) == (
        "host", ChannelKind.direct, Decimal(700000), Decimal(0), "Ana Gómez")
    assert b.external_ref.startswith("host-")
    # Las noches quedan cerradas y el KPI las cuenta como reservadas, no también como bloqueadas.
    days = (await session.execute(select(CalendarDay).where(CalendarDay.unit_type_id == unit.id))).scalars()
    assert {d.date for d in days if d.is_blocked} >= {date(2026, 12, 19), date(2026, 12, 20), date(2026, 12, 21)}
    k = await pricing_app_service.get_kpis(session, unit.id, date(2026, 12, 1), date(2026, 12, 31))
    assert k["reserved_nights"]["direct"] == 3 and k["blocked_nights"] == 0


async def test_choque_con_otra_reserva(session):
    unit = await _unit(session)
    session.add(Booking(unit_type_id=unit.id, channel_kind=ChannelKind.airbnb, check_in=date(2026, 12, 24),
                        check_out=date(2026, 12, 26), status=BookingStatus.confirmed, external_ref="ab1"))
    await session.flush()
    with pytest.raises(direct.DirectBookingError, match="Ya hay una reserva"):
        await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=date(2026, 12, 25),
                            check_out=date(2026, 12, 27), amount=500000, today=TODAY)
    for ci, co, amount in ((date(2026, 12, 28), date(2026, 12, 28), 1), (date(2026, 12, 28), date(2026, 12, 29), None)):
        with pytest.raises(direct.DirectBookingError):
            await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=ci, check_out=co,
                                amount=amount, today=TODAY)


async def test_pasadas_sin_tocar_el_canal_y_cancelar_reabre(session):
    unit = await _unit(session)
    cm = FakeCM()
    old = await direct.create(session, cm, unit_type_id=unit.id, check_in=date(2026, 11, 2),
                              check_out=date(2026, 11, 5), amount=600000, today=TODAY)
    assert old.closed_nights == 0 and cm.published == []
    res = await direct.create(session, cm, unit_type_id=unit.id, check_in=date(2026, 12, 27),
                              check_out=date(2026, 12, 29), amount=400000, today=TODAY)
    cm.published.clear()
    reopened = await direct.cancel(session, cm, res.booking.id, reopen=True, today=TODAY)
    assert reopened == 2 and res.booking.status == BookingStatus.cancelled and cm.published
    # Una reserva de canal no se cancela desde aquí.
    session.add(Booking(unit_type_id=unit.id, channel_kind=ChannelKind.booking, check_in=date(2027, 1, 5),
                        check_out=date(2027, 1, 6), status=BookingStatus.confirmed, external_ref="bk1"))
    await session.flush()
    ch = (await session.execute(select(Booking).where(Booking.external_ref == "bk1"))).scalar_one()
    with pytest.raises(direct.DirectBookingError):
        await direct.cancel(session, cm, ch.id, reopen=True, today=TODAY)
    with pytest.raises(direct.DirectBookingError):
        await direct.update(session, ch.id, amount=1, fields={"amount"})
    await direct.update(session, ch.id, cleaning_cost=70000, fields={"cleaning_cost"})
    assert ch.cleaning_cost == 70000


async def test_sync_no_toca_las_directas(session):
    from app.channels.base import RemoteBooking
    from app.services import sync_service

    unit = await _unit(session)
    res = await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=date(2026, 12, 19),
                              check_out=date(2026, 12, 21), amount=300000, today=TODAY)

    from tests.test_push import FakeCM as SyncCM

    remote = [RemoteBooking("900", "697411", date(2027, 2, 1), date(2027, 2, 3), channel="booking")]
    await sync_service.import_remote(session, SyncCM(remote), TODAY, TODAY + timedelta(days=60))
    await session.refresh(res.booking)
    assert res.booking.status == BookingStatus.confirmed and res.booking.amount == 300000
    refs = {b.external_ref for b in (await session.execute(select(Booking))).scalars()}
    assert "900" in refs  # la sync sí corrió


async def test_rentabilidad_con_directas_aseo_y_servicios(session):
    unit = await _unit(session)
    await profitability_service.save_settings(session, unit.id, reference_rent=None, fixed_costs=Decimal(100000),
                                              cleaning_per_stay=Decimal(50000))
    # 700.000 por 3 noches que cruzan de mes (30 nov, 1 y 2 dic), aseo propio 60.000.
    await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=date(2026, 11, 30),
                        check_out=date(2026, 12, 3), amount=700000, cleaning_cost=60000, today=TODAY)
    # Directa sin aseo propio: usa el por defecto (50.000).
    await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=date(2026, 10, 10),
                        check_out=date(2026, 10, 12), amount=400000, today=TODAY)
    await profitability_service.save_utilities(session, unit.id, date(2026, 10, 1),
                                               {"utilities": Decimal(180000), "internet": Decimal(90000)})
    await profitability_service.save_utilities(session, unit.id, date(2026, 12, 1), {"utilities": Decimal(200000)})
    rep = await profitability_service.report(session, unit.id, today=TODAY)
    m = {r["month"]: r for r in rep["months"]}
    oct_, nov, dec = m["2026-10"], m["2026-11"], m["2026-12"]
    assert oct_["gross"] == 400000 and oct_["cleaning"] == 50000 and oct_["commission"] == 0
    assert oct_["utilities"] == 270000 and not oct_["utilities_estimated"] and not oct_["estimated"]
    assert oct_["net"] == 400000 - 50000 - 100000 - 270000
    assert nov["gross"] == 233333 and nov["cleaning"] == 60000  # aseo en el mes de llegada, una vez
    assert nov["utilities"] == 270000 and nov["utilities_estimated"]  # arrastra la de octubre
    assert dec["gross"] == 466667 and dec["cleaning"] == 0
    assert dec["utilities"] == 200000 + 90000 and dec["utilities_estimated"]  # internet arrastrado
    assert m["2026-09"]["utilities"] == 270000  # antes de la primera factura: la primera conocida
    await profitability_service.save_utilities(session, unit.id, date(2026, 12, 1), {"utilities": None})
    rep = await profitability_service.report(session, unit.id, today=TODAY)
    assert {b["month"] for b in rep["utility_bills"]} == {"2026-10"}


async def test_otra_cuenta_no_ve_ni_toca(session, other_session):
    unit = await _unit(session)
    res = await direct.create(session, FakeCM(), unit_type_id=unit.id, check_in=date(2026, 12, 19),
                              check_out=date(2026, 12, 21), amount=300000, today=TODAY)
    await profitability_service.save_utilities(session, unit.id, date(2026, 12, 1), {"internet": Decimal(90000)})
    await session.commit()
    with pytest.raises(direct.DirectBookingError, match="no existe"):
        await direct.create(other_session, FakeCM(), unit_type_id=unit.id, check_in=date(2027, 1, 1),
                            check_out=date(2027, 1, 2), amount=1, today=TODAY)
    with pytest.raises(direct.DirectBookingError, match="no existe"):
        await direct.cancel(other_session, FakeCM(), res.booking.id, reopen=True, today=TODAY)
    with pytest.raises(direct.DirectBookingError, match="no existe"):
        await direct.update(other_session, res.booking.id, amount=1, fields={"amount"})
    from app.models.finance import UnitUtilityBill

    assert (await other_session.execute(select(UnitUtilityBill))).scalars().all() == []
