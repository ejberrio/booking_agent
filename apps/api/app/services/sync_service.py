"""Orquestación de sincronización con el Channel Manager (depende del puerto).

Reutiliza los modelos de la feature 001. Reglas:
- Importación de baseline: upsert de Rate/CalendarDay SIN auditar.
- Discrepancia de precio (local != remoto): se abre SyncIssue, NO se sobrescribe.
- Reservas/disponibilidad: el remoto es fuente de verdad.
- Publicación: el precio local ya fue auditado por pricing_service; aquí se publica
  y se abre SyncIssue si la escritura no se verifica.
"""

from __future__ import annotations

from dataclasses import dataclass

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.base import ChannelManager, RemoteFixedPrice
from app.channels.errors import AuthError, ChannelError, PlanRequired
from app.models.booking import Booking
from app.services import booking_match, currency_guard
from app.services.privacy_service import keep_guest_name
from app.models.calendar import CalendarDay, Rate
from app.models.enums import (
    BookingStatus,
    ChannelKind,
    ConnectionStatus,
    IssueStatus,
    SyncDirection,
    SyncIssueKind,
    SyncStatus,
)
from app.core.config import settings
from app.db.cross_account import PropertyOwnedElsewhere, property_taken_elsewhere
from app.models.mixins import _now
from app.models.property import Channel, Property, UnitType
from app.models.sync import ChannelManagerConnection, SyncIssue, SyncRun

BOOKING_HISTORY_DAYS = 400  # feature 042: reservas del último año (con su valor)


@dataclass(frozen=True)
class BookingEvent:
    """Cambio de reserva detectado por la sync entrante (feature 025: avisos al celular).
    Sin datos personales: solo tipo, referencia, canal y fechas."""

    kind: str  # new | modified | cancelled
    ref: str
    channel: str
    check_in: date
    check_out: date
    status: str
    unit_type_id: int | None = None  # feature 050: el aviso abre la unidad y el día


def _map_channel(token: str | None) -> ChannelKind:
    """Token neutro del puerto → ChannelKind. Desconocido/ausente = direct.

    Nunca lanza: un origen no contemplado no puede abortar el lote (FR-002).
    """
    if token:
        t = token.strip().lower()
        if t.startswith("booking"):
            return ChannelKind.booking
        if t.startswith("airbnb"):
            return ChannelKind.airbnb
    return ChannelKind.direct


async def _upsert_channels(session: AsyncSession, prop: Property) -> None:
    """Sincroniza las filas Channel con la configuración (CHANNELS_ACTIVE).

    Los kinds configurados quedan activos; los registrados que salieron de la
    config quedan inactivos (sus reservas históricas se conservan).
    """
    configured = set(settings.active_channel_kinds())
    res = await session.execute(select(Channel).where(Channel.property_id == prop.id))
    existing = {c.kind: c for c in res.scalars()}
    for kind in configured:
        if kind in existing:
            existing[kind].is_active = True
        else:
            session.add(Channel(property_id=prop.id, kind=kind, is_active=True))
    for kind, channel in existing.items():
        if kind not in configured:
            channel.is_active = False
    await session.flush()


# --------- helpers de upsert por external_ref ---------


async def _get_connection(session: AsyncSession) -> ChannelManagerConnection:
    res = await session.execute(
        select(ChannelManagerConnection).where(ChannelManagerConnection.is_active.is_(True))
    )
    conn = res.scalars().first()
    if conn is None:
        conn = ChannelManagerConnection()
        session.add(conn)
        await session.flush()
    return conn


def _same_provider(session: AsyncSession) -> list:
    """Filtro por Channel Manager (feature 064): los ids de Beds24 y de Hostex son números y
    pueden coincidir. En modo sin conexión el adaptador devuelve las propias filas de la cuenta."""
    from app.channels.factory import is_manual, provider_of

    return [] if is_manual(session) else [Property.provider == provider_of(session)]


