"""Eventos equivocados (feature 057): el anfitrión oculta un evento que no es real o no es
en su zona, y deja de mover sus precios, su resumen y la lista de eventos.

Solo afecta a su cuenta (la tabla de eventos es compartida por ciudad). La marca compara por
fecha y nombre parecido (`similar_names`), así que también oculta los duplicados del mismo
evento y sobrevive a que la búsqueda diaria lo vuelva a crear.
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event_flag import EventFlag
from app.models.market import Event
from app.services import event_service

MAX_FLAGS = 300


class FlagError(ValueError):
    """Mensajes fijos para el anfitrión."""


async def list_flags(session: AsyncSession) -> list[EventFlag]:
    return list((await session.execute(
        select(EventFlag).order_by(EventFlag.start_date, EventFlag.id))).scalars())


def matches(flag: EventFlag, ev) -> bool:
    return flag.start_date == ev.start_date and event_service.similar_names(flag.name, ev.name)


def without_flagged(events, flags: list[EventFlag]):
    """Quita de una lista los eventos que la cuenta marcó como equivocados."""
    if not flags:
        return list(events)
    return [e for e in events if not any(matches(f, e) for f in flags)]


async def visible(session: AsyncSession, events):
    """`without_flagged` con las marcas de la cuenta de la sesión."""
    events = list(events)
    if not events:
        return events
    return without_flagged(events, await list_flags(session))


async def flag(session: AsyncSession, *, event_id: int | None = None, name: str | None = None,
               start_date: date | None = None, today: date | None = None) -> EventFlag:
    """Marca un evento (por id, o por nombre + fecha para sugerencias viejas) y recalcula
    las sugerencias de esas fechas. Si ya estaba marcado, devuelve la marca existente."""
    end: date | None = None
    location: str | None = None
    if event_id is not None:
        ev = await session.get(Event, event_id)
        if ev is None:
            raise LookupError("evento")
        name, start_date, end, location = ev.name, ev.start_date, ev.end_date, ev.location
    name = " ".join((name or "").split())[:300]
    if not name or start_date is None:
        raise FlagError("Falta el nombre o la fecha del evento.")
    flags = await list_flags(session)
    probe = type("P", (), {"name": name, "start_date": start_date})
    existing = next((f for f in flags if matches(f, probe)), None)
    if existing is not None:
        return existing
    if len(flags) >= MAX_FLAGS:
        raise FlagError(f"Llegaste al tope de {MAX_FLAGS} eventos ocultos.")
    row = EventFlag(name=name, start_date=start_date, end_date=end,
                    location=(location or None) and location[:300])
    session.add(row)
    await session.flush()
    await _regenerate(session, row, today)
    return row


async def unflag(session: AsyncSession, flag_id: int, *, today: date | None = None) -> None:
    row = await session.get(EventFlag, flag_id)
    if row is None:
        raise LookupError("marca")
    await session.delete(row)
    await session.flush()
    await _regenerate(session, row, today)


async def clear_matching(session: AsyncSession, name: str, start_date: date) -> int:
    """El anfitrión reporta el evento como real (feature 035): se quita su marca."""
    probe = type("P", (), {"name": name, "start_date": start_date})
    n = 0
    for f in await list_flags(session):
        if matches(f, probe):
            await session.delete(f)
            n += 1
    if n:
        await session.flush()
    return n


async def _regenerate(session: AsyncSession, row: EventFlag, today: date | None) -> None:
    from app.services import event_report_service

    today = today or date.today()
    last = row.end_date or row.start_date
    if last < today:
        return
    # Hasta un día después: la sugerencia de un evento puede cubrir la noche siguiente.
    await event_report_service._regenerate(session, row.start_date, last + timedelta(days=1), today)
