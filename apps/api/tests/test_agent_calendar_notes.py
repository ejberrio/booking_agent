"""Feature 048: notas del calendario desde el chat (día, rango, días sueltos, reserva y
nota al bloquear). Siempre propuesta → confirmación."""

from datetime import date

import pytest
from sqlalchemy import select

from app.agent import tools
from app.agent.orchestrator import run_turn
from app.models.booking import Booking
from app.models.calendar import CalendarNote
from app.models.enums import BookingStatus, ChannelKind
from tests.test_agent_orchestrator import FakeCM, FakeLLM, call, setup


async def _notes(session, unit_id):
    res = await session.execute(
        select(CalendarNote).where(CalendarNote.unit_type_id == unit_id).order_by(CalendarNote.date_from)
    )
    return [(n.date_from, n.date_to, n.text) for n in res.scalars()]


async def _propose_and_confirm(session, conv, cm, tool, args):
    r1 = await run_turn(session, cm, FakeLLM([call(tool, args)]), conversation_id=conv.id, user_text="x")
    assert r1.pending_action_id is not None and r1.applied is False
    r2 = await run_turn(session, cm, FakeLLM([call("confirm_pending", {})]), conversation_id=conv.id, user_text="sí")
    assert r2.applied is True
    return r1, r2


async def test_nota_un_dia_y_rango(session):
    conv, _, unit = await setup(session)
    cm = FakeCM()
    r1, _ = await _propose_and_confirm(session, conv, cm, "propose_calendar_note",
                                       {"unit_type_id": unit.id, "text": "Pintar balcón", "date_from": "2026-07-10"})
    assert "Pintar balcón" in r1.text
    await _propose_and_confirm(session, conv, cm, "propose_calendar_note",
                               {"unit_type_id": unit.id, "text": "Viaje", "date_from": "2026-07-20", "date_to": "2026-07-23"})
    assert await _notes(session, unit.id) == [
        (date(2026, 7, 10), date(2026, 7, 10), "Pintar balcón"),
        (date(2026, 7, 20), date(2026, 7, 23), "Viaje"),
    ]
    assert cm.published == []  # una nota nunca toca el Channel Manager


async def test_nota_dias_sueltos_agrupa_tramos(session):
    conv, _, unit = await setup(session)
    await _propose_and_confirm(session, conv, FakeCM(), "propose_calendar_note", {
        "unit_type_id": unit.id, "text": "Aseo profundo",
        "dates": ["2026-07-03", "2026-07-01", "2026-07-02", "2026-07-08"],
    })
    assert await _notes(session, unit.id) == [
        (date(2026, 7, 1), date(2026, 7, 3), "Aseo profundo"),
        (date(2026, 7, 8), date(2026, 7, 8), "Aseo profundo"),
    ]


async def test_nota_de_reserva_cubre_sus_noches(session):
    conv, _, unit = await setup(session)
    bk = Booking(unit_type_id=unit.id, channel_kind=ChannelKind.airbnb, check_in=date(2026, 8, 5),
                 check_out=date(2026, 8, 9), status=BookingStatus.confirmed, external_ref="ab-9",
                 guest_name="Huésped Secreto")
    session.add(bk)
    await session.flush()
    rows = await tools.exec_read(session, "get_bookings", {"date_from": "2026-08-01", "date_to": "2026-08-31"})
    assert rows[0]["id"] == bk.id and rows[0]["unit_type_id"] == unit.id
    assert "guest_name" not in rows[0]
    r1, _ = await _propose_and_confirm(session, conv, FakeCM(), "propose_calendar_note",
                                       {"text": "Llegan con mascota", "booking_id": bk.id})
    assert "Huésped Secreto" not in r1.text
    assert await _notes(session, unit.id) == [(date(2026, 8, 5), date(2026, 8, 8), "Llegan con mascota")]


async def test_bloqueo_con_nota_solo_en_noches_bloqueadas(session):
    conv, _, unit = await setup(session)
    # Reserva el sábado 11: el bloqueo la omite y la nota no debe cubrirla.
    session.add(Booking(unit_type_id=unit.id, channel_kind=ChannelKind.booking, check_in=date(2026, 7, 11),
                        check_out=date(2026, 7, 12), status=BookingStatus.confirmed, external_ref="bk-x"))
    await session.flush()
    cm = FakeCM()
    r1, r2 = await _propose_and_confirm(session, conv, cm, "propose_block_availability", {
        "unit_type_id": unit.id, "date_from": "2026-07-10", "date_to": "2026-07-13", "note": "Mantenimiento",
    })
    assert "Mantenimiento" in r1.text and "nota" in r2.text
    notes = await _notes(session, unit.id)
    assert [(a, b) for a, b, _ in notes] == [
        (date(2026, 7, 10), date(2026, 7, 10)),
        (date(2026, 7, 12), date(2026, 7, 13)),
    ]
    assert all(t == "Mantenimiento" for _, _, t in notes)
    assert cm.published


async def test_nota_invalida_no_propone(session):
    _, _, unit = await setup(session)
    for args in (
        {"unit_type_id": unit.id, "text": "   ", "date_from": "2026-07-10"},
        {"unit_type_id": unit.id, "text": "x" * 501, "date_from": "2026-07-10"},
        {"unit_type_id": unit.id, "text": "ok"},
        {"text": "ok", "date_from": "2026-07-10"},
        {"unit_type_id": unit.id, "text": "ok", "date_from": "2026-07-12", "date_to": "2026-07-10"},
    ):
        with pytest.raises(ValueError):
            await tools.build_proposal(session, "propose_calendar_note", args)
    with pytest.raises(ValueError):
        await tools.build_proposal(session, "propose_block_availability", {
            "unit_type_id": unit.id, "date_from": "2026-07-10", "date_to": "2026-07-10", "note": " ",
        })
