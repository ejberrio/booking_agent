"""Comprobar Hostex antes de cambiar de Channel Manager (feature 063, entrega 1).

Lee la cuenta de Hostex y resume lo que StayLever recibiría de ella. No guarda reservas ni
precios, no cambia el Channel Manager de la cuenta y no escribe nada en Hostex. El resumen no
lleva nombres ni ningún otro dato de huéspedes.

`demo_write` (features 065 y 066) prueba el envío de precios, estadía mínima y fechas contra el Hostex
de mentira. Es lo único que construye el adaptador con permiso de escribir, y solo en el ambiente de
pruebas.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.errors import (
    AuthError,
    ChannelError,
    PlanRequired,
    RateLimited,
    RequestRejected,
)
from app.channels.factory import HOSTEX_TOKEN
from app.channels.hostex import (
    CONFIRMED,
    DATES,
    MIN_STAY,
    PRICES,
    SKIPPED,
    HostexAdapter,
    ListingWrite,
    price_of,
    reference_listing,
)
from app.core.config import settings
from app.db.tenancy import current_account_id
from app.services.secret_service import get_secret

log = logging.getLogger(__name__)

SECRET = HOSTEX_TOKEN
NIGHTS = 30
_HISTORY = timedelta(days=400)  # el mismo año largo que importa la sincronización


def adapter(session: AsyncSession, token: str | None = None) -> HostexAdapter:
    """Con la clave dada o la guardada. En el ambiente de pruebas, respuestas de ejemplo."""
    if settings.sandbox:
        from app.channels.hostex_demo import DEMO_TOKEN, demo_client

        return HostexAdapter(token=token or DEMO_TOKEN, client=demo_client(), retry_base_delay=0)
    return HostexAdapter(token=token or get_secret(SECRET, current_account_id(session)))


async def check(cm: HostexAdapter, today: date | None = None) -> dict:
    today = today or date.today()
    last = today + timedelta(days=NIGHTS - 1)
    unread: list[dict] = []

    async def part(name: str, call, default):
        """Una consulta que falla no tumba el resto: se informa cuál y por qué. Las causas que
        afectan a todas (clave, plan, límite de consultas) sí detienen la comprobación."""
        try:
            return await call
        except (AuthError, PlanRequired, RateLimited):
            raise
        except ChannelError as exc:
            unread.append({"part": name, "detail": str(exc)})
        except (AttributeError, KeyError, TypeError, ValueError) as exc:
            # Forma distinta a la documentada. Solo el tipo: la respuesta trae datos de huéspedes.
            log.warning("hostex: %s con forma inesperada (%s)", name, type(exc).__name__)
            unread.append({"part": name, "detail": "respuesta con una forma inesperada"})
        return default

    props = await cm.get_properties()
    accounts = await part("channels", cm.get_channel_accounts(), None)
    grouped = await part("room_types", cm.get_room_type_properties(), set())
    listings = {p.external_id: await cm.listings(p.external_id) for p in props}
    calendars = await part("prices", cm.get_listing_calendars(
        list({x.key: x for xs in listings.values() for x in xs}.values()), today, last), None)

    async def all_ratios() -> dict:
        return {k: await cm.pricing_ratios(k) for k, own in listings.items() if own}

    ratios = await part("ratios", all_ratios(), {})
    ids = [p.external_id for p in props]
    free = await part("availability", cm.get_availability(ids, today, last), {}) if ids else {}
    booked = await part("bookings", cm.get_bookings(None, today - _HISTORY), None) if ids else []
    stays = defaultdict(list)
    for b in booked or []:
        stays[b.room_external_id].append(b)

    out = []
    for p in props:
        own = listings[p.external_id]
        shares = ratios.get(p.external_id)
        ref = reference_listing(own, shares)
        rows = []
        for x in own:
            days = (calendars or {}).get(x.key, {})
            prices = [v for d in days.values() if (v := price_of(d)) > 0]
            share = shares.get(x.key) if shares is not None else None
            rows.append({
                "ratio": share.label if share else None,
                "readonly": bool(share and share.readonly),
                "channel": x.channel, "currency": x.currency, "reference": x == ref,
                "nights": len(days), "priced": len(prices),
                "min_price": str(min(prices)) if prices else None,
                "max_price": str(max(prices)) if prices else None,
            })
        mine = stays[p.external_id]
        ok = [b for b in mine if b.status == "confirmed"]
        coming = sorted(b.check_in for b in ok if b.check_out >= today)
        currencies = {x.currency for x in own if x.currency}
        flags = [name for name, on in (
            ("no_listings", not own),
            ("room_type", p.external_id in grouped),
            ("mixed_currency", len(currencies) > 1),
            ("no_currency", any(not x.currency for x in own)),
            # Distinto de «solo lectura»: puede ser un anuncio que StayLever no supo emparejar.
            ("no_ratio", shares is not None and any(x.key not in shares for x in own)),
            ("no_prices", calendars is not None and any(r["priced"] < r["nights"] or not r["nights"] for r in rows)),
        ) if on]
        nights = free.get(p.external_id, {})
        out.append({
            "id": p.external_id, "name": p.name, "currency": p.currency or None,
            "listings": rows, "flags": flags,
            "nights": len(nights), "free_nights": sum(nights.values()),
            "bookings": None if booked is None else {
                "upcoming": len(coming), "past": len(ok) - len(coming),
                "cancelled": len(mine) - len(ok),
                "with_amount": sum(1 for b in ok if b.amount),
                "next_check_in": coming[0].isoformat() if coming else None,
            },
        })
    return {
        "sample": settings.sandbox, "checked_at": datetime.now(UTC).isoformat(),
        "window_nights": NIGHTS,
        "unread": unread,
        "channels": None if accounts is None else [
            {"channel": c, "status": s} for c, s in accounts],
        "properties": out,
    }


async def demo_write(action: str, date_from: date, date_to: date, scenario: str = "ok", *,
                     price: Decimal | None = None, nights: int | None = None) -> dict:
    """Envía un cambio al Hostex de mentira y cuenta qué quedó. `action`: `price`, `min_stay`,
    `block` (cerrar noches) u `open` (abrir noches que estaban cerradas)."""
    if not settings.sandbox:
        raise RuntimeError("solo en el ambiente de pruebas")
    from app.channels.hostex_demo import DEMO_TOKEN, demo_client

    days = [date_from + timedelta(days=i) for i in range((date_to - date_from).days + 1)]
    client = demo_client(scenario, closed=days if action == "open" else (),
                         booked=date_from if scenario == "booked" else None)
    cm = HostexAdapter(token=DEMO_TOKEN, client=client, retry_base_delay=0,
                       writes=(PRICES, MIN_STAY, DATES))
    try:
        (prop,) = await cm.get_properties()
        try:
            if action == "price":
                out = await _demo_price(cm, prop.external_id, days, price or Decimal(0))
            elif action == "min_stay":
                out = await _demo_min_stay(cm, prop.external_id, days, nights or 0)
            else:
                out = await _demo_dates(cm, prop.external_id, days, action == "open")
        except RequestRejected as exc:
            out = {"sent": False, "detail": str(exc)}
        return {"action": action, "nights": len(days), "confirmed": False, "detail": None,
                "listings": [], "days": [], "read_back": None, "matches": None, **out}
    finally:
        await client.aclose()


async def _demo_price(cm: HostexAdapter, prop: str, days: list[date], price: Decimal) -> dict:
    before = await _shown(cm, prop, days, price_of)
    writes = await cm.write_prices(prop, dict.fromkeys(days, price))
    after = await _shown(cm, prop, days, price_of)
    read = await cm.get_rates(prop, days[0], days[-1])
    return {
        "sent": True, "confirmed": all(w.status in (CONFIRMED, SKIPPED) for w in writes),
        # La sincronización compara noche a noche: si no es igual, abre una diferencia.
        "read_back": str(read[0].price), "matches": all(r.price == price for r in read),
        "listings": _demo_rows(writes, days[0], before, after),
    }


async def _demo_min_stay(cm: HostexAdapter, prop: str, days: list[date], nights: int) -> dict:
    before = await _shown(cm, prop, days, cm.min_stay_of)
    writes = await cm.write_min_stay(prop, dict.fromkeys(days, nights))
    result = cm.min_stay_result(writes)
    return {"sent": True, "confirmed": result.verified, "detail": result.detail,
            "listings": _demo_rows(writes, days[0], before,
                                   await _shown(cm, prop, days, cm.min_stay_of))}


async def _demo_dates(cm: HostexAdapter, prop: str, days: list[date], is_open: bool) -> dict:
    before = (await cm.get_availability([prop], days[0], days[-1]))[prop]
    write = await cm.write_dates(prop, dict.fromkeys(days, is_open))
    after = (await cm.get_availability([prop], days[0], days[-1]))[prop]
    result = cm.dates_result(write)
    return {"sent": True, "confirmed": result.verified, "detail": result.detail,
            "days": [{"date": d.isoformat(), "before": before[d], "after": after[d],
                      "status": write.status[d]} for d in days]}


async def _shown(cm: HostexAdapter, prop: str, days: list[date], read) -> dict:
    """Lo que muestra cada anuncio en la primera noche."""
    cals = await cm.get_listing_calendars(await cm.listings(prop), days[0], days[-1])
    return {k: read(v[days[0]]) for k, v in cals.items()}


def _demo_rows(writes: list[ListingWrite], first: date, before: dict, after: dict) -> list[dict]:
    return [{
        "channel": w.listing.channel, "currency": w.listing.currency, "status": w.status,
        "ratio": w.ratio.label,
        "before": str(before[w.listing.key]), "after": str(after[w.listing.key]),
        "sent": str(w.values[first]) if w.values else None, "detail": w.detail,
    } for w in writes]


async def demo_switch(session: AsyncSession) -> dict:
    """Feature 067: cambia un apartamento inventado de Beds24 a Hostex y cuenta qué pasó con sus
    reservas. Corre la sincronización de verdad dentro de una transacción que SIEMPRE se deshace:
    no queda nada guardado. No lee las reservas de la cuenta ni envía avisos."""
    if not settings.sandbox:
        raise RuntimeError("solo en el ambiente de pruebas")
    from app.channels.factory import PROVIDER_KEY
    from app.channels.hostex_demo import DEMO_TOKEN, SWITCH, demo_client, switch_stays
    from app.models.booking import Booking
    from app.models.enums import BookingStatus, ChannelKind, Provider, SyncIssueKind
    from app.models.property import Property, UnitType
    from app.models.sync import SyncIssue
    from app.services import booking_match, connection_service, sync_service

    today = date.today()
    client = demo_client(stays=switch_stays(today))
    cm = HostexAdapter(token=DEMO_TOKEN, client=client, retry_base_delay=0)
    previous = session.info.get(PROVIDER_KEY)
    try:
        # El apartamento ya apunta a Hostex; sus reservas son las que trajo Beds24.
        prop = Property(name="Apartamento de ejemplo", provider=Provider.hostex.value,
                        external_ref="1001")
        session.add(prop)
        await session.flush()
        unit = UnitType(property_id=prop.id, name="Apartamento de ejemplo", external_ref="1001")
        session.add(unit)
        await session.flush()
        old: dict[str, Booking] = {}
        for i, (case, channel, x, _) in enumerate(SWITCH):
            if x:
                start = today + timedelta(days=x.start)
                old[case] = Booking(
                    unit_type_id=unit.id, channel_kind=ChannelKind(channel), check_in=start,
                    check_out=start + timedelta(days=x.nights), status=BookingStatus(x.status),
                    external_ref=f"demo-{i}", provider=Provider.beds24.value, channel_ref=x.number,
                    amount=Decimal(x.amount), currency="COP")
        session.add_all(old.values())
        await session.flush()
        before = {case: _stay(b) for case, b in old.items()}
        (await connection_service.get(session)).selected_rooms = None
        session.info[PROVIDER_KEY] = Provider.hostex.value
        events: list = []
        await sync_service.import_remote(session, cm, today, today + timedelta(days=1), events)
        rows = {b.id: b for b in (await session.execute(
            select(Booking).where(Booking.unit_type_id == unit.id)
            .execution_options(populate_existing=True))).scalars()}
        notices = (await session.execute(
            select(SyncIssue).where(SyncIssue.kind == SyncIssueKind.booking_unmatched,
                                    SyncIssue.entity_ref.in_(
                                        [f"booking:{i} provider:hostex" for i in rows]))
        )).scalars().all()
        alerts = {e.ref: e.kind for e in events}
        cases = []
        for case, channel, x, y in SWITCH:
            row = rows[old[case].id] if x else next(
                b for b in rows.values() if b.external_ref == f"0-{case}")
            adopted = row.adopted_on is not None
            same = x and y and booking_match.number(x.number) == booking_match.number(y.number)
            cases.append({
                "case": case, "channel": channel, "before": before.get(case), "after": _stay(row),
                "result": ("number" if same else "dates") if adopted else "kept" if x else "new",
                "alert": alerts.get(row.external_ref),
            })

        def past(items) -> str:
            return str(sum((b.amount or Decimal(0) for b in items if b.check_out <= today
                            and b.status == BookingStatus.confirmed), Decimal(0)))

        return {
            "cases": cases, "bookings_before": len(old), "bookings_after": len(rows),
            "past_income_before": str(sum(Decimal(v["amount"]) for v in before.values()
                                          if v["check_out"] <= today.isoformat())),
            "past_income_after": past(rows.values()),
            "notices": [n.detail for n in notices],
        }
    finally:
        await session.rollback()
        session.info[PROVIDER_KEY] = previous
        await client.aclose()


def _stay(b) -> dict:
    return {"check_in": b.check_in.isoformat(), "check_out": b.check_out.isoformat(),
            "status": b.status.value, "amount": str(b.amount or 0)}