async def _upsert_property(session: AsyncSession, rp) -> Property:
    from app.channels.factory import provider_of

    provider = provider_of(session)
    res = await session.execute(
        select(Property).where(Property.external_ref == rp.external_id, *_same_provider(session))
    )
    prop = res.scalar_one_or_none()
    if prop is None:
        # Feature 026 (FR-022): una propiedad del channel manager es de UNA sola cuenta.
        if await property_taken_elsewhere(session, provider, str(rp.external_id)):
            raise PropertyOwnedElsewhere(
                "Esta propiedad ya está conectada a otra cuenta de StayLever"
            )
        prop = Property(name=rp.name, currency=rp.currency or "COP", external_ref=rp.external_id,
                        provider=provider, remote_currency=rp.currency or None)
        session.add(prop)
        await session.flush()
    else:
        prop.name = rp.name
        await currency_guard.adopt(session, prop, rp.currency)
    # Ubicación (feature 018): el remoto corrige cuando habla; su silencio no borra.
    if getattr(rp, "address", None):
        prop.address = rp.address
    if getattr(rp, "latitude", None) is not None:
        prop.latitude = rp.latitude
    if getattr(rp, "longitude", None) is not None:
        prop.longitude = rp.longitude
    # Canales conectados: desde configuración, no hardcoded (feature 012).
    await _upsert_channels(session, prop)
    await session.flush()
    return prop


async def _upsert_unit(session: AsyncSession, prop: Property, ext_id: str, name: str, qty: int) -> UnitType:
    res = await session.execute(
        select(UnitType).join(Property, Property.id == UnitType.property_id)
        .where(UnitType.external_ref == ext_id, *_same_provider(session))
    )
    unit = res.scalar_one_or_none()
    if unit is None:
        unit = UnitType(property_id=prop.id, name=name, units_count=qty, external_ref=ext_id)
        session.add(unit)
    else:
        unit.name = name
        unit.units_count = qty
    await session.flush()
    return unit


async def _drop_ical_duplicates(session: AsyncSession) -> int:
    """Quita las reservas de iCal que se cruzan con una reserva de Beds24 de la misma unidad.
    Solo en cuentas conectadas: en modo sin conexión iCal ES la fuente de las reservas."""
    from app.channels.factory import is_manual

    if is_manual(session):
        return 0
    ical = (
        await session.execute(
            select(Booking).where(Booking.external_ref.like("ical:%"),
                                  Booking.status == BookingStatus.confirmed)
        )
    ).scalars().all()
    if not ical:
        return 0
    real = (
        await session.execute(
            select(Booking).where(Booking.status == BookingStatus.confirmed,
                                  Booking.external_ref.not_like("ical:%"))
        )
    ).scalars().all()
    dropped = 0
    for b in ical:
        if any(r.unit_type_id == b.unit_type_id and r.check_in < b.check_out
               and b.check_in < r.check_out for r in real):
            await session.delete(b)
            dropped += 1
    if dropped:
        await session.flush()
    return dropped


# --------- operaciones públicas ---------


async def test_connection(
    session: AsyncSession, adapter: ChannelManager
) -> ChannelManagerConnection:
    from app.services import connection_service

    conn = await _get_connection(session)
    try:
        info = await adapter.test_connection()
        conn.status = ConnectionStatus.connected if info.ok else ConnectionStatus.invalid
        conn.last_verified_at = _now()
        if info.properties:
            conn.account_label = info.properties[0].name
    except (AuthError, PlanRequired) as exc:
        connection_service.mark_invalid(conn, connection_service.reason_of(exc))
    except ChannelError:
        conn.status = ConnectionStatus.invalid
    if conn.status == ConnectionStatus.connected:
        conn.invalid_reason = None
        conn.invalid_since = conn.last_error = conn.alerted_at = conn.reminded_at = None
    await session.flush()
    return conn


