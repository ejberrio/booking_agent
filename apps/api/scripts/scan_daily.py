"""Corrida diaria para cron: por CADA cuenta activa, sincroniza con Beds24 y escanea
inteligencia (eventos + mercado → sugerencias). Feature 026: multicliente.

- Cada cuenta corre en su propia sesión con su contexto (principio VI) y dentro de un
  try/except: el fallo de una cuenta queda registrado en ella y no detiene a las demás.
- Los eventos son datos públicos de una ciudad: las consultas generales de una ciudad se
  hacen UNA vez por corrida aunque varias cuentas estén en ella.
- La sincronización mantiene vivo el refresh token de Beds24 (vence a 30 días sin uso).

Uso (crontab):
    0 5 * * *  cd /ruta/apps/api && uv run python -m scripts.scan_daily
"""

from __future__ import annotations

import asyncio
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.errors import AuthError, PlanRequired
from app.channels.factory import get_adapter, has_credentials, load_provider, set_channel_mode
from app.db.tenancy import platform_session, tenant_session
from app.domain import municipalities
from app.llm.client import default_llm
from app.models.account import Account, AccountStatus
from app.models.enums import SyncStatus
from app.models.intelligence import IntelligenceRun
from app.models.mixins import _now
from app.models.property import Property, UnitType
from app.search.tavily import TavilyProvider
from app.services import (
    auth_service,
    connection_service,
    custom_event_source_service,
    digest_service,
    event_sources_service,
    event_service,
    fx_service,
    ical_service,
    intelligence_service,
    privacy_service,
    public_service,
    push_service,
    sync_service,
    usage_service,
)

HORIZON_DAYS = 180
SYNC_DAYS = 730  # 2 años: la app ve todo el horizonte cargado en Beds24 (feature 023)


async def active_account_ids(session: AsyncSession) -> list[int]:
    """Cuentas activas (sesión de plataforma: única consulta entre cuentas del cron)."""
    return list((await active_accounts(session)).keys())


async def active_accounts(session: AsyncSession) -> dict[int, str]:
    """Cuentas activas → modo de canal (feature 029)."""
    rows = await session.execute(
        select(Account.id, Account.channel_mode)
        .where(Account.status == AccountStatus.active)
        .order_by(Account.id)
    )
    return {aid: mode or "connected" for aid, mode in rows.all()}


async def sync_account(session: AsyncSession, today: date) -> str:
    """Import entrante desde el channel manager de la cuenta. Resiliente."""
    adapter = get_adapter(session)
    try:
        events: list = []
        run = await sync_service.import_remote(
            session, adapter, today, today + timedelta(days=SYNC_DAYS), events=events
        )
        # Avisos al celular de reservas que el webhook no informó (feature 025).
        await push_service.notify_booking_events(session, events)
        # Feature 044: la conexión respondió → estado sano (y limpia una caída anterior).
        await connection_service.record_ok(session)
        await session.commit()
        return (
            f"sync #{run.id} {run.status.value} creadas={run.created_count} "
            f"actualizadas={run.updated_count} incidencias={run.issue_count}"
        )
    except (AuthError, PlanRequired) as exc:
        # Feature 044: clave rechazada → conexión caída, aviso una sola vez. Un plan vencido
        # (feature 064) también la tumba, pero lleva su propio aviso.
        await session.rollback()
        try:
            alerted = await connection_service.record_failure(session, exc)
            await session.commit()
        except Exception:  # noqa: BLE001
            await session.rollback()
            alerted = False
        return f"sync falló ({type(exc).__name__}); conexión marcada caída{' y avisada' if alerted else ''}"
    except Exception as exc:  # solo el tipo: nunca mensajes que puedan llevar secretos
        await session.rollback()
        return f"sync falló ({type(exc).__name__}); se continúa"
    finally:
        await adapter.aclose()


async def scan_account(
    session: AsyncSession,
    *,
    search,
    llm,
    scanned_cities: set[str],
    today: date,
    market_factory=None,
) -> str:
    """Eventos + sugerencias de todas las unidades de la cuenta del contexto."""
    units = list((await session.execute(select(UnitType).order_by(UnitType.id))).scalars())
    if not units:
        return "sin unidades"
    city = await intelligence_service.property_city(session)
    city_key = event_service.normalize_city(city)
    include_city = city_key not in scanned_cities
    core_note = await _refresh_area(session, city, scanned_cities, search, llm)
    market = market_factory(session) if market_factory else None
    total = 0
    events_found = 0
    for i, unit in enumerate(units):
        run = await intelligence_service.scan(
            session,
            search,
            llm,
            market,
            unit_type_id=unit.id,
            date_from=today,
            date_to=today + timedelta(days=HORIZON_DAYS),
            # Solo la primera unidad busca eventos; las demás reutilizan los de la ciudad.
            queries=None if i == 0 else [],
            include_city_queries=include_city,
        )
        total += run.suggestions_created
        events_found += run.events_found
        await push_service.notify_suggestions(session, run.id, run.suggestions_created)
    if include_city:
        # Feature 030: el informe público reutiliza esta búsqueda (caché por ciudad).
        await public_service.mark_scanned(session, city_key, events_found)
    scanned_cities.add(city_key)
    await session.commit()
    return f"{city_key}: eventos={events_found} sugerencias={total}{core_note}"


