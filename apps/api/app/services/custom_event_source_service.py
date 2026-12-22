"""Páginas de eventos que agrega cada anfitrión (feature 055).

Nada queda fijo en el código: cada cuenta pone las carteleras que le sirven (un recinto, la
agenda de su ciudad). Lectura barata y respetuosa:

1. Una vez por semana por página (o al agregarla / "Leer ahora", con espera mínima).
2. Respeta robots.txt, User-Agent identificable, solo https, tamaño máximo.
3. Datos estructurados `schema.org/Event` primero (gratis). Si no hay, el texto visible de la
   página con la IA (una llamada pequeña) y SOLO si el texto cambió desde la última lectura.

Seguridad: la dirección la escribe el usuario, así que nunca se abren direcciones internas
(IP privadas, localhost, metadatos de la nube), ni en la primera petición ni en redirecciones.

Los eventos encontrados van a la tabla compartida de eventos de la ciudad, igual que los de
las búsquedas: un evento es un dato público. La relevancia "alta" solo la da un recinto
conocido (aforo), nunca la página.
"""

from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import logging
import re
import socket
from dataclasses import dataclass
from datetime import date, timedelta
from html import unescape
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import municipalities
from app.models.enums import Relevance
from app.models.event_source import EventSource
from app.models.mixins import _now
from app.services import event_service
from app.services import event_sources_service as structured

logger = logging.getLogger(__name__)

MAX_SOURCES = 10
MAX_BYTES = 2_000_000
MAX_TEXT = 20_000
MAX_EVENTS = 60
MAX_REDIRECTS = 3
REFRESH_DAYS = 7
MANUAL_COOLDOWN = timedelta(minutes=10)
TIMEOUT_S = 20


class SourceError(ValueError):
    """Dirección no válida o no permitida (mensaje apto para el usuario)."""


# --------- dirección ---------


def normalize_url(raw: object) -> str:
    url = str(raw or "").strip()
    if not url:
        raise SourceError("Escribe la dirección de la página.")
    if "://" not in url:
        url = "https://" + url
    p = urlparse(url)
    if p.scheme == "http":
        p = p._replace(scheme="https")
    if p.scheme != "https":
        raise SourceError("La dirección debe empezar por https://")
    host = (p.hostname or "").lower()
    if not host or "." not in host or p.username or p.password:
        raise SourceError("Esa dirección no es válida.")
    if p.port not in (None, 443):
        raise SourceError("Esa dirección no es válida.")
    try:
        ipaddress.ip_address(host)
        raise SourceError("Usa el nombre de la página, no una dirección IP.")
    except ValueError as exc:
        if isinstance(exc, SourceError):
            raise
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        raise SourceError("Esa dirección no es pública.")
    clean = p._replace(netloc=host, fragment="").geturl()
    if len(clean) > 500:
        raise SourceError("La dirección es demasiado larga.")
    return clean


async def _system_resolver(host: str) -> list[str]:
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    return [i[4][0] for i in infos]


async def check_public_host(host: str, resolver=_system_resolver) -> None:
    """Todas las IP del nombre deben ser públicas (sin red interna ni metadatos)."""
    try:
        ips = await resolver(host)
    except OSError:
        raise SourceError("No se encontró esa página.") from None
    if not ips:
        raise SourceError("No se encontró esa página.")
    for ip in ips:
        addr = ipaddress.ip_address(ip.split("%")[0])
        if not addr.is_global or addr.is_multicast:
            raise SourceError("Esa dirección no es pública.")


# --------- lectura ---------


@dataclass
class Page:
    status: str  # ok | blocked | error
    html: str = ""