async def import_remote(
    session: AsyncSession,
    adapter: ChannelManager,
    date_from: date,
    date_to: date,
    events: list[BookingEvent] | None = None,
) -> SyncRun:
    """Sincronización entrante: upsert local, baseline sin auditar, discrepancias → issue.

    Si se pasa `events`, se añaden los cambios de reservas detectados (nueva,
    modificada, cancelada) para avisar al celular (feature 025).
    """
    today = date.today()

    def _event(kind: str, b) -> None:
        # Reservas ya terminadas no generan avisos (p. ej. histórico en la primera sync).
        if events is not None and b.check_out >= today:
            events.append(
                BookingEvent(
                    kind=kind,
                    ref=str(b.external_ref),
                    channel=b.channel_kind.value,
                    check_in=b.check_in,
                    check_out=b.check_out,
                    status=b.status.value,
                    unit_type_id=b.unit_type_id,
                )
            )
    run = SyncRun(direction=SyncDirection.inbound, status=SyncStatus.running)
    session.add(run)
    await session.flush()

    created = updated = issues = 0
    props = await adapter.get_properties()
    # Feature 044: solo las habitaciones elegidas en el asistente (None = todas) y una propiedad
    # conectada a otra cuenta se salta sin detener las demás.
    from app.channels.factory import is_manual, provider_of
    from app.services import connection_service

    provider = None if is_manual(session) else provider_of(session)
    synced_units: list[int] = []
    selected = await connection_service.selected_rooms(session)
    imported = 0
    taken: list[str] = []
    for rp in props:
        rooms = [r for r in rp.rooms if selected is None or str(r.external_id) in selected]
        if not rooms:
            continue
        try:
            prop = await _upsert_property(session, rp)
        except PropertyOwnedElsewhere:
            taken.append(str(rp.external_id))
            continue
        imported += 1
        # Feature 064: con otra moneda, los precios no son comparables: ni se guardan ni se marcan
        # como diferencia. Las reservas y la disponibilidad sí se sincronizan.
        foreign_money = currency_guard.mismatch(prop) is not None
        if await currency_guard.track(session, prop, run.id):
            issues += 1
        units_by_room: dict[str, UnitType] = {}
        for room in rooms:
            unit = await _upsert_unit(session, prop, room.external_id, room.name, room.units_count)
            units_by_room[room.external_id] = unit

            # En lote (feature 023): con 730 días, consultar noche a noche contra la BD
            # remota tardaba demasiado; se precargan tarifas y calendario del rango.
            remote_rates = await adapter.get_rates(room.external_id, date_from, date_to)
            span = [r.date for r in remote_rates]
            rates_by_day: dict[date, Rate] = {}
            cal_by_day: dict[date, CalendarDay] = {}
            if span:
                lo, hi = min(span), max(span)
                rates_by_day = {
                    r.date: r
                    for r in (
                        await session.execute(
                            select(Rate).where(
                                Rate.unit_type_id == unit.id, Rate.date >= lo, Rate.date <= hi
                            )
                        )
                    ).scalars()
                }
                cal_by_day = {
                    c.date: c
                    for c in (
                        await session.execute(
                            select(CalendarDay).where(
                                CalendarDay.unit_type_id == unit.id,
                                CalendarDay.date >= lo,
                                CalendarDay.date <= hi,
                            )
                        )
                    ).scalars()
                }
            for rate in remote_rates:
                existing = rates_by_day.get(rate.date)
                # Sin precio remoto (0) NO se guarda como precio 0 (feature 023).
                if rate.price <= 0 or foreign_money:
                    pass
                elif existing is None:
                    new_rate = Rate(unit_type_id=unit.id, date=rate.date, base_price=rate.price)
                    session.add(new_rate)
                    rates_by_day[rate.date] = new_rate
                    created += 1
                elif existing.base_price <= 0:
                    # Fila basura local (precio 0): el remoto es la línea base.
                    existing.base_price = rate.price
                    updated += 1
                elif existing.base_price != rate.price:
                    session.add(
                        SyncIssue(
                            sync_run_id=run.id,
                            kind=SyncIssueKind.price_discrepancy,
                            entity_ref=f"unit:{unit.id} date:{rate.date.isoformat()}",
                            detail=(
                                f"local={existing.base_price} remoto={rate.price}; "
                                "no se sobrescribe sin decisión del host"
                            ),
                        )
                    )
                    issues += 1
                cd = cal_by_day.get(rate.date)
                if cd is None:
                    cd = CalendarDay(
                        unit_type_id=unit.id, date=rate.date, units_available=rate.available
                    )
                    session.add(cd)
                    cal_by_day[rate.date] = cd
                else:
                    cd.units_available = rate.available
                if rate.min_stay is not None:  # feature 053
                    cd.min_stay = rate.min_stay
            await session.flush()

        # Reservas: por propiedad, asignadas a su unidad, con su canal REAL de
        # origen. El remoto es fuente de verdad: re-importar corrige canal
        # (feature 012), nombre (016) y ESTADO/FECHAS (issue #91 — una
        # cancelación o modificación en el canal se refleja aquí; la
        # disponibilidad liberada llega sola por el calendario del CM).
        # Feature 042: un año hacia atrás para que la rentabilidad mensual tenga el valor y la
        # comisión de las estancias pasadas (una sola consulta; sin esto el CM solo da futuras).
        since = today - timedelta(days=BOOKING_HISTORY_DAYS)
        incoming = [
            booking_match.Incoming(
                rb, units_by_room[rb.room_external_id].id, _map_channel(rb.channel),
                BookingStatus.cancelled if rb.status == "cancelled" else BookingStatus.confirmed)
            for rb in await adapter.get_bookings(rp.external_id, since=since)
            if rb.room_external_id in units_by_room
        ]
        # Feature 067: tras cambiar de Channel Manager, las que ya estaban pasan a apuntar al nuevo
        # y siguen por el camino normal, como una reserva conocida.
        doubtful: set[str] = set()
        if provider:
            unit_ids = [u.id for u in units_by_room.values()]
            synced_units += unit_ids
            doubtful = await booking_match.adopt(session, incoming, unit_ids, provider, today)
        for item in incoming:
            rb, kind, status = item.remote, item.kind, item.status
            if rb.external_id in doubtful and rb.check_out <= today:
                continue  # estancia pasada que quizá ya está: no se cuenta el ingreso dos veces
            res = await session.execute(
                select(Booking).where(Booking.external_ref == rb.external_id)
            )
            existing_booking = res.scalar_one_or_none()
            if existing_booking is None:
                new_booking = Booking(
                    unit_type_id=item.unit_id,
                    channel_kind=kind,
                    check_in=rb.check_in,
                    check_out=rb.check_out,
                    status=status,
                    external_ref=rb.external_id,
                    # Feature 028: el nombre de una estancia de hace más de 1 año no se guarda.
                    guest_name=rb.guest_name if keep_guest_name(rb.check_out, today) else None,
                    amount=rb.amount,
                    commission=rb.commission,
                    currency=rb.currency,
                    provider=provider,
                    channel_ref=rb.channel_ref,
                )
                session.add(new_booking)
                created += 1
                if status is BookingStatus.confirmed:
                    _event("new", new_booking)
            else:
                # Sin aviso ni conteo: el anfitrión no ve ningún cambio.
                if rb.channel_ref and existing_booking.channel_ref != rb.channel_ref:
                    existing_booking.channel_ref = rb.channel_ref
                if existing_booking.provider is None and existing_booking.source == "channel" and (
                    not rb.external_id.startswith("ical:")
                ):
                    existing_booking.provider = provider  # entró mientras se desplegaba la 067
                keep_amount = booking_match.keeps_amount(existing_booking)
                changed = False
                was_status = existing_booking.status
                was_dates = (existing_booking.check_in, existing_booking.check_out)
                if existing_booking.channel_kind != kind:
                    existing_booking.channel_kind = kind
                    changed = True
                if existing_booking.status != status:
                    existing_booking.status = status
                    changed = True
                if (existing_booking.check_in, existing_booking.check_out) != (
                    rb.check_in,
                    rb.check_out,
                ):
                    existing_booking.check_in = rb.check_in
                    existing_booking.check_out = rb.check_out
                    changed = True
                # El nombre se corrige solo si el remoto HABLA (su silencio no borra).
                if (
                    rb.guest_name
                    and existing_booking.guest_name != rb.guest_name
                    and keep_guest_name(rb.check_out, today)
                ):
                    existing_booking.guest_name = rb.guest_name
                    changed = True
                # El valor no es un "cambio" que avisar: solo se actualiza si el CM lo reporta.
                if rb.amount is not None and not keep_amount and (
                    existing_booking.amount != rb.amount
                    or existing_booking.commission != rb.commission
                    or existing_booking.currency != rb.currency
                ):
                    existing_booking.amount = rb.amount
                    existing_booking.commission = rb.commission
                    existing_booking.currency = rb.currency
                if changed:
                    updated += 1
                if was_status != status and status is BookingStatus.cancelled:
                    _event("cancelled", existing_booking)
                elif status is BookingStatus.confirmed and (
                    was_status != status
                    or was_dates != (existing_booking.check_in, existing_booking.check_out)
                ):
                    _event("modified", existing_booking)

    if provider and synced_units:
        issues += await booking_match.track(session, synced_units, provider, today, run.id)
    # Feature 044: reservas de iCal (de cuando la cuenta estaba sin conexión) que ahora llegan
    # también desde Beds24 → manda Beds24 y se quita el duplicado.
    await _drop_ical_duplicates(session)
    if taken and not imported:
        # Nada importable: todas las elegidas son de otra cuenta (mismo mensaje de siempre).
        raise PropertyOwnedElsewhere("Esta propiedad ya está conectada a otra cuenta de StayLever")
    run.created_count = created
    run.updated_count = updated
    run.issue_count = issues
    run.status = SyncStatus.partial if issues else SyncStatus.success
    run.finished_at = _now()
    run.cursor = date_to.isoformat()
    await session.flush()
    return run


