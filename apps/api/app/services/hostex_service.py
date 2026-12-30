"""Comprobar Hostex antes de cambiar de Channel Manager (feature 063, entrega 1).

Lee la cuenta de Hostex y resume lo que StayLever recibiría de ella. No guarda reservas ni
precios, no cambia el Channel Manager de la cuenta y no escribe nada en Hostex. El resumen no
lleva nombres ni ningún otro dato de huéspedes.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.errors import AuthError, ChannelError, PlanRequired, RateLimited
from app.channels.factory import HOSTEX_TOKEN
from app.channels.hostex import HostexAdapter, price_of, reference_listing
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
    ids = [p.external_id for p in props]
    free = await part("availability", cm.get_availability(ids, today, last), {}) if ids else {}
    booked = await part("bookings", cm.get_bookings(None, today - _HISTORY), None) if ids else []
    stays = defaultdict(list)
    for b in booked or []:
        stays[b.room_external_id].append(b)

    out = []
    for p in props:
        own = listings[p.external_id]
        ref = reference_listing(own)
        rows = []
        for x in own:
            days = (calendars or {}).get(x.key, {})
            prices = [v for d in days.values() if (v := price_of(d)) > 0]
            rows.append({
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