class SafeFetcher:
    """GET de páginas escritas por el usuario: https, IP públicas en cada salto, robots.txt,
    tamaño máximo y User-Agent identificable."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None, resolver=None):
        self._client = httpx.AsyncClient(
            timeout=TIMEOUT_S, transport=transport, follow_redirects=False,
            headers={"User-Agent": structured.USER_AGENT, "Accept-Language": "es-CO,es;q=0.9"},
        )
        self._resolver = resolver or _system_resolver
        self._robots: dict[str, RobotFileParser | None] = {}

    async def aclose(self) -> None:
        await self._client.aclose()

    async def _get(self, url: str) -> tuple[int, str, str]:
        """Sigue redirecciones a mano, validando cada salto. Devuelve (código, url, texto)."""
        for _ in range(MAX_REDIRECTS + 1):
            url = normalize_url(url)
            await check_public_host(urlparse(url).hostname or "", self._resolver)
            async with self._client.stream("GET", url) as r:
                if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                    url = urljoin(url, r.headers["location"])
                    continue
                chunks, size = [], 0
                async for chunk in r.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        break
                    chunks.append(chunk)
                text = b"".join(chunks).decode(r.encoding or "utf-8", errors="replace")
                return r.status_code, url, text
        return 310, url, ""

    async def _can_fetch(self, url: str) -> bool:
        p = urlparse(url)
        origin = f"https://{p.hostname}"
        if origin not in self._robots:
            rp: RobotFileParser | None = RobotFileParser()
            try:
                code, _, body = await self._get(origin + "/robots.txt")
                rp.parse(body.splitlines() if code == 200 else [])
                # La regla más específica manda (como Google): "Allow: /" no anula
                # "Disallow: /api/" aunque vaya antes.
                for entry in [*rp.entries, rp.default_entry]:
                    if entry is not None:
                        entry.rulelines.sort(key=lambda r: len(r.path), reverse=True)
            except (httpx.HTTPError, SourceError):
                rp = None
            self._robots[origin] = rp
        rp = self._robots[origin]
        return rp is not None and rp.can_fetch(structured.USER_AGENT, url)

    async def fetch(self, url: str) -> Page:
        try:
            await check_public_host(urlparse(normalize_url(url)).hostname or "", self._resolver)
            if not await self._can_fetch(url):
                return Page("blocked")
            code, _, html = await self._get(url)
        except SourceError:
            return Page("error")
        except httpx.HTTPError:
            return Page("error")
        if code in (401, 403, 429) or "captcha" in html[:5000].lower():
            return Page("blocked")
        if code != 200:
            return Page("error")
        return Page("ok", html)


_DROP = re.compile(r"(?is)<(script|style|noscript|svg|template)\b.*?</\1\s*>")
_TAG = re.compile(r"(?s)<[^>]+>")
_SPACE = re.compile(r"\s+")


def page_text(html: str) -> str:
    """Texto visible (sin scripts ni etiquetas), recortado para que la IA cueste poco."""
    t = _DROP.sub(" ", html or "")
    t = _TAG.sub(" ", t)
    return _SPACE.sub(" ", unescape(t)).strip()[:MAX_TEXT]


# --------- CRUD ---------


def _label(raw: object) -> str | None:
    t = _SPACE.sub(" ", str(raw or "")).strip()
    return t[:120] or None


async def list_sources(session: AsyncSession) -> list[EventSource]:
    return list((await session.execute(select(EventSource).order_by(EventSource.id))).scalars())


async def get(session: AsyncSession, source_id: object) -> EventSource:
    try:
        sid = int(source_id)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        raise LookupError("Esa página no existe.") from None
    src = (await session.execute(select(EventSource).where(EventSource.id == sid))).scalar_one_or_none()
    if src is None:
        raise LookupError("Esa página no existe.")
    return src


async def create(session: AsyncSession, url: object, label: object = None) -> EventSource:
    clean = normalize_url(url)
    dup = (await session.execute(
        select(EventSource).where(func.lower(EventSource.url) == clean.lower())
    )).scalar_one_or_none()
    if dup is not None:
        return dup
    count = (await session.execute(select(func.count()).select_from(EventSource))).scalar_one()
    if count >= MAX_SOURCES:
        raise SourceError(f"Puedes tener hasta {MAX_SOURCES} páginas: borra alguna primero.")
    src = EventSource(url=clean, label=_label(label), last_status="pending", last_count=0)
    session.add(src)
    await session.flush()
    return src


async def delete(session: AsyncSession, source_id: object) -> None:
    await session.delete(await get(session, source_id))
    await session.flush()


def can_read_now(src: EventSource) -> bool:
    last = src.last_read_at
    return last is None or event_service._aware(last) <= _now() - MANUAL_COOLDOWN


def is_due(src: EventSource) -> bool:
    last = src.last_read_at
    if last is None:
        return True
    # Si la última lectura falló (IA caída, sitio caído), se reintenta al día siguiente.
    days = 1 if src.last_status in ("error", "pending") else REFRESH_DAYS
    return event_service._aware(last) <= _now() - timedelta(days=days) + timedelta(hours=1)


# --------- leer y guardar ---------


async def _home_city(session: AsyncSession) -> tuple[str, str]:
    """(clave de ciudad de la propiedad, nombre de la ciudad principal del área)."""
    from app.services import intelligence_service

    city = await intelligence_service.property_city(session)
    core = municipalities.by_city_key(municipalities.area_core_key(city))
    return event_service.normalize_city(city), (core.city if core else city.split(",")[0])


async def _save(session: AsyncSession, src: EventSource, ev: structured.StructuredEvent,
                home_key: str, rel_hint: Relevance, today: date) -> bool:
    if ev.cancelled or ev.start < today or ev.start > today + timedelta(days=structured.HORIZON_DAYS):
        return False
    known = structured.venue_for(ev.venue)
    # Alta solo por recinto conocido; lo que diga la página/IA llega como mucho a "media".
    rel = structured.relevance_for(ev) if known else min(
        rel_hint, Relevance.medium, key=lambda r: event_service._REL_RANK[r]
    )
    await event_service.upsert_event(
        session, name=ev.name[:300], start_date=ev.start, end_date=ev.end, kind=ev.kind,
        relevance=rel, location=(known["name"] if known else (ev.venue or None)),
        source_url=src.url, city=structured.city_key_for(ev, home_key),
    )
    return True


async def read_source(session: AsyncSession, src: EventSource, *, llm, fetcher: SafeFetcher,
                      today: date | None = None) -> EventSource:
    """Lee una página y guarda sus eventos. Nunca lanza: deja el estado en la fila."""
    from app.market.extractor import extract_events
    from app.search.base import SearchResult

    today = today or date.today()
    page = await fetcher.fetch(src.url)
    src.last_read_at = _now()
    if page.status != "ok":
        src.last_status = page.status
        await session.flush()
        return src
    home_key, city_name = await _home_city(session)
    found: list[tuple[structured.StructuredEvent, Relevance]] = [
        (ev, Relevance.medium) for ev in structured.events_from_jsonld(page.html, src.url)
    ]
    if not found:
        text = page_text(page.html)
        digest = hashlib.sha256(text.encode()).hexdigest()
        if digest == src.content_hash and src.last_status in ("ok", "empty"):
            await session.flush()  # sin cambios: no se gasta IA y los eventos ya están guardados
            return src
        if llm is None or len(text) < 40:
            src.last_status = "empty" if llm is not None else "pending"
            await session.flush()
            return src
        try:
            cands = await extract_events(
                llm, [SearchResult(title=src.label or urlparse(src.url).hostname or "", content=text,
                                   url=src.url)], city_name, today,
            )
        except Exception as exc:  # IA sin saldo, caída o límite: se reintenta en la próxima lectura
            logger.warning("página de eventos %s: la IA falló (%s)", src.id, type(exc).__name__)
            src.last_status = "error"
            await session.flush()
            return src
        found = [
            (structured.StructuredEvent(name=c.name, start=c.start_date, end=c.end_date,
                                        url=src.url, venue=c.location, kind=c.kind), c.relevance)
            for c in cands if c.name
        ]
        src.content_hash = digest
    saved = 0
    for ev, rel in found[:MAX_EVENTS]:
        if await _save(session, src, ev, home_key, rel, today):
            saved += 1
    src.last_count = saved
    src.last_status = "ok" if saved else "empty"
    await session.flush()
    return src


async def refresh_account(session: AsyncSession, *, llm, today: date | None = None,
                          transport: httpx.AsyncBaseTransport | None = None,
                          resolver=None) -> dict:
    """Escaneo diario: lee las páginas de la cuenta que no se leen hace una semana."""
    due = [s for s in await list_sources(session) if is_due(s)]
    if not due:
        return {}
    fetcher = SafeFetcher(transport, resolver)
    out: dict[str, int] = {}
    try:
        for src in due:
            await read_source(session, src, llm=llm, fetcher=fetcher, today=today)
            out[src.last_status] = out.get(src.last_status, 0) + 1
    finally:
        await fetcher.aclose()
    return out