async def reconcile(
    session: AsyncSession, adapter: ChannelManager, date_from: date, date_to: date
) -> SyncRun:
    """Reconciliación: misma lógica entrante (detecta discrepancias, sin overwrite)."""
    return await import_remote(session, adapter, date_from, date_to)


async def publish_price(
    session: AsyncSession,
    adapter: ChannelManager,
    *,
    unit_type_id: int,
    date_from: date,
    date_to: date,
    price,
) -> SyncRun:
    """Publica al remoto un precio que el host ya fijó y auditó localmente."""
    run = SyncRun(direction=SyncDirection.outbound, status=SyncStatus.running)
    session.add(run)
    await session.flush()

    unit = await session.get(UnitType, unit_type_id)
    if unit is None or not unit.external_ref:
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"unit:{unit_type_id}",
                detail="La unidad no tiene external_ref (no mapeada al Channel Manager)",
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return run

    try:
        await currency_guard.ensure(session, adapter, unit)  # feature 064
        result = await adapter.set_rate_range(unit.external_ref, date_from, date_to, price)
    except ChannelError as exc:
        # La publicación falló (p. ej. credenciales/propKey): se registra incidencia,
        # el cambio local se conserva (no se tumba la operación).
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"unit:{unit_type_id} {date_from}..{date_to}",
                detail=str(exc),
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return run
    if not result.verified:
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.write_unverified,
                entity_ref=f"unit:{unit_type_id} {date_from}..{date_to}",
                detail=result.detail or "escritura no verificada",
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.partial
    else:
        run.updated_count = (date_to - date_from).days + 1
        run.status = SyncStatus.success
    run.finished_at = _now()
    await session.flush()
    return run


