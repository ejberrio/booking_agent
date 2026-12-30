"""Protección de moneda (feature 064).

Un precio viaja al Channel Manager como un número sin moneda: 250000 en pesos escrito en un
anuncio en dólares es un error de miles de veces. Por eso:

- La moneda de una propiedad que ya tiene precios no cambia sola: la que informa el Channel
  Manager se guarda aparte (`remote_currency`) y, si no es la misma, queda una incidencia.
- Antes de publicar un precio se comprueba que coincidan. No cuesta consultas en Beds24.
- Hostex tiene una moneda por anuncio: se revisan todas, y si alguna falta, no se publica.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.errors import ChannelError
from app.models.calendar import Rate
from app.models.enums import IssueStatus, SyncIssueKind
from app.models.property import Property, UnitType
from app.models.sync import SyncIssue


class CurrencyMismatch(ChannelError):
    """El anuncio está en otra moneda (o no se sabe en cuál): no se envía el precio."""


async def adopt(session: AsyncSession, prop: Property, remote: str | None) -> None:
    """Registra la moneda que informa el Channel Manager. Su silencio no borra nada, y si la
    propiedad ya tiene precios conserva la suya."""
    if not remote:
        return
    prop.remote_currency = remote
    if prop.currency == remote:
        return
    priced = (
        await session.execute(
            select(Rate.id).join(UnitType, UnitType.id == Rate.unit_type_id)
            .where(UnitType.property_id == prop.id).limit(1)
        )
    ).first()
    if priced is None:
        prop.currency = remote


def mismatch(prop: Property) -> str | None:
    """Mensaje si el Channel Manager informa otra moneda; None si coincide o no la informa."""
    if prop.remote_currency and prop.remote_currency != prop.currency:
        return _message(prop.currency, prop.remote_currency)
    return None


def _message(own: str, other: str) -> str:
    return (f"el anuncio está en {other} y StayLever maneja {own}: "
            "no se envían precios hasta que coincidan")


async def track(session: AsyncSession, prop: Property, run_id: int | None) -> bool:
    """Una sola incidencia abierta por propiedad; se cierra sola cuando coinciden.
    True si se abrió ahora."""
    ref = f"currency property:{prop.id}"
    open_ = (
        await session.execute(
            select(SyncIssue).where(SyncIssue.entity_ref == ref, SyncIssue.status == IssueStatus.open)
        )
    ).scalars().all()
    detail = mismatch(prop)
    if detail is None:
        for issue in open_:
            issue.status = IssueStatus.resolved
        return False
    if open_:
        return False
    session.add(SyncIssue(sync_run_id=run_id, kind=SyncIssueKind.price_discrepancy,
                          entity_ref=ref, detail=detail))
    return True


async def ensure(session: AsyncSession, adapter, unit: UnitType) -> None:
    """Lanza `CurrencyMismatch` si el precio llegaría a un anuncio en otra moneda."""
    prop = await session.get(Property, unit.property_id)
    if prop is None:
        return
    if detail := mismatch(prop):
        raise CurrencyMismatch(detail)
    ask = getattr(adapter, "price_currencies", None)
    if ask is None:
        return
    for currency in sorted(await ask(unit.external_ref)):
        if not currency:
            raise CurrencyMismatch("el Channel Manager no informa la moneda del anuncio: "
                                   "no se envían precios sin saberla")
        if currency != prop.currency:
            raise CurrencyMismatch(_message(prop.currency, currency))

