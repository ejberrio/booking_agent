"""Estadía mínima (feature 053): por defecto de la unidad y excepciones por fecha.

Se escribe en el calendario del Channel Manager día a día (`minStay` de Beds24), que es lo
que reciben Booking.com y Airbnb; la copia local (`CalendarDay.min_stay`) se actualiza al
confirmar y en cada sincronización. El "por defecto" no toca las fechas que ya tienen un
mínimo distinto (las excepciones del anfitrión: conciertos, temporada alta…).

Ojo: los planes de tarifa creados dentro del extranet de Booking (p. ej. "Weekly Rate") pueden
tener restricciones propias que Beds24 no controla.
"""

from __future__ import annotations

from collections import Counter
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.base import ChannelManager
from app.models.calendar import CalendarDay, MinStayChange
from app.models.property import UnitType

MAX_NIGHTS = 30
#: Hasta dónde se aplica el mínimo por defecto (el calendario de Beds24 llega a ~2 años).
HORIZON_DAYS = 730
MAX_RANGE_DAYS = 400


class MinStayError(ValueError):
    pass


def _nights(value) -> int:
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise MinStayError("la estadía mínima debe ser un número de noches") from None
    if not 1 <= n <= MAX_NIGHTS:
        raise MinStayError(f"la estadía mínima debe estar entre 1 y {MAX_NIGHTS} noches")
    return n


async def _unit(session: AsyncSession, unit_type_id) -> UnitType:
    unit = await session.get(UnitType, int(unit_type_id)) if unit_type_id is not None else None
    if unit is None:
        raise MinStayError("no existe esa unidad")
    if not unit.external_ref:
        raise MinStayError("la unidad no está conectada al channel manager")
    return unit


def ranges(days: dict[date, int]) -> list[dict]:
    """Agrupa días consecutivos con el mismo mínimo: [{from, to, nights}]."""
    out: list[dict] = []
    for d in sorted(days):
        n = days[d]
        last = out[-1] if out else None
        if last and last["nights"] == n and date.fromisoformat(last["to"]) + timedelta(days=1) == d:
            last["to"] = d.isoformat()
        else:
            out.append({"from": d.isoformat(), "to": d.isoformat(), "nights": n})
    return out


def _contiguous(days: list[date]) -> list[tuple[date, date]]:
    out: list[tuple[date, date]] = []
    for d in sorted(days):
        if out and out[-1][1] + timedelta(days=1) == d:
            out[-1] = (out[-1][0], d)
        else:
            out.append((d, d))
    return out


async def local(session: AsyncSession, unit_type_id: int, date_from: date, date_to: date) -> dict[date, int]:
    rows = await session.execute(
        select(CalendarDay.date, CalendarDay.min_stay).where(
            CalendarDay.unit_type_id == unit_type_id,
            CalendarDay.date >= date_from,
            CalendarDay.date <= date_to,
            CalendarDay.min_stay.is_not(None),
        )
    )
    return {d: int(n) for d, n in rows.all()}


def guess_default(unit: UnitType, days: dict[date, int]) -> int | None:
    """El elegido en StayLever o, si no, el más común del calendario."""
    if unit.min_stay_default:
        return unit.min_stay_default
    common = Counter(days.values()).most_common(1)
    return common[0][0] if common else None


async def overview(session: AsyncSession, unit_type_id: int, today: date, days: int = 180) -> dict:
    unit = await session.get(UnitType, unit_type_id)
    if unit is None:
        raise MinStayError("no existe esa unidad")
    cur = await local(session, unit_type_id, today, today + timedelta(days=days))
    default = guess_default(unit, cur)
    return {
        "unit_type_id": unit_type_id,
        "default": default,
        "default_chosen": unit.min_stay_default is not None,
        "exceptions": [r for r in ranges(cur) if r["nights"] != default],
    }