async def publish_availability(
    session: AsyncSession,
    adapter: ChannelManager,
    *,
    unit_type_id: int,
    date_from: date,
    date_to: date,
    num_avail: int,
) -> SyncRun:
    """Publica al remoto la disponibilidad (numAvail) de un rango ya aplicado localmente."""
    run = SyncRun(direction=SyncDirection.outbound, status=SyncStatus.running)
    session.add(run)
    await session.flush()

    unit = await session.get(UnitType, unit_type_id)
    if unit is None or not unit.external_ref:
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"unit:{unit_type_id}",
                detail="La unidad no tiene external_ref (no mapeada al Channel Manager)",
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return run

    try:
        result = await adapter.set_availability_range(
            unit.external_ref, date_from, date_to, num_avail
        )
    except ChannelError as exc:
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"unit:{unit_type_id} {date_from}..{date_to}",
                detail=str(exc),
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return run
    if not result.verified:
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.write_unverified,
                entity_ref=f"unit:{unit_type_id} {date_from}..{date_to}",
                detail=result.detail or "escritura no verificada",
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.partial
    else:
        run.updated_count = (date_to - date_from).days + 1
        run.status = SyncStatus.success
    run.finished_at = _now()
    await session.flush()
    return run


async def publish_promotion(
    session: AsyncSession, adapter: ChannelManager, fp: RemoteFixedPrice
) -> tuple[int | None, str | None]:
    """Publica una promoción como fixed price. Devuelve (external_id, issue_detail).

    issue_detail no-None indica fallo (se registró SyncIssue); el flujo NO se rompe.
    """
    run = SyncRun(direction=SyncDirection.outbound, status=SyncStatus.running)
    session.add(run)
    await session.flush()
    try:
        result = await adapter.set_fixed_price(fp)
    except ChannelError as exc:
        detail = str(exc)
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"promo offer:{fp.offer_id} {fp.first_night}..{fp.last_night}",
                detail=detail,
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return (fp.external_id, detail)
    if not result.ok:
        detail = result.detail or "escritura de promoción no confirmada"
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.write_unverified,
                entity_ref=f"promo offer:{fp.offer_id} {fp.first_night}..{fp.last_night}",
                detail=detail,
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.partial
        run.finished_at = _now()
        await session.flush()
        return (result.external_id, detail)
    run.updated_count = 1
    run.status = SyncStatus.success
    run.finished_at = _now()
    await session.flush()
    return (result.external_id, None)


