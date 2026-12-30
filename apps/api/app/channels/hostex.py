"""Adaptador de Hostex (Open API v3) — SOLO LECTURA (feature 063, entrega 1, ADR 0009).

Escrito a partir de la documentación pública; lo que solo se puede saber con una cuenta real
está anotado en `specs/063-conexion-hostex/spec.md`. Por eso esta entrega no escribe nada:
`_request` rechaza cualquier operación que no esté en `_READS`, así que ni un error de
programación podría cambiar un precio o una fecha en Hostex.

Diferencias con Beds24 que resuelve este archivo:
- Los errores llegan con HTTP 200: manda `error_code`.
- No hay precio por propiedad, solo por anuncio de cada canal. Se lee UN anuncio de referencia,
  en la moneda de la propiedad.
- La disponibilidad es de la propiedad y es sí/no.
- Una propiedad de Hostex es un alojamiento físico: hace de propiedad y de habitación a la vez.

Las reservas de Hostex traen teléfono, correo, documentos y códigos de la puerta. De aquí solo
sale el nombre; los errores usan textos fijos y nunca incluyen la respuesta ni la clave.
"""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from app.channels.base import (
    CalendarEntry,
    ConnectionInfo,
    FixedPriceWriteResult,
    RemoteBooking,
    RemoteFixedPrice,
    RemoteOffer,
    RemoteProperty,
    RemoteRate,
    RemoteRoom,
    WriteResult,
)
from app.channels.errors import (
    AuthError,
    ChannelError,
    PlanRequired,
    RateLimited,
    RequestRejected,
)

log = logging.getLogger(__name__)

BASE_URL = "https://api.hostex.io/v3"
#: Las únicas operaciones permitidas. `listings/calendar` es una consulta que usa POST.
_READS = {
    ("GET", "properties"), ("GET", "room_types"), ("GET", "channel_accounts"),
    ("GET", "availabilities"), ("GET", "reservations"), ("POST", "listings/calendar"),
}
_PAGE = 100
_MAX_PAGES = 50
_CALENDAR_BATCH = 20
_MAX_WAIT = 10.0  # segundos que vale la pena esperar ante un límite de consultas
_AHEAD = timedelta(days=3 * 365 - 1)  # la API admite hasta 3 años hacia adelante…
_BACK = timedelta(days=364)  # …y 1 hacia atrás
_RETRY = {500, 502, 503, 504}
_REQUEST_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
#: Canal de Hostex → token neutro del dominio. `booking_site` es la web propia del anfitrión,
#: NO Booking.com. Los demás pasan tal cual (el dominio los trata como directos).
_CHANNELS = {"airbnb": "airbnb", "booking.com": "booking", "booking_site": "direct",
             "hostex_direct": "direct"}
#: Orden para elegir el anuncio de referencia entre los que están en la moneda de la propiedad.
_PREFERRED = ("booking", "airbnb")
#: Solo una reserva aceptada (o la que se canceló) es una reserva. Las solicitudes por aceptar o
#: por pagar entran cuando se confirman; las rechazadas o vencidas nunca lo fueron.
_STATUS = {"accepted": "confirmed", "cancelled": "cancelled"}
READ_ONLY = "StayLever todavía no escribe en Hostex (conexión de solo lectura)"


@dataclass(frozen=True)
class HostexListing:
    channel: str
    channel_type: str
    listing_id: str
    currency: str | None = None

    @property
    def key(self) -> tuple[str, str]:
        return self.channel_type, self.listing_id


def channel_token(channel_type: object) -> str:
    raw = str(channel_type or "").strip().lower()
    return _CHANNELS.get(raw, raw or "direct")


def _dec(value: object) -> Decimal | None:
    try:
        d = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return d if d.is_finite() else None


def price_of(day: dict) -> Decimal:
    """Precio de una noche del calendario; 0 = sin precio."""
    return _dec(day.get("price")) or Decimal(0)


def _float(value: object) -> float | None:
    try:
        return float(value) if value not in (None, "") else None  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _day(value: object) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _days(a: date, b: date) -> list[date]:
    return [a + timedelta(days=i) for i in range((b - a).days + 1)]


def property_currency(listings: list[HostexListing]) -> str:
    """Moneda de la propiedad = la de su anuncio de referencia. Vacía si Hostex no la informa."""
    known = [x for x in listings if x.currency]
    for token in _PREFERRED:
        for x in known:
            if x.channel == token:
                return x.currency or ""
    return (known[0].currency or "") if known else ""