async def _refresh_area(session: AsyncSession, city: str, scanned: set[str], search, llm) -> str:
    """Feature 033: la ciudad principal del área (Sabaneta → Medellín) también aporta eventos.

    Se reutilizan los guardados (otra cuenta, el informe público o una corrida anterior); solo
    se busca si nadie la buscó en los últimos 7 días (`city_scan`), con la búsqueda medida de
    la cuenta.
    """
    if search is None or llm is None:
        return ""
    notes = []
    core_key = municipalities.area_core_key(city)
    for key in [core_key] if core_key != event_service.normalize_city(city) else []:
        if key in scanned or await public_service.is_fresh(session, key):
            continue
        core = municipalities.by_city_key(key)
        if core is None:
            continue
        found = await public_service.search_city(session, core, search, llm)
        await public_service.mark_scanned(session, key, found)
        scanned.add(key)
        notes.append(f" área {key}: eventos={found}")
    return "".join(notes)


async def refresh_event_sources(
    session: AsyncSession, account_ids: list[int], *, search, llm, today: date
) -> None:
    """Feature 034: boleteras, agendas, búsquedas dirigidas (semanal por ciudad principal) y
    festivos, una vez por corrida para todas las cuentas. Un fallo no detiene el escaneo."""
    try:
        n = await event_sources_service.refresh_holidays_weekly(session, today)
        await session.commit()
        if n:
            print(f"scan_daily: festivos y puentes={n}")
    except Exception as exc:  # noqa: BLE001
        await session.rollback()
        print(f"scan_daily: festivos falló ({type(exc).__name__}).")
    cities = (
        await session.execute(
            select(Property.city).where(Property.account_id.in_(account_ids)).distinct()
        )
    ).scalars().all() if account_ids else []
    done: set[str] = set()
    for city in cities:
        core = municipalities.area_core_key(city)
        if core in done:
            continue
        done.add(core)
        try:
            note = await event_sources_service.refresh_area(
                session, city, search=search, llm=llm, today=today
            )
            # Feature 036: repetidos y fechas equivocadas del área, después de las fuentes.
            clean = await event_service.dedupe_area(session, municipalities.area_keys(city), today)
            if clean["merged"] or clean["wrong_date"]:
                note += f"; limpieza={clean}"
            await session.commit()
            if note:
                print(f"scan_daily: eventos {core}: {note}")
        except Exception as exc:  # noqa: BLE001
            await session.rollback()
            print(f"scan_daily: eventos {core} falló ({type(exc).__name__}).")


async def _record_failure(account_id: int, exc: Exception) -> None:
    """Deja constancia del fallo EN la cuenta (sin mensajes crudos)."""
    try:
        async with tenant_session(account_id) as session:
            session.add(
                IntelligenceRun(
                    status=SyncStatus.failed,
                    finished_at=_now(),
                    detail=f"escaneo falló ({type(exc).__name__})",
                )
            )
            await session.commit()
    except Exception:  # noqa: BLE001
        pass