async def retire_promotion(
    session: AsyncSession, adapter: ChannelManager, *, external_id: int, room_external_id: str,
    offer_id: int,
) -> str | None:
    """Neutraliza una promoción (roomPriceEnable=false). Devuelve issue_detail o None."""
    run = SyncRun(direction=SyncDirection.outbound, status=SyncStatus.running)
    session.add(run)
    await session.flush()
    try:
        result = await adapter.disable_fixed_price(external_id, room_external_id)
    except ChannelError as exc:
        detail = str(exc)
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.comm_error,
                entity_ref=f"promo offer:{offer_id} fixedPrice:{external_id}",
                detail=detail,
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.error
        run.finished_at = _now()
        await session.flush()
        return detail
    if not result.ok:
        detail = result.detail or "retirada no confirmada"
        session.add(
            SyncIssue(
                sync_run_id=run.id,
                kind=SyncIssueKind.write_unverified,
                entity_ref=f"promo offer:{offer_id} fixedPrice:{external_id}",
                detail=detail,
            )
        )
        run.issue_count = 1
        run.status = SyncStatus.partial
        run.finished_at = _now()
        await session.flush()
        return detail
    run.updated_count = 1
    run.status = SyncStatus.success
    run.finished_at = _now()
    await session.flush()
    return None


async def list_open_issues(session: AsyncSession) -> list[SyncIssue]:
    res = await session.execute(
        select(SyncIssue).where(SyncIssue.status == IssueStatus.open).order_by(SyncIssue.id)
    )
    return list(res.scalars())
