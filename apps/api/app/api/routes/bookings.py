"""Reservas para la web (feature 016) y reservas directas del anfitrión (feature 052).

El nombre del huésped es dato personal: viaja únicamente API→web autenticada y
nunca se registra en logs (el middleware solo loguea method/path/status).
"""

from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.factory import get_adapter
from app.db.session import get_session
from app.models.booking import Booking
from app.models.enums import BookingStatus
from app.services import direct_booking_service as direct
from app.services.usage_service import local_today

router = APIRouter()


@router.get("")
async def list_bookings(
    unit_type_id: int, date_from: date, date_to: date, session: AsyncSession = Depends(get_session)
):
    """Reservas confirmadas cuya estancia solapa el rango (noches [check_in, check_out))."""
    rows = (
        (
            await session.execute(
                select(Booking)
                .where(
                    Booking.unit_type_id == unit_type_id,
                    Booking.status == BookingStatus.confirmed,
                    Booking.check_in <= date_to,
                    Booking.check_out > date_from,
                )
                .order_by(Booking.check_in, Booking.id)
            )
        )
        .scalars()
        .all()
    )
    return {
        "bookings": [
            {
                "id": b.id,
                "guest_name": b.guest_name,
                "channel": b.channel_kind.value,
                "check_in": b.check_in.isoformat(),
                "check_out": b.check_out.isoformat(),
                "nights": (b.check_out - b.check_in).days,
                "status": b.status.value,
                "external_ref": b.external_ref,
                "source": b.source,
                "amount": str(b.amount) if b.amount is not None else None,
                "currency": b.currency,
                "cleaning_cost": str(b.cleaning_cost) if b.cleaning_cost is not None else None,
            }
            for b in rows
        ]
    }


class DirectIn(BaseModel):
    unit_type_id: int
    check_in: date
    check_out: date
    amount: Decimal = Field(ge=0, le=10**10)
    cleaning_cost: Decimal | None = Field(default=None, ge=0, le=10**9)
    guest_name: str | None = Field(default=None, max_length=200)


class DirectPatch(BaseModel):
    amount: Decimal | None = Field(default=None, ge=0, le=10**10)
    cleaning_cost: Decimal | None = Field(default=None, ge=0, le=10**9)
    guest_name: str | None = Field(default=None, max_length=200)


class CancelIn(BaseModel):
    reopen: bool = True


def _422(exc: Exception) -> HTTPException:
    return HTTPException(status_code=422, detail=str(exc))


@router.post("/direct")
async def create_direct(req: DirectIn, session: AsyncSession = Depends(get_session)):
    """Reserva hecha fuera de las plataformas: cierra sus noches y guarda lo que pagaron."""
    adapter = get_adapter(session)
    try:
        res = await direct.create(
            session, adapter, unit_type_id=req.unit_type_id, check_in=req.check_in,
            check_out=req.check_out, amount=req.amount, cleaning_cost=req.cleaning_cost,
            guest_name=req.guest_name, today=local_today(),
        )
    except direct.DirectBookingError as exc:
        raise _422(exc) from None
    finally:
        await adapter.aclose()
    await session.commit()
    return {"id": res.booking.id, "closed_nights": res.closed_nights, "note": res.note}


@router.patch("/{booking_id}")
async def update_booking(booking_id: int, req: DirectPatch, session: AsyncSession = Depends(get_session)):
    try:
        b = await direct.update(session, booking_id, amount=req.amount, cleaning_cost=req.cleaning_cost,
                                guest_name=req.guest_name, fields=set(req.model_fields_set))
    except direct.DirectBookingError as exc:
        raise _422(exc) from None
    await session.commit()
    return {"id": b.id}


@router.post("/{booking_id}/cancel")
async def cancel_direct(booking_id: int, req: CancelIn, session: AsyncSession = Depends(get_session)):
    adapter = get_adapter(session)
    try:
        reopened = await direct.cancel(session, adapter, booking_id, reopen=req.reopen, today=local_today())
    except direct.DirectBookingError as exc:
        raise _422(exc) from None
    finally:
        await adapter.aclose()
    await session.commit()
    return {"reopened_nights": reopened}