def reference_listing(listings: list[HostexListing]) -> HostexListing | None:
    """El anuncio del que se leen los precios: siempre en la moneda de la propiedad."""
    currency = property_currency(listings)
    same = [x for x in listings if (x.currency or "") == currency]
    for token in _PREFERRED:
        for x in same:
            if x.channel == token:
                return x
    return same[0] if same else None


def _money(stay: dict) -> dict:
    """Valor y comisión de ESTA estancia. No se usan `total_*`: en un pedido con varias
    estancias se repiten en cada una y se contarían dos veces."""
    rates = stay.get("rates") or {}
    rate, fee = rates.get("rate") or {}, rates.get("commission") or {}
    amount = _dec(rate.get("amount"))
    if amount is None or amount <= 0:
        return {}
    currency = rate.get("currency") or None
    commission = _dec(fee.get("amount"))
    if commission is not None and (fee.get("currency") or currency) != currency:
        commission = None  # otra moneda: no se mezcla
    return {"amount": amount, "currency": currency,
            "commission": max(commission, Decimal(0)) if commission is not None else None}


class HostexAdapter:
    """Implementa `ChannelManager`. No ofrece mensajes: `messages_service.supports` da False."""

    provider = "hostex"

    def __init__(
        self,
        *,
        token: str | None,
        base_url: str = BASE_URL,
        client: httpx.AsyncClient | None = None,
        max_retries: int = 3,
        retry_base_delay: float = 0.5,
    ) -> None:
        self._token = (token or "").strip()
        self._base_url = base_url.rstrip("/")
        self._owns_client = client is None
        self._client = client or httpx.AsyncClient(timeout=30.0)
        self.max_retries = max_retries
        self.retry_base_delay = retry_base_delay
        self._listings: dict[str, list[HostexListing]] = {}

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    # --- transporte ---

    @staticmethod
    def _error(code: int, request_id: object) -> ChannelError:
        ref = str(request_id or "")
        tail = f" (código {code}{', ref. ' + ref if _REQUEST_ID.match(ref) else ''})"
        if code == 401:
            return AuthError("Hostex rechazó la clave" + tail)
        if code == 420:
            return PlanRequired("El plan de Hostex está vencido o no incluye la API" + tail)
        if code == 429:
            return RateLimited("Hostex está limitando las consultas" + tail)
        if code in _RETRY:
            return ChannelError("Hostex no pudo responder la consulta" + tail)
        return RequestRejected("Hostex rechazó la consulta" + tail)

    async def _pause(self, seconds: float) -> None:
        if self.retry_base_delay:
            await asyncio.sleep(seconds)

    async def _request(self, method: str, path: str, *, params: dict[str, Any] | None = None,
                       body: Any | None = None) -> dict:
        if (method, path) not in _READS:
            raise ChannelError(READ_ONLY)
        if not self._token:
            raise AuthError("Falta la clave de Hostex")
        last: ChannelError = ChannelError("Hostex no respondió")
        for attempt in range(self.max_retries):
            wait = self.retry_base_delay * (2**attempt)
            try:
                resp = await self._client.request(
                    method, f"{self._base_url}/{path}", params=params, json=body,
                    headers={"Hostex-Access-Token": self._token},
                )
            except httpx.HTTPError as exc:
                last = ChannelError(f"Hostex no respondió ({type(exc).__name__})")
                await self._pause(wait)
                continue
            try:
                data = resp.json()
            except ValueError:
                data = {}
            data = data if isinstance(data, dict) else {}
            code = data.get("error_code")
            if not isinstance(code, int):  # sin sobre (p. ej. un proxy): manda el estado HTTP
                code = resp.status_code if resp.status_code != 200 else 502
            if code == 200:
                payload = data.get("data")
                return payload if isinstance(payload, dict) else {}
            last = self._error(code, data.get("request_id"))
            # Para poder diagnosticar: operación, código y referencia. Nunca la respuesta.
            log.warning("hostex: %s %s: %s", method, path, last)
            if code == 429 and resp.headers.get("X-RateLimit-Scope") != "endpoint_error":
                after = _float(resp.headers.get("Retry-After"))
                wait = max(wait, after or 0.0)
                if wait > _MAX_WAIT:
                    raise last
            elif code not in _RETRY:
                raise last  # reintentar una petición inválida gasta el cupo de errores
            if attempt < self.max_retries - 1:
                await self._pause(wait)
        raise last

    async def _all(self, path: str, key: str, params: dict[str, Any] | None = None) -> list[dict]:
        out: list[dict] = []
        for page in range(_MAX_PAGES):
            data = await self._request(
                "GET", path, params={**(params or {}), "offset": page * _PAGE, "limit": _PAGE}
            )
            items = data.get(key) or []
            out.extend(i for i in items if isinstance(i, dict))
            total = data.get("total")
            # `reservations` no documenta `total`: sin él, una página incompleta es la última.
            done = (page + 1) * _PAGE >= total if isinstance(total, int) else len(items) < _PAGE
            if done or not items:
                return out
        raise ChannelError("Hostex devolvió más datos de los que StayLever puede leer")

    # --- propiedades y canales ---

    @staticmethod
    def _parse_listings(item: dict) -> list[HostexListing]:
        out: dict[tuple[str, str], HostexListing] = {}
        for c in item.get("channels") or []:
            if c.get("channel_type") and c.get("listing_id"):
                x = HostexListing(channel_token(c["channel_type"]), str(c["channel_type"]),
                                  str(c["listing_id"]), c.get("currency") or None)
                out.setdefault(x.key, x)
        return list(out.values())

    async def get_properties(self) -> list[RemoteProperty]:
        out = []
        for p in await self._all("properties", "properties"):
            if p.get("id") is None:
                continue
            pid, name = str(p["id"]), str(p.get("title") or "")
            listings = self._listings[pid] = self._parse_listings(p)
            out.append(RemoteProperty(
                external_id=pid, name=name, currency=property_currency(listings),
                rooms=[RemoteRoom(pid, name, 1)], address=p.get("address") or None,
                latitude=_float(p.get("latitude")), longitude=_float(p.get("longitude")),
            ))
        return out

    async def test_connection(self) -> ConnectionInfo:
        return ConnectionInfo(ok=True, properties=await self.get_properties())

    async def listings(self, property_external_id: str) -> list[HostexListing]:
        if property_external_id not in self._listings:
            await self.get_properties()
        return self._listings.get(property_external_id, [])

    async def price_currencies(self, room_external_id: str) -> set[str]:
        """Monedas de los anuncios de la propiedad. Sin anuncios o sin moneda = desconocida."""
        return {x.currency or "" for x in await self.listings(room_external_id)} or {""}

    async def get_channel_accounts(self) -> list[tuple[str, str]]:
        """(canal, estado) de cada cuenta conectada. Sin el usuario: suele ser un correo."""
        rows = await self._all("channel_accounts", "channel_accounts")
        return [(channel_token(r.get("channel_type")), str(r.get("auth_status") or "unknown"))
                for r in rows]

    async def get_room_type_properties(self) -> set[str]:
        """Propiedades que se venden agrupadas en un tipo de habitación (aún sin soporte)."""
        return {str(p["id"]) for rt in await self._all("room_types", "room_types")
                for p in rt.get("properties") or [] if p.get("id") is not None}

    # --- calendario ---

    @staticmethod
    def _clamp(a: date, b: date) -> tuple[date, date]:
        today = date.today()
        return max(a, today - _BACK), min(b, today + _AHEAD)

    async def get_listing_calendars(
        self, listings: list[HostexListing], date_from: date, date_to: date
    ) -> dict[tuple[str, str], dict[date, dict]]:
        """Calendario por anuncio. Se piden juntos: la consulta comparte cupo con las escrituras."""
        a, b = self._clamp(date_from, date_to)
        out: dict[tuple[str, str], dict[date, dict]] = {}
        if a > b:
            return out
        for i in range(0, len(listings), _CALENDAR_BATCH):
            data = await self._request("POST", "listings/calendar", body={
                "start_date": a.isoformat(), "end_date": b.isoformat(),
                "listings": [{"channel_type": x.channel_type, "listing_id": x.listing_id}
                             for x in listings[i:i + _CALENDAR_BATCH]],
            })
            for item in data.get("listings") or []:
                key = (str(item.get("channel_type")), str(item.get("listing_id")))
                out[key] = {d: day for day in item.get("calendar") or []
                            if (d := _day(day.get("date"))) is not None and a <= d <= b}
        return out

    async def get_availability(
        self, property_ids: list[str], date_from: date, date_to: date
    ) -> dict[str, dict[date, bool]]:
        a, b = self._clamp(date_from, date_to)
        out: dict[str, dict[date, bool]] = {}
        if a > b:
            return out
        for i in range(0, len(property_ids), _PAGE):
            data = await self._request("GET", "availabilities", params={
                "property_ids": ",".join(property_ids[i:i + _PAGE]),
                "start_date": a.isoformat(), "end_date": b.isoformat(),
            })
            for p in data.get("properties") or []:
                out[str(p.get("id"))] = {
                    d: bool(x.get("available")) for x in p.get("availabilities") or []
                    if (d := _day(x.get("date"))) is not None and a <= d <= b
                }
        return out

    @staticmethod
    def min_stay_of(day: dict) -> int | None:
        """La más exigente de las dos reglas que Hostex informa para la noche."""
        r = day.get("restrictions") or {}
        values = [int(v) for k in ("min_stay_on_arrival", "min_stay_through")
                  if isinstance(v := r.get(k), (int, float)) and v > 0]
        return max(values) if values else None

    async def get_rates(
        self, room_external_id: str, date_from: date, date_to: date
    ) -> list[RemoteRate]:
        ref = reference_listing(await self.listings(room_external_id))
        free = (await self.get_availability([room_external_id], date_from, date_to)).get(
            room_external_id, {})
        cal: dict[date, dict] = {}
        if ref is not None:
            cal = (await self.get_listing_calendars([ref], date_from, date_to)).get(ref.key, {})
        out = []
        for day in _days(date_from, date_to):
            info = cal.get(day)
            if info is None and day not in free:
                continue  # Hostex no habló de esa noche: no se inventa nada
            info = info or {}
            is_free = free.get(day, (_dec(info.get("inventory")) or 0) > 0)
            out.append(RemoteRate(
                room_external_id=room_external_id, date=day,
                price=price_of(info), available=int(is_free),
                min_stay=self.min_stay_of(info),
            ))
        return out

    async def get_min_stay(
        self, room_external_id: str, date_from: date, date_to: date
    ) -> dict[date, int]:
        return {r.date: r.min_stay or 0
                for r in await self.get_rates(room_external_id, date_from, date_to)}

    # --- reservas ---

    async def get_bookings(
        self, property_external_id: str | None, since: date | None = None
    ) -> list[RemoteBooking]:
        """Estancias de una propiedad (o de todas, con None)."""
        today = date.today()
        params: dict[str, Any] = {
            # Explícito: sin fechas Hostex solo devuelve las salidas de los próximos 180 días.
            "start_check_out_date": (since or today - timedelta(days=400)).isoformat(),
            "end_check_out_date": (today + _AHEAD).isoformat(),
        }
        if property_external_id is not None:
            params["property_id"] = property_external_id
        out: dict[str, RemoteBooking] = {}
        for r in await self._all("reservations", "reservations", params):
            status = _STATUS.get(str(r.get("status")))
            a, b = _day(r.get("check_in_date")), _day(r.get("check_out_date"))
            # `stay_code`, no `reservation_code`: un pedido puede traer varias estancias.
            code, prop = r.get("stay_code"), r.get("property_id")
            if status is None or a is None or b is None or not code or not prop:
                continue  # property_id 0 = Hostex aún no la asignó a una propiedad
            out[str(code)] = RemoteBooking(
                external_id=str(code), room_external_id=str(prop), check_in=a, check_out=b,
                status=status, channel=channel_token(r.get("channel_type")),
                guest_name=str(r.get("guest_name") or "").strip() or None, **_money(r),
            )
        return list(out.values())

    # --- escrituras: no en esta entrega ---

    async def set_rate(self, room_external_id: str, day: date, price: Decimal) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)

    async def set_rate_range(self, room_external_id: str, date_from: date, date_to: date,
                             price: Decimal) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)

    async def set_availability_range(self, room_external_id: str, date_from: date, date_to: date,
                                     num_avail: int) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)

    async def set_calendar_entries(self, room_external_id: str,
                                   entries: list[CalendarEntry]) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)

    async def set_min_stay_range(self, room_external_id: str, date_from: date, date_to: date,
                                 nights: int) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)

    async def set_fixed_price(self, fp: RemoteFixedPrice) -> FixedPriceWriteResult:
        return FixedPriceWriteResult(False, False, fp.external_id, READ_ONLY)

    async def get_fixed_prices(self, room_external_id: str) -> list[RemoteFixedPrice]:
        return []

    async def disable_fixed_price(self, external_id: int,
                                  room_external_id: str) -> FixedPriceWriteResult:
        return FixedPriceWriteResult(False, False, external_id, READ_ONLY)

    async def get_offers(self, property_external_id: str, room_external_id: str, arrival: date,
                         departure: date, num_adults: int = 2) -> list[RemoteOffer]:
        return []

    def supports_price_adjustment(self, channel: str) -> bool:
        return False

    async def get_channel_price_adjustment(self, property_external_id: str,
                                           channel: str) -> Decimal | None:
        return None

    async def set_channel_price_adjustment(self, property_external_id: str, channel: str,
                                           factor: Decimal | None) -> WriteResult:
        return WriteResult(False, False, READ_ONLY)