def check_range(date_from: date, date_to: date, today: date) -> tuple[date, date]:
    if date_to < date_from:
        raise MinStayError("la fecha final es anterior a la inicial")
    if date_to < today:
        raise MinStayError("esas fechas ya pasaron")
    start = max(date_from, today)
    if (date_to - start).days + 1 > MAX_RANGE_DAYS:
        raise MinStayError(f"el rango supera {MAX_RANGE_DAYS} días; usa el mínimo por defecto")
    return start, date_to


async def _save_local(
    session: AsyncSession, unit: UnitType, values: dict[date, int], *, create: bool
) -> None:
    """Copia local. Sin `create` solo actualiza días que ya existen (no inventa calendario)."""
    if not values:
        return
    days = list(values)
    rows = (
        await session.execute(
            select(CalendarDay).where(
                CalendarDay.unit_type_id == unit.id,
                CalendarDay.date >= min(days),
                CalendarDay.date <= max(days),
            )
        )
    ).scalars()
    by_day = {cd.date: cd for cd in rows}
    for d in days:
        cd = by_day.get(d)
        if cd is None:
            if not create:
                continue
            cd = CalendarDay(unit_type_id=unit.id, date=d, units_available=unit.units_count)
            session.add(cd)
        cd.min_stay = values[d]


def _describe(days: dict[date, int]) -> str:
    rs = ranges(days)
    if not rs:
        return "desconocido"
    txt = "; ".join(f"{r['from']}..{r['to']}={r['nights']}" for r in rs[:6])
    return txt[:200]


async def apply_range(
    session: AsyncSession,
    channel: ChannelManager,
    *,
    unit_type_id: int,
    date_from: date,
    date_to: date,
    nights,
    today: date,
    origin: str = "manual",
) -> dict:
    """Excepción por fechas: mínimo `nights` para cada llegada/noche del rango."""
    unit = await _unit(session, unit_type_id)
    n = _nights(nights)
    start, end = check_range(date_from, date_to, today)
    before = await channel.get_min_stay(unit.external_ref, start, end)
    res = await channel.set_min_stay_range(unit.external_ref, start, end, n)
    if not res.ok:
        raise MinStayError(res.detail or "el channel manager no aceptó el cambio")
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    await _save_local(session, unit, dict.fromkeys(days, n), create=True)
    session.add(MinStayChange(unit_type_id=unit.id, date_from=start, date_to=end, nights=n,
                              previous=_describe(before), origin=origin, verified=res.verified))
    await session.flush()
    return {"from": start.isoformat(), "to": end.isoformat(), "nights": n, "days": len(days),
            "verified": res.verified, "detail": res.detail}


async def apply_default(
    session: AsyncSession,
    channel: ChannelManager,
    *,
    unit_type_id: int,
    nights,
    today: date,
    origin: str = "manual",
) -> dict:
    """Mínimo por defecto: se aplica a los días futuros que tienen el mínimo anterior (las
    excepciones con otro valor se respetan)."""
    unit = await _unit(session, unit_type_id)
    n = _nights(nights)
    end = today + timedelta(days=HORIZON_DAYS)
    current = await channel.get_min_stay(unit.external_ref, today, end)
    old = guess_default(unit, current)
    targets = [
        today + timedelta(days=i)
        for i in range(HORIZON_DAYS + 1)
        if current.get(today + timedelta(days=i)) in (None, old)
        and current.get(today + timedelta(days=i)) != n
    ]
    verified = True
    for a, b in _contiguous(targets):
        res = await channel.set_min_stay_range(unit.external_ref, a, b, n)
        if not res.ok:
            raise MinStayError(res.detail or "el channel manager no aceptó el cambio")
        verified = verified and res.verified
    # La copia local queda igual al canal: lo nuevo y las excepciones que se respetaron.
    await _save_local(session, unit, {**current, **dict.fromkeys(targets, n)}, create=False)
    unit.min_stay_default = n
    kept = sum(1 for d, v in current.items() if v not in (old, n))
    session.add(MinStayChange(unit_type_id=unit.id, nights=n, previous=f"por defecto {old or '?'}",
                              origin=origin, verified=verified))
    await session.flush()
    return {"nights": n, "previous": old, "changed_days": len(targets), "kept_exceptions": kept,
            "verified": verified}
