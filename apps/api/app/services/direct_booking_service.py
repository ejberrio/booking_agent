"""Reservas directas que el anfitrión registra a mano (feature 052).

Antes el anfitrión solo bloqueaba esos días. Ahora queda una reserva con lo que le pagaron
por toda la estancia (no por noche) y el aseo, para que Rentabilidad sea real.

Reglas:
- Se cierran primero las noches FUTURAS en los canales (bloqueo normal, auditado) y después
  se crea la reserva: al revés, el bloqueo las saltaría por "reservada" y nunca se cerrarían.
- Sirve sobre noches que el anfitrión ya había bloqueado (su caso habitual).
- Rechaza choques con otra reserva confirmada (según las unidades del tipo).
- `external_ref` = "host-…" y `source` = "host": la sync de Beds24 y el iCal no la tocan.
- Fechas pasadas se aceptan (cargar reservas viejas) sin escribir al canal.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.booking import Booking
from app.models.enums import BookingStatus, ChangeOrigin, ChannelKind
from app.models.property import Property, UnitType
from app.schemas.pricing import RangeSelection
from app.services import availability_service

SOURCE_HOST = "host"
MAX_NIGHTS = 366
MAX_AMOUNT = Decimal(10**10)


class DirectBookingError(ValueError):
    """Mensaje legible para el anfitrión."""


@dataclass
class DirectResult:
    booking: Booking
    closed_nights: int = 0  # noches que se cerraron en los canales ahora
    note: str | None = None


def money(value, field: str, *, required: bool = False) -> Decimal | None:
    if value is None or value == "":
        if required:
            raise DirectBookingError(f"Falta {field}.")
        return None
    try:
        d = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise DirectBookingError(f"{field} no es un número válido.") from None
    if d < 0 or d > MAX_AMOUNT:
        raise DirectBookingError(f"{field} está fuera de rango.")
    return d.quantize(Decimal(1))


def _name(value) -> str | None:
    name = " ".join(str(value or "").split())[:200]
    return name or None


async def _unit(session: AsyncSession, unit_type_id) -> UnitType:
    try:
        uid = int(unit_type_id)
    except (TypeError, ValueError):
        raise DirectBookingError("Unidad inválida.") from None
    unit = await session.get(UnitType, uid)
    if unit is None:
        raise DirectBookingError("Esa unidad no existe.")
    return unit


async def _check_overlap(
    session: AsyncSession, unit: UnitType, check_in: date, check_out: date, *, exclude_id: int | None = None
) -> None:
    rows = (
        await session.execute(
            select(Booking).where(
                Booking.unit_type_id == unit.id,
                Booking.status == BookingStatus.confirmed,
                Booking.check_in < check_out,
                Booking.check_out > check_in,
            )
        )
    ).scalars().all()
    capacity = max(unit.units_count or 1, 1)
    d = check_in
    while d < check_out:
        taken = sum(1 for b in rows if b.id != exclude_id and b.check_in <= d < b.check_out)
        if taken >= capacity:
            raise DirectBookingError(
                f"Ya hay una reserva la noche del {d.isoformat()}. Revisa las fechas."
            )
        d += timedelta(days=1)


async def _close_future(
    session: AsyncSession, channel, unit: UnitType, check_in: date, check_out: date, today: date
) -> tuple[int, str | None]:
    first = max(check_in, today)
    last = check_out - timedelta(days=1)
    if first > last:
        return 0, None
    if (unit.units_count or 1) > 1:
        # Con varias unidades iguales, cerrar = cerrar todas; mejor no tocar la disponibilidad.
        return 0, "Como esta unidad tiene varias habitaciones iguales, no cerré noches: ajusta la disponibilidad si hace falta."
    sel = RangeSelection(first, last)
    prev = await availability_service.preview(session, unit_type_id=unit.id, selection=sel, action="block")
    if prev.affected_count == 0:
        return 0, None
    res = await availability_service.apply(
        session, channel, unit_type_id=unit.id, selection=sel, action="block",
        fingerprint=prev.fingerprint, origin=ChangeOrigin.manual,
    )
    return len(res.applied), None


async def create(
    session: AsyncSession, channel, *, unit_type_id, check_in: date, check_out: date, amount,
    cleaning_cost=None, guest_name=None, today: date,
) -> DirectResult:
    unit = await _unit(session, unit_type_id)
    nights = (check_out - check_in).days
    if nights < 1:
        raise DirectBookingError("La salida debe ser después de la llegada.")
    if nights > MAX_NIGHTS:
        raise DirectBookingError("La estancia es demasiado larga (máximo un año).")
    total = money(amount, "el valor pagado", required=True)
    cleaning = money(cleaning_cost, "el aseo")
    await _check_overlap(session, unit, check_in, check_out)
    closed, note = await _close_future(session, channel, unit, check_in, check_out, today)
    prop = await session.get(Property, unit.property_id)
    b = Booking(
        unit_type_id=unit.id, channel_kind=ChannelKind.direct, check_in=check_in, check_out=check_out,
        status=BookingStatus.confirmed, external_ref=f"host-{secrets.token_hex(6)}",
        guest_name=_name(guest_name), amount=total, commission=Decimal(0),
        currency=(prop.currency if prop and prop.currency else "COP"),
        source=SOURCE_HOST, cleaning_cost=cleaning,
    )
    session.add(b)
    await session.flush()
    return DirectResult(b, closed, note)


async def _own(session: AsyncSession, booking_id) -> Booking:
    try:
        bid = int(booking_id)
    except (TypeError, ValueError):
        raise DirectBookingError("Reserva inválida.") from None
    b = await session.get(Booking, bid)
    if b is None:
        raise DirectBookingError("Esa reserva no existe.")
    return b


async def update(session: AsyncSession, booking_id, *, amount=None, cleaning_cost=None,
                 guest_name=None, fields: set[str]) -> Booking:
    """Edita lo que pagaron, el aseo o el nombre. En reservas de canal solo el aseo (el valor
    lo informa el canal); las fechas no se editan: cancela y vuelve a registrarla."""
    b = await _own(session, booking_id)
    if "amount" in fields:
        if b.source != SOURCE_HOST:
            raise DirectBookingError("El valor de una reserva de canal lo informa el canal.")
        b.amount = money(amount, "el valor pagado", required=True)
    if "cleaning_cost" in fields:
        b.cleaning_cost = money(cleaning_cost, "el aseo")
    if "guest_name" in fields:
        if b.source != SOURCE_HOST:
            raise DirectBookingError("El nombre de una reserva de canal lo informa el canal.")
        b.guest_name = _name(guest_name)
    await session.flush()
    return b


async def cancel(session: AsyncSession, channel, booking_id, *, reopen: bool, today: date) -> int:
    """Cancela una reserva directa; con `reopen` vuelve a abrir sus noches futuras."""
    b = await _own(session, booking_id)
    if b.source != SOURCE_HOST:
        raise DirectBookingError("Solo puedes cancelar aquí las reservas directas que registraste.")
    if b.status != BookingStatus.confirmed:
        return 0
    b.status = BookingStatus.cancelled
    await session.flush()
    first = max(b.check_in, today)
    last = b.check_out - timedelta(days=1)
    if not reopen or first > last:
        return 0
    sel = RangeSelection(first, last)
    prev = await availability_service.preview(session, unit_type_id=b.unit_type_id, selection=sel, action="open")
    if prev.affected_count == 0:
        return 0
    res = await availability_service.apply(
        session, channel, unit_type_id=b.unit_type_id, selection=sel, action="open",
        fingerprint=prev.fingerprint, origin=ChangeOrigin.manual,
    )
    return len(res.applied)