async def run_all(today: date | None = None, *, search=None, llm=None, market_factory=None) -> None:
    today = today or date.today()
    async with platform_session() as session:
        modes = await active_accounts(session)
        # Feature 030: contadores de visitantes de días anteriores y lista de espera > 12 meses.
        await public_service.purge_old(session)
        await session.commit()
        await refresh_event_sources(session, list(modes), search=search, llm=llm, today=today)
    account_ids = list(modes)
    scanned_cities: set[str] = set()
    for account_id in account_ids:
        # Feature 028: nombres de huéspedes con salida hace más de 1 año (con o sin canal).
        try:
            async with tenant_session(account_id) as session:
                n = await privacy_service.purge_guest_names(session, account_id, today)
                if n:
                    print(f"scan_daily: cuenta {account_id} nombres de huésped borrados={n}")
        except Exception as exc:  # noqa: BLE001 — no detiene el resto de la cuenta
            print(f"scan_daily: cuenta {account_id} limpieza falló ({type(exc).__name__}).")
        try:
            async with tenant_session(account_id) as session:
                set_channel_mode(session, modes[account_id])
                await load_provider(session)  # feature 064
                if modes[account_id] == "manual":
                    # Sin conexión (feature 029): la ocupación llega de los iCal del anfitrión.
                    rep = await ical_service.sync_account(session, today=today)
                    await session.commit()
                    print(f"scan_daily: cuenta {account_id} iCal canales={rep.channels} "
                          f"reservas nuevas={rep.bookings} canceladas={rep.cancelled} "
                          f"errores={len(rep.errors)}")
                if not has_credentials(session):
                    print(f"scan_daily: cuenta {account_id} sin channel manager; se omite.")
                    continue
                print(f"scan_daily: cuenta {account_id} {await sync_account(session, today)}")
                # Feature 044: recordatorio si la conexión sigue caída tras 3 días.
                try:
                    if await connection_service.remind_if_due(session):
                        print(f"scan_daily: cuenta {account_id} recordatorio de conexión enviado")
                    await session.commit()
                except Exception as exc:  # noqa: BLE001
                    await session.rollback()
                    print(f"scan_daily: cuenta {account_id} recordatorio falló ({type(exc).__name__}).")
                # Feature 042: TRM de los días de llegada de reservas en USD (Airbnb vía Beds24).
                try:
                    n = await fx_service.refresh_for_bookings(session, today)
                    await session.commit()
                    if n:
                        print(f"scan_daily: cuenta {account_id} TRM guardadas={n}")
                except Exception as exc:  # noqa: BLE001 — la rentabilidad estima sin TRM
                    await session.rollback()
                    print(f"scan_daily: cuenta {account_id} TRM falló ({type(exc).__name__}).")
                # Feature 027: IA y búsquedas medidas y limitadas por cuenta.
                limit = await usage_service.search_limit(session, account_id)
                m_search = (
                    usage_service.MeteredSearch(search, session, limit=limit) if search else None
                )
                m_llm = usage_service.MeteredLLM(llm, session, usage_service.SCAN) if llm else None
                # Feature 055: páginas de eventos que agregó el anfitrión (semanal por página).
                try:
                    rep = await custom_event_source_service.refresh_account(
                        session, llm=m_llm, today=today
                    )
                    await session.commit()
                    if rep:
                        print(f"scan_daily: cuenta {account_id} páginas de eventos={rep}")
                except Exception as exc:  # noqa: BLE001 — no frena el escaneo
                    await session.rollback()
                    print(f"scan_daily: cuenta {account_id} páginas de eventos falló "
                          f"({type(exc).__name__}).")
                summary = await scan_account(
                    session,
                    search=m_search,
                    llm=m_llm,
                    scanned_cities=scanned_cities,
                    today=today,
                    market_factory=(
                        (lambda s, _q=m_search, _l=m_llm: market_factory(s, _q, _l))
                        if market_factory
                        else None
                    ),
                )
                if m_search is not None and m_search.skipped:
                    summary += f" búsquedas omitidas por el tope diario={m_search.skipped}"
                await session.commit()
                print(f"scan_daily: cuenta {account_id} {summary}")
                # Feature 030: los lunes, resumen semanal por correo (tras las sugerencias).
                try:
                    sent = await digest_service.send_weekly(
                        session, account_id, usage_service.local_today(),
                        auth_service.get_email_sender(),
                    )
                    if sent:
                        print(f"scan_daily: cuenta {account_id} resumen semanal enviado={sent}")
                except Exception as exc:  # noqa: BLE001 — el correo no frena el escaneo
                    print(f"scan_daily: cuenta {account_id} resumen falló ({type(exc).__name__}).")
        except Exception as exc:  # noqa: BLE001 — el fallo de una cuenta no detiene a las demás
            print(f"scan_daily: cuenta {account_id} falló ({type(exc).__name__}); se continúa.")
            await _record_failure(account_id, exc)


async def main() -> None:
    # Secretos: BD cifrada > entorno (feature 017). Resiliente: si falla, entorno.
    try:
        from app.db.session import SessionLocal
        from app.services import secret_service

        async with SessionLocal() as session:
            await secret_service.load_cache(session)
    except Exception:
        print("scan_daily: sin caché de secretos; se usan variables de entorno.")

    search = TavilyProvider()
    llm = default_llm()

    def market_factory(session: AsyncSession, m_search, m_llm):
        from app.market.tavily_market import TavilyMarketProvider

        # Recibe los puertos medidos de la cuenta (feature 027).
        return TavilyMarketProvider(m_search, m_llm, session=session) if m_llm else None

    try:
        await run_all(search=search, llm=llm, market_factory=market_factory)
    finally:
        await search.aclose()


if __name__ == "__main__":
    asyncio.run(main())
