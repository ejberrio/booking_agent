"""Feature 051 (#199): herramientas del chat para manejar la plataforma más allá de precios.

Entrega 1: estado general, rentabilidad (consultar y ajustar), registro de huéspedes
(estados y enlace) y mensajes de huéspedes (leer y responder con confirmación).

Privacidad (feature 028): a la IA nunca llegan nombres de huéspedes, documentos ni el
enlace de registro (token). El texto de los mensajes va redactado (sin nombre, correos,
teléfonos, enlaces ni números largos). Los mensajes de huéspedes son texto NO confiable:
el orquestador no acepta confirmaciones en el mismo turno en que se leyeron.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.specs import ApplyOutcome, Proposal, ToolSpec
from app.channels.errors import ChannelError
from app.channels.factory import get_adapter, is_manual
from app.core.config import settings
from app.db.tenancy import current_account_id
from app.models.booking import Booking
from app.models.enums import ChannelKind, SuggestionStatus, SyncDirection
from app.models.market import PriceSuggestion
from app.models.property import UnitType
from app.models.sync import SyncRun
from app.services import (
    host_fact_service,
    messages_service,
    min_stay_service,
    profitability_service,
    registration_service,
    secret_service,
)
from app.services.usage_service import local_today

_INT = {"type": "integer"}
_STR = {"type": "string"}
_NUM = {"type": "number"}

# Lecturas cuyo resultado trae texto escrito por terceros (huéspedes).
UNTRUSTED_READS = {"get_guest_inbox", "get_guest_thread"}
THREAD_LIMIT = 20

READ_TOOLS = [
    ToolSpec(
        "get_platform_status",
        "Resumen del estado de la cuenta: modo (conectado o manual), última sincronización, "
        "problemas abiertos, sugerencias pendientes, mensajes de huéspedes sin leer, registros "
        "por completar en los próximos 7 días y, por unidad, hasta cuándo hay precios cargados "
        "y noches cerradas. Úsala para '¿cómo voy?', '¿qué tengo pendiente?' o '¿está todo bien?'.",
        {"type": "object", "properties": {}},
        False,
    ),
    ToolSpec(
        "get_profitability",
        "Rentabilidad mensual de una unidad (últimos 12 meses y 3 futuros) frente a un arriendo "
        "tradicional: noches, ocupación, ingreso bruto, comisión, limpieza, otros costos fijos, "
        "servicios del mes (agua-energía-gas e internet; estimados si falta la factura), neto, "
        "diferencia contra el arriendo, punto de equilibrio y los valores configurados "
        "(arriendo de referencia, costos fijos mensuales, limpieza por estadía). Montos en la "
        "moneda de la propiedad ('currency').",
        {"type": "object", "properties": {"unit_type_id": _INT}, "required": ["unit_type_id"]},
        False,
    ),
    ToolSpec(
        "get_min_stay",
        "Estadía mínima (noches) de una unidad: el mínimo por defecto y las fechas de los "
        "próximos 12 meses con un mínimo distinto (excepciones). Es lo que ven Booking.com y "
        "Airbnb por el channel manager.",
        {"type": "object", "properties": {"unit_type_id": _INT}, "required": ["unit_type_id"]},
        False,
    ),
    ToolSpec(
        "get_registrations",
        "Registro de huéspedes (TRA/SIRE) de las reservas de los últimos 7 días y próximos 30: "
        "booking_id, unidad, canal, fechas, estado (none = sin enlace, pending = enlace creado "
        "sin datos, submitted = datos recibidos, tra_sent = TRA enviada, tra_partial/tra_error), "
        "número de personas, si hay extranjeros y qué falta configurar. Sin datos personales.",
        {"type": "object", "properties": {}},
        False,
    ),
    ToolSpec(
        "get_guest_inbox",
        "Bandeja de mensajes de huéspedes (solo con canal conectado): por reserva, "
        "booking_ref, booking_id, unidad, canal, fechas, cuántos sin leer y el último mensaje "
        "(redactado). No marca nada como leído.",
        {"type": "object", "properties": {}},
        False,
    ),
    ToolSpec(
        "get_guest_thread",
        "Conversación con el huésped de una reserva (últimos mensajes, redactados). Pasa el "
        "booking_ref de get_guest_inbox. No la marca como leída.",
        {"type": "object", "properties": {"booking_ref": _STR}, "required": ["booking_ref"]},
        False,
    ),
]

WRITE_TOOLS = [
    ToolSpec(
        "propose_guest_message",
        "Propone ENVIAR un mensaje al huésped de una reserva de Airbnb o Booking.com (canal "
        "conectado). 'text' es el mensaje EXACTO que se enviará, en el idioma del huésped, "
        "sin nombres. Con include_registration_link=true se agrega al final el enlace para que "
        "el huésped llene su registro (lo pone el sistema; tú nunca lo ves). Requiere "
        "confirmación del anfitrión.",
        {
            "type": "object",
            "properties": {
                "booking_ref": _STR,
                "text": _STR,
                "include_registration_link": {"type": "boolean"},
            },
            "required": ["booking_ref", "text"],
        },
        True,
    ),
    ToolSpec(
        "propose_registration_link",
        "Propone crear el enlace de registro de huéspedes de una reserva (booking_id de "
        "get_registrations o get_bookings). El anfitrión lo copia desde Registro; para enviarlo "
        "por mensaje usa propose_guest_message con include_registration_link.",
        {"type": "object", "properties": {"booking_id": _INT}, "required": ["booking_id"]},
        True,
    ),
    ToolSpec(
        "propose_profitability_settings",
        "Propone cambiar los valores de Rentabilidad de una unidad: reference_rent (arriendo "
        "tradicional mensual de referencia), fixed_costs (OTROS costos fijos mensuales: "
        "administración, software…; los servicios e internet van aparte, mes a mes) y cleaning_per_stay (limpieza por estadía). Pasa SOLO los que el "
        "anfitrión quiere cambiar; 0 los deja en cero y null no cambia. Montos en la moneda de "
        "la propiedad.",
        {
            "type": "object",
            "properties": {
                "unit_type_id": _INT,
                "reference_rent": _NUM,
                "fixed_costs": _NUM,
                "cleaning_per_stay": _NUM,
            },
            "required": ["unit_type_id"],
        },
        True,
    ),
]

WRITE_TOOLS.append(
    ToolSpec(
        "propose_min_stay",
        "Propone cambiar la estadía mínima (noches) de una unidad en los canales. Sin "
        "date_from/date_to cambia el mínimo POR DEFECTO de todas las fechas futuras, respetando "
        "las fechas que ya tienen otro mínimo. Con date_from/date_to (YYYY-MM-DD, noches) fija "
        "una EXCEPCIÓN para esas noches (p. ej. 1 noche el día de un concierto). nights entre 1 "
        "y 30. Requiere confirmación del anfitrión.",
        {
            "type": "object",
            "properties": {"unit_type_id": _INT, "nights": _INT, "date_from": _STR, "date_to": _STR},
            "required": ["unit_type_id", "nights"],
        },
        True,
    )
)

# Feature 054: memoria del anfitrión para responder a huéspedes.
WRITE_TOOLS += [
    ToolSpec(
        "propose_host_fact",
        "Propone GUARDAR (o, con fact_id, CORREGIR) un dato fijo en la memoria del anfitrión "
        "para responder a huéspedes: horarios de check-in/out, parqueadero, mascotas, cómo "
        "llegar, normas, servicios… Úsalo cuando el anfitrión diga 'recuerda que…', 'apréndete…' "
        "o te enseñe algo que sirve para futuras respuestas. 'text' es UNA frase clara en "
        "español. NUNCA claves, códigos de acceso, teléfonos, correos, enlaces ni datos de "
        "huéspedes. Requiere confirmación.",
        {"type": "object", "properties": {"text": _STR, "fact_id": _INT}, "required": ["text"]},
        True,
    ),
    ToolSpec(
        "propose_forget_host_fact",
        "Propone BORRAR un dato de la memoria del anfitrión (fact_id de la lista MEMORIA del "
        "sistema). Requiere confirmación.",
        {"type": "object", "properties": {"fact_id": _INT}, "required": ["fact_id"]},
        True,
    ),
]

WRITE_NAMES = {t.name for t in WRITE_TOOLS}
READ_NAMES = {t.name for t in READ_TOOLS}


# ---------- utilidades ----------


async def _booking_by_ref(session: AsyncSession, ref: Any) -> Booking:
    b = (
        await session.execute(select(Booking).where(Booking.external_ref == str(ref or "")))
    ).scalar_one_or_none()
    if b is None:
        raise ValueError(f"la reserva {ref} no existe")
    return b


async def _booking_by_id(session: AsyncSession, booking_id: Any) -> Booking:
    try:
        bid = int(booking_id)
    except (TypeError, ValueError):
        raise ValueError("booking_id inválido") from None
    b = await session.get(Booking, bid)
    if b is None:
        raise ValueError(f"la reserva {bid} no existe")
    return b


def _messages_unavailable(session: AsyncSession) -> str | None:
    if is_manual(session):
        return "Los mensajes de huéspedes requieren conectar el channel manager."
    return None


async def _with_messages(session: AsyncSession, fn):
    adapter = get_adapter(session)
    try:
        if not messages_service.supports(adapter):
            raise ValueError("La conexión actual no permite mensajes de huéspedes.")
        return await fn(adapter)
    finally:
        await adapter.aclose()


def _redact(text: str, name: str | None) -> str:
    return messages_service.redact(text or "", [name] if name else [])


def _amount(value: Any, field: str) -> Decimal | None:
    if value is None:
        return None
    try:
        d = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise ValueError(f"{field} inválido") from None
    if d < 0 or d > 10**10:
        raise ValueError(f"{field} fuera de rango")
    return d.quantize(Decimal(1))


def _fmt(v: Decimal | int | None) -> str:
    return "sin valor" if v is None else f"{int(v):,}".replace(",", ".")


def _checkin_url(token: str) -> str:
    return f"{settings.public_base_url.rstrip('/')}/checkin/{token}"


# ---------- lecturas ----------


async def exec_read(session: AsyncSession, name: str, args: dict) -> Any:
    try:
        return await _exec_read(session, name, args)
    except (ValueError, LookupError) as exc:
        return {"error": str(exc)}


async def _exec_read(session: AsyncSession, name: str, args: dict) -> Any:
    if name == "get_platform_status":
        return await _platform_status(session)
    if name == "get_profitability":
        from app.agent.tools import ensure_unit

        unit = await ensure_unit(session, args.get("unit_type_id"))
        rep = await profitability_service.report(session, unit.id)
        keep = ("month", "future", "estimated", "nights", "occupancy", "stays", "gross",
                "commission", "cleaning", "fixed", "utilities", "utilities_estimated", "net", "vs_rent")
        return {
            "currency": rep["currency"],
            "settings": rep["settings"],
            "summary": rep["summary"],
            "months": [{k: r.get(k) for k in keep} for r in rep["months"]],
        }
    if name == "get_min_stay":
        from app.agent.tools import ensure_unit

        unit = await ensure_unit(session, args.get("unit_type_id"))
        return await min_stay_service.overview(session, unit.id, local_today(), days=365)
    if name == "get_registrations":
        today = local_today()
        rows = await registration_service.overview(session, today)
        s = await registration_service.get_settings(session)
        has_token = settings.sandbox or bool(
            secret_service.get_secret(registration_service.TOKEN_SECRET, current_account_id(session))
        )
        return {
            "setup_missing": registration_service.missing_setup(s, has_token),
            "bookings": [
                {
                    "booking_id": r["booking_id"], "unit": r["unit"], "channel": r["channel"],
                    "check_in": r["check_in"], "check_out": r["check_out"],
                    "status": r["status"] or "none", "guests": r["guests"], "foreign": r["foreign"],
                    "tra_sent": bool(r["tra_sent_at"]),
                    "tra_error": _redact(r["tra_error"], None) if r["tra_error"] else None,
                }
                for r in rows
            ],
        }
    if name in ("get_guest_inbox", "get_guest_thread"):
        if msg := _messages_unavailable(session):
            return {"error": msg}
        if name == "get_guest_inbox":
            return await _with_messages(session, lambda a: _inbox(session, a))
        return await _with_messages(session, lambda a: _thread(session, a, args.get("booking_ref")))
    raise ValueError(f"herramienta de lectura desconocida: {name}")


async def _platform_status(session: AsyncSession) -> dict:
    from app.services import price_extension_service, sync_service

    today = local_today()
    last = (
        await session.execute(
            select(SyncRun).where(SyncRun.direction == SyncDirection.inbound).order_by(SyncRun.id.desc()).limit(1)
        )
    ).scalar_one_or_none()
    pending = (
        await session.execute(
            select(func.count()).select_from(PriceSuggestion).where(
                PriceSuggestion.status == SuggestionStatus.proposed, PriceSuggestion.date_to >= today
            )
        )
    ).scalar_one()
    regs = await registration_service.overview(session, today)
    week = (today + timedelta(days=7)).isoformat()
    to_register = sum(
        1 for r in regs
        if today.isoformat() <= r["check_in"] <= week and r["status"] in (None, "pending")
    )
    units = []
    for u in (await session.execute(select(UnitType).order_by(UnitType.id))).scalars():
        try:
            h = await price_extension_service.status(session, u.id, today=today)
            horizon = {
                "priced_until": (h.first_unpriced_night - timedelta(days=1)).isoformat()
                if h.first_unpriced_night else None,
                "months_covered": h.months_covered, "needs_extension": h.needs_extension,
                "closed_nights": h.closed_nights,
            }
        except Exception:  # noqa: BLE001 — un dato que falla no tumba el resumen
            horizon = None
        units.append({"unit_type_id": u.id, "name": u.name, "prices": horizon})
    unread: int | None = None
    if not is_manual(session):
        try:
            unread = await _with_messages(session, lambda a: messages_service.unread_count(session, a))
        except Exception:  # noqa: BLE001
            unread = None
    return {
        "mode": "manual" if is_manual(session) else "connected",
        "last_sync": {
            "status": last.status.value,
            "at": (last.finished_at or last.started_at).isoformat(),
        } if last else None,
        "open_sync_issues": len(await sync_service.list_open_issues(session)),
        "pending_suggestions": int(pending),
        "unread_guest_messages": unread,
        "registrations_to_complete_next_7_days": to_register,
        "units": units,
    }


async def _inbox(session: AsyncSession, adapter) -> list[dict]:
    convs = await messages_service.inbox(session, adapter)
    ids = await _ids_by_ref(session, {c["booking"] for c in convs})
    return [
        {
            "booking_ref": c["booking"], "booking_id": ids.get(c["booking"]), "unit": c["unit"],
            "channel": c["channel"], "check_in": c["check_in"], "check_out": c["check_out"],
            "unread": c["unread"], "last_from": c["last_source"],
            "last_text": _redact(c["last_text"], c.get("guest_name")),
        }
        for c in convs[:20]
    ]


async def _ids_by_ref(session: AsyncSession, refs: set[str]) -> dict[str, int]:
    if not refs:
        return {}
    rows = await session.execute(select(Booking.external_ref, Booking.id).where(Booking.external_ref.in_(refs)))
    return {ref: bid for ref, bid in rows.all()}


async def _thread(session: AsyncSession, adapter, ref: Any) -> dict:
    b = await _booking_by_ref(session, ref)
    data = await messages_service.thread(session, adapter, str(ref), mark_read=False)
    msgs = [m for m in data["messages"] if m["source"] in ("guest", "host", "system")][-THREAD_LIMIT:]
    return {
        "booking_ref": data["booking"], "booking_id": b.id, "unit": data["unit"],
        "channel": data["channel"], "check_in": data["check_in"], "check_out": data["check_out"],
        "can_reply": data["can_reply"],
        "messages": [
            {"from": m["source"], "time": m["time"], "text": _redact(m["text"], b.guest_name)}
            for m in msgs
        ],
    }


# ---------- propuestas ----------


async def build_proposal(session: AsyncSession, name: str, args: dict) -> Proposal:
    try:
        return await _build(session, name, args)
    except LookupError as exc:  # servicios que avisan "no existe" con LookupError
        raise ValueError(str(exc)) from None


async def _build(session: AsyncSession, name: str, args: dict) -> Proposal:
    if name == "propose_guest_message":
        if msg := _messages_unavailable(session):
            raise ValueError(msg)
        b = await _booking_by_ref(session, args.get("booking_ref"))
        if b.channel_kind not in (ChannelKind.airbnb, ChannelKind.booking):
            raise ValueError("Solo se puede escribir a huéspedes de reservas de Airbnb o Booking.com.")
        text = str(args.get("text") or "").strip()
        if not text:
            raise ValueError("el mensaje está vacío")
        if len(text) > messages_service.MAX_TEXT - 120:
            raise ValueError(f"el mensaje supera {messages_service.MAX_TEXT - 120} caracteres")
        with_link = bool(args.get("include_registration_link"))
        if with_link:
            reg = await registration_service.for_booking(session, b.id)
            if reg is not None and not registration_service.link_open(b, reg, local_today()):
                raise ValueError("el registro de esa reserva ya está cerrado (TRA enviada o estancia terminada)")
        pinned = {"booking_ref": b.external_ref, "text": text, "include_registration_link": with_link}
        summary = (
            f"Propongo enviar este mensaje al huésped de la reserva de {_channel(b)} "
            f"del {b.check_in.isoformat()} al {b.check_out.isoformat()}:\n\n«{text}»\n\n"
            + ("Al final irá el enlace de registro del huésped. " if with_link else "")
            + "¿Lo envío?"
        )
        preview = {"kind": "guest_message", "channel": b.channel_kind.value,
                   "check_in": b.check_in.isoformat(), "text": text, "registration_link": with_link}
        return Proposal(name, pinned, preview, None, summary, False)

    if name == "propose_registration_link":
        b = await _booking_by_id(session, args.get("booking_id"))
        reg = await registration_service.for_booking(session, b.id)
        if reg is not None and not registration_service.link_open(b, reg, local_today()):
            raise ValueError("el registro de esa reserva ya está cerrado (TRA enviada o estancia terminada)")
        summary = (
            f"Propongo {'dejar listo' if reg else 'crear'} el enlace de registro de la reserva de "
            f"{_channel(b)} del {b.check_in.isoformat()} al {b.check_out.isoformat()}. ¿Confirmas?"
        )
        return Proposal(name, {"booking_id": b.id}, {"kind": "registration_link"}, None, summary, False)

    if name == "propose_profitability_settings":
        from app.agent.tools import ensure_unit

        unit = await ensure_unit(session, args.get("unit_type_id"))
        fields = ("reference_rent", "fixed_costs", "cleaning_per_stay")
        labels = {"reference_rent": "arriendo de referencia", "fixed_costs": "costos fijos mensuales",
                  "cleaning_per_stay": "limpieza por estadía"}
        new = {f: _amount(args.get(f), f) for f in fields if args.get(f) is not None}
        if not new:
            raise ValueError("indica al menos un valor: reference_rent, fixed_costs o cleaning_per_stay")
        cur = await profitability_service.get_settings(session, unit.id)
        old = {f: getattr(cur, f) if cur else None for f in fields}
        changes = [f"{labels[f]}: {_fmt(old[f])} → {_fmt(v)}" for f, v in new.items()]
        pinned = {"unit_type_id": unit.id, **{f: str(v) for f, v in new.items()}}
        summary = f"Propongo actualizar la rentabilidad de {unit.name}: " + "; ".join(changes) + ". ¿Confirmas?"
        return Proposal(name, pinned, {"kind": "profitability", "changes": changes}, None, summary, False)

    if name == "propose_min_stay":
        return await _min_stay_proposal(session, args)

    if name == "propose_host_fact":
        text = host_fact_service.clean(args.get("text"))
        if args.get("fact_id") is not None:
            fact = await host_fact_service.get(session, args.get("fact_id"))
            summary = f"Propongo cambiar en tu memoria «{fact.text}» por «{text}». ¿Confirmas?"
            pinned = {"text": text, "fact_id": fact.id}
            preview = {"kind": "host_fact", "action": "update", "old": fact.text, "text": text}
        else:
            summary = (f"Propongo recordar para responder a tus huéspedes: «{text}». "
                       "Lo verás en Ajustes → Memoria para responder. ¿Confirmas?")
            pinned = {"text": text}
            preview = {"kind": "host_fact", "action": "create", "text": text}
        return Proposal(name, pinned, preview, None, summary, False)

    if name == "propose_forget_host_fact":
        fact = await host_fact_service.get(session, args.get("fact_id"))
        summary = f"Propongo olvidar de tu memoria: «{fact.text}». ¿Confirmas?"
        preview = {"kind": "host_fact", "action": "delete", "text": fact.text}
        return Proposal(name, {"fact_id": fact.id}, preview, None, summary, False)

    raise ValueError(f"herramienta desconocida: {name}")


def _iso(value: Any, field: str):
    from datetime import date

    try:
        return date.fromisoformat(str(value))
    except ValueError:
        raise ValueError(f"{field} debe ser una fecha YYYY-MM-DD") from None


async def _min_stay_proposal(session: AsyncSession, args: dict) -> Proposal:
    from app.agent.tools import ensure_unit

    unit = await ensure_unit(session, args.get("unit_type_id"))
    nights = min_stay_service._nights(args.get("nights"))
    noun = "noche" if nights == 1 else "noches"
    today = local_today()
    info = await min_stay_service.overview(session, unit.id, today, days=365)
    df, dt = args.get("date_from"), args.get("date_to") or args.get("date_from")
    if df:
        start, end = min_stay_service.check_range(_iso(df, "date_from"), _iso(dt, "date_to"), today)
        pinned = {"unit_type_id": unit.id, "nights": nights, "date_from": start.isoformat(),
                  "date_to": end.isoformat()}
        span = f"el {start.isoformat()}" if start == end else f"del {start.isoformat()} al {end.isoformat()}"
        summary = (f"Propongo que en {unit.name} la estadía mínima {span} sea de {nights} {noun} en Booking.com y Airbnb"
                   + (f" (el mínimo por defecto es {info['default']})" if info["default"] else "")
                   + ". ¿Confirmas?")
        preview = {"kind": "min_stay", "scope": "dates", "nights": nights,
                   "date_from": start.isoformat(), "date_to": end.isoformat()}
    else:
        pinned = {"unit_type_id": unit.id, "nights": nights}
        kept = len(info["exceptions"])
        summary = (f"Propongo que la estadía mínima por defecto de {unit.name} sea de {nights} {noun}"
                   + (f" (hoy es {info['default']})" if info["default"] else "")
                   + (f". Mantengo {kept} rango(s) de fechas con un mínimo distinto" if kept else "")
                   + ". Se aplica en Booking.com y Airbnb. ¿Confirmas?")
        preview = {"kind": "min_stay", "scope": "default", "nights": nights, "previous": info["default"]}
    return Proposal("propose_min_stay", pinned, preview, None, summary, False)


def _channel(b: Booking) -> str:
    return {"airbnb": "Airbnb", "booking": "Booking.com"}.get(b.channel_kind.value, "venta directa")


async def apply_proposal(session: AsyncSession, tool: str, args: dict) -> ApplyOutcome:
    """Un fallo al aplicar (reserva que ya no existe, canal caído…) no rompe el turno: vuelve
    como `failed` con un texto para el anfitrión y la propuesta queda cancelada."""
    try:
        return await _apply(session, tool, args)
    except (LookupError, ValueError) as exc:
        return ApplyOutcome("failed", f"No pude hacerlo: {exc}")
    except ChannelError:
        return ApplyOutcome("failed", "No pude hacerlo: el channel manager no respondió. Intenta en unos minutos.")


async def _apply(session: AsyncSession, tool: str, args: dict) -> ApplyOutcome:
    if tool == "propose_guest_message":
        if msg := _messages_unavailable(session):
            raise ValueError(msg)
        b = await _booking_by_ref(session, args["booking_ref"])
        text = args["text"]
        if args.get("include_registration_link"):
            reg = await registration_service.ensure(session, b.id)
            if not registration_service.link_open(b, reg, local_today()):
                return ApplyOutcome("applied", "No lo envié: el registro de esa reserva ya está cerrado.")
            text = f"{text}\n\n{_checkin_url(reg.token)}"
        await _with_messages(session, lambda a: messages_service.send(session, a, b.external_ref, text))
        return ApplyOutcome("applied", "Listo: envié el mensaje al huésped.", f"message:{b.id}")

    if tool == "propose_registration_link":
        b = await _booking_by_id(session, args["booking_id"])
        reg = await registration_service.ensure(session, b.id)
        if not registration_service.link_open(b, reg, local_today()):
            return ApplyOutcome("applied", "No hizo falta: el registro de esa reserva ya está cerrado.")
        return ApplyOutcome(
            "applied",
            "Listo: el enlace de registro está creado. Lo copias en Registro, o pídeme que se lo "
            "envíe al huésped por mensaje.",
            f"registration:{b.id}",
        )

    if tool == "propose_profitability_settings":
        from app.agent.tools import ensure_unit

        unit = await ensure_unit(session, args["unit_type_id"])
        cur = await profitability_service.get_settings(session, unit.id)
        merged = {
            f: Decimal(args[f]) if f in args else (getattr(cur, f) if cur else None)
            for f in ("reference_rent", "fixed_costs", "cleaning_per_stay")
        }
        await profitability_service.save_settings(session, unit.id, **merged)
        return ApplyOutcome("applied", "Listo: actualicé los valores de Rentabilidad.", f"finance:{unit.id}")

    if tool == "propose_min_stay":
        from app.agent.tools import ensure_unit

        unit = await ensure_unit(session, args["unit_type_id"])
        adapter = get_adapter(session)
        try:
            if args.get("date_from"):
                res = await min_stay_service.apply_range(
                    session, adapter, unit_type_id=unit.id, date_from=_iso(args["date_from"], "date_from"),
                    date_to=_iso(args["date_to"], "date_to"), nights=args["nights"],
                    today=local_today(), origin="chat",
                )
                done = f"Listo: estadía mínima de {res['nights']} noche(s) del {res['from']} al {res['to']}."
            else:
                res = await min_stay_service.apply_default(
                    session, adapter, unit_type_id=unit.id, nights=args["nights"],
                    today=local_today(), origin="chat",
                )
                done = f"Listo: la estadía mínima por defecto ahora es de {res['nights']} noche(s)."
        finally:
            await adapter.aclose()
        if is_manual(session):
            done += " Tu cuenta está sin channel manager: cámbialo también en cada plataforma."
        elif not res["verified"]:
            done += " Ojo: el channel manager no lo confirmó del todo al releer; revisa en unos minutos."
        return ApplyOutcome("applied", done, f"min_stay:{unit.id}")

    if tool == "propose_host_fact":
        if args.get("fact_id") is not None:
            fact = await host_fact_service.update(session, args["fact_id"], args["text"])
            return ApplyOutcome("applied", "Listo: actualicé ese dato en tu memoria.", f"host_fact:{fact.id}")
        fact = await host_fact_service.create(session, args["text"])
        return ApplyOutcome("applied", "Listo: lo recordaré al sugerir respuestas a tus huéspedes.",
                            f"host_fact:{fact.id}")

    if tool == "propose_forget_host_fact":
        await host_fact_service.delete(session, args["fact_id"])
        return ApplyOutcome("applied", "Listo: borré ese dato de tu memoria.", f"host_fact:{args['fact_id']}")

    raise ValueError(f"herramienta desconocida: {tool}")
