"""Reconocer las reservas que ya existían al cambiar de Channel Manager (feature 067).

Beds24 y Hostex numeran la misma reserva de forma distinta. Sin esto, la primera sincronización con
el nuevo las crearía otra vez: ingresos dobles y el registro del huésped en la fila vieja. La fila
no se reemplaza: conserva su id (registro, aseo, notas) y solo cambia a qué reserva remota apunta.

Sirve en los dos sentidos. Mientras la cuenta no cambie de Channel Manager no hay nada que reconocer.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.base import RemoteBooking
from app.models.booking import Booking
from app.models.enums import BookingStatus, ChannelKind, IssueStatus, SyncIssueKind
from app.models.sync import SyncIssue


@dataclass(frozen=True)
class Incoming:
    """Una reserva remota ya traducida a la unidad, el canal y el estado de StayLever."""

    remote: RemoteBooking
    unit_id: int
    kind: ChannelKind
    status: BookingStatus


@dataclass
class Plan:
    pairs: list[tuple[Booking, Incoming]] = field(default_factory=list)
    #: Reservas remotas que se parecen a más de una guardada: no se adivina cuál es.
    doubtful: set[str] = field(default_factory=set)


def number(value: str | None) -> str:
    return "".join((value or "").split()).upper()


def _different(a: str, b: str) -> bool:
    """Dos números del mismo tipo que no coinciden son dos reservas. Si son de tipos distintos
    (uno solo dígitos y el otro no), cada Channel Manager usa un código propio: no dicen nada."""
    return bool(a and b) and a != b and a.isdigit() == b.isdigit()


def _pop_pairs(rows: list[Booking], news: list[Incoming],
               key_row: Callable, key_new: Callable, plan: Plan) -> None:
    """Empareja lo que tenga la misma clave en los dos lados, si hay la misma cantidad."""
    a, b = defaultdict(list), defaultdict(list)
    for r in rows:
        a[key_row(r)].append(r)
    for n in news:
        b[key_new(n)].append(n)
    for key in a.keys() & b.keys():
        if len(a[key]) == len(b[key]):
            for r, n in zip(a[key], b[key], strict=True):
                plan.pairs.append((r, n))
                rows.remove(r)
                news.remove(n)


def match(rows: Iterable[Booking], news: Iterable[Incoming]) -> Plan:
    """`rows`: reservas guardadas del Channel Manager anterior. `news`: las del nuevo que aún no
    están guardadas. Primero por el número de reserva del canal; si no sirve, por fechas."""
    plan, rows, left = Plan(), list(rows), list(news)
    unsure: list[Booking] = []

    by_number: dict[tuple, tuple[list, list]] = defaultdict(lambda: ([], []))
    for r in rows:
        if ref := number(r.channel_ref):
            by_number[r.unit_type_id, r.channel_kind, ref][0].append(r)
    for n in left:
        if ref := number(n.remote.channel_ref):
            by_number[n.unit_id, n.kind, ref][1].append(n)
    for mine, theirs in by_number.values():
        if not (mine and theirs):
            continue
        before = len(plan.pairs)
        # Un pedido con varias estancias repite el número: se separan por fechas.
        _pop_pairs(mine, theirs, lambda r: (r.check_in, r.check_out),
                   lambda n: (n.remote.check_in, n.remote.check_out), plan)
        if len(mine) == len(theirs) == 1:  # la misma reserva, con las fechas cambiadas
            plan.pairs.append((mine[0], theirs[0]))
        elif mine and theirs:
            plan.doubtful.update(n.remote.external_id for n in theirs)
            unsure += mine
        for r, n in plan.pairs[before:]:
            rows.remove(r)
            left.remove(n)
    left = [n for n in left if n.remote.external_id not in plan.doubtful]
    rows = [r for r in rows if r not in unsure]

    def alike(r: Booking, n: Incoming) -> bool:
        return ((r.unit_type_id, r.channel_kind, r.status, r.check_in, r.check_out)
                == (n.unit_id, n.kind, n.status, n.remote.check_in, n.remote.check_out)
                and not _different(number(r.channel_ref), number(n.remote.channel_ref)))

    options = {n.remote.external_id: [r for r in rows if alike(r, n)] for n in left}
    for n in left:
        mine = options[n.remote.external_id]
        if len(mine) == 1 and sum(mine[0] in o for o in options.values()) == 1:
            plan.pairs.append((mine[0], n))
        elif mine:
            plan.doubtful.add(n.remote.external_id)
    return plan


async def _previous(session: AsyncSession, unit_ids: Iterable[int], provider: str) -> list[Booking]:
    """Reservas de estas unidades que llegaron por OTRO Channel Manager."""
    return list((await session.execute(
        select(Booking).where(
            Booking.unit_type_id.in_(list(unit_ids)), Booking.source == "channel",
            Booking.provider.is_not(None), Booking.provider != provider,
        ).order_by(Booking.id)
    )).scalars())


async def adopt(session: AsyncSession, news: list[Incoming], unit_ids: Iterable[int],
                provider: str, today: date) -> set[str]:
    """Pasa al Channel Manager actual las reservas que reconoce. Devuelve las dudosas."""
    rows = await _previous(session, unit_ids, provider)
    if not rows or not news:
        return set()
    known = set((await session.execute(
        select(Booking.external_ref).where(
            Booking.external_ref.in_([n.remote.external_id for n in news]))
    )).scalars())
    plan = match(rows, [n for n in news if n.remote.external_id not in known])
    for row, n in plan.pairs:
        row.external_ref = n.remote.external_id
        row.provider = provider
        row.adopted_on = today
    await session.flush()
    return plan.doubtful


def keeps_amount(row: Booking) -> bool:
    """La estancia ya había terminado cuando se cambió de Channel Manager: su valor no se toca,
    para que la rentabilidad de los meses pasados no se mueva."""
    return (row.adopted_on is not None and row.check_out <= row.adopted_on
            and row.amount is not None)


_NAMES = {"beds24": "Beds24", "hostex": "Hostex"}
_CHANNELS = {ChannelKind.booking: "Booking.com", ChannelKind.airbnb: "Airbnb"}


async def track(session: AsyncSession, unit_ids: Iterable[int], provider: str, today: date,
                run_id: int | None) -> int:
    """Una incidencia por cada reserva vigente del Channel Manager anterior que el actual no trae.
    La reserva se conserva: que no llegue no significa que esté cancelada. Se cierra sola cuando se
    reconoce o termina, y si el anfitrión la cierra no se vuelve a abrir. Devuelve las nuevas."""
    pending = {
        f"booking:{b.id} provider:{provider}": b
        for b in await _previous(session, unit_ids, provider)
        if b.status == BookingStatus.confirmed and b.check_out > today
    }
    seen = (await session.execute(
        select(SyncIssue).where(SyncIssue.kind == SyncIssueKind.booking_unmatched)
    )).scalars().all()
    for issue in seen:
        if issue.status == IssueStatus.open and issue.entity_ref not in pending:
            issue.status = IssueStatus.resolved
    new = pending.keys() - {i.entity_ref for i in seen}
    for ref in sorted(new):
        b = pending[ref]
        session.add(SyncIssue(
            sync_run_id=run_id, kind=SyncIssueKind.booking_unmatched, entity_ref=ref,
            detail=(f"La reserva de {_CHANNELS.get(b.channel_kind, 'venta directa')} del "
                    f"{b.check_in:%d/%m/%Y} al {b.check_out:%d/%m/%Y} llegó por "
                    f"{_NAMES.get(b.provider, b.provider)} y no se reconoce en "
                    f"{_NAMES.get(provider, provider)}. StayLever la conserva: revisa si sigue "
                    "vigente y que esas noches estén cerradas"),
        ))
    await session.flush()
    return len(new)
