"""Asistente «Conectar Beds24» (feature 044, #150).

Pasos: canjear el código de invitación y validar → elegir propiedades y habitaciones →
importar (reutiliza `POST /sync/import`). El token nunca sale del servidor ni va a logs.
"""

import logging
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.factory import (
    PROVIDER_NAMES,
    PROVIDER_SECRETS,
    get_adapter,
    is_manual,
    provider_of,
)
from app.channels.hostex_demo import SCENARIOS
from app.core.config import settings
from app.core.context import RequestContext, require_ctx, require_platform_admin
from app.db.cross_account import property_taken_elsewhere
from app.db.tenancy import current_account_id
from app.db.session import get_session
from app.models.enums import Provider
from app.services import connection_service, hostex_service, secret_service, sync_service

router = APIRouter()
log = logging.getLogger(__name__)

_UNAVAILABLE = "Beds24 no respondió (servicio no disponible o error de red). Intenta en unos minutos."


async def _require_owner(session: AsyncSession, ctx: RequestContext) -> None:
    """Solo el dueño de la cuenta conecta o cambia la selección (modo sin usuarios: el host)."""
    if ctx.user_id is None:
        return
    from app.models.auth import Membership

    role = (
        await session.execute(
            select(Membership.role).where(Membership.user_id == ctx.user_id,
                                          Membership.account_id == ctx.account_id)
        )
    ).scalar_one_or_none()
    if role != "owner":
        raise HTTPException(status_code=403, detail="Solo el dueño de la cuenta puede conectar Beds24")


def _require_beds24(session: AsyncSession) -> None:
    """El asistente es de Beds24: en una cuenta con otro Channel Manager cambiaría su conexión."""
    if provider_of(session) != Provider.beds24.value:
        raise HTTPException(
            status_code=409,
            detail=f"Esta cuenta está conectada con {PROVIDER_NAMES[provider_of(session)]}.",
        )


async def _rooms(session: AsyncSession) -> dict:
    """Propiedades y habitaciones de la cuenta de Beds24, con lo elegido y lo que es de otra
    cuenta (deshabilitado). Una llamada a Beds24. En modo sin conexión trae además los
    apartamentos manuales para asociarlos (entrega 2)."""
    adapter = _adapter(session)
    try:
        props = await adapter.get_properties()
    finally:
        await adapter.aclose()
    selected = await connection_service.selected_rooms(session)
    out = []
    for p in props:
        taken = await property_taken_elsewhere(session, "beds24", str(p.external_id))
        out.append({
            "id": str(p.external_id), "name": p.name, "currency": p.currency,
            "taken": taken,
            "rooms": [{"id": str(r.external_id), "name": r.name, "units": r.units_count,
                       "selected": not taken and (selected is None or str(r.external_id) in selected)}
                      for r in p.rooms],
        })
    manual = await connection_service.manual_units(session) if is_manual(session) else []
    return {"properties": out, "all": selected is None, "manual_units": manual}


def _adapter(session: AsyncSession):
    """El de Beds24 aunque la cuenta siga en modo sin conexión (el asistente necesita leerlo)."""
    return connection_service.beds24_adapter(session) if is_manual(session) else get_adapter(session)


@router.get("")
async def connection_status(session: AsyncSession = Depends(get_session)):
    conn = await connection_service.get(session)
    await session.commit()
    has_token = bool(secret_service.get_secret(PROVIDER_SECRETS[provider_of(session)],
                                               current_account_id(session)))
    return {
        "mode": "manual" if is_manual(session) else "connected",
        "provider": provider_of(session),
        "sandbox": settings.sandbox,
        "has_token": has_token or settings.sandbox,
        "selected_rooms": conn.selected_rooms,
        **connection_service.health(conn),
    }


class RedeemIn(BaseModel):
    code: str = Field(min_length=1, max_length=400)


@router.post("/beds24/redeem")
async def redeem(req: RedeemIn, session: AsyncSession = Depends(get_session),
                 ctx: RequestContext = Depends(require_ctx)):
    """Paso 2: canjea el código, prueba la conexión y devuelve las propiedades para elegir."""
    from app.channels.beds24_v2 import exchange_invite_code
    from app.channels.errors import AuthError, ChannelError

    await _require_owner(session, ctx)
    _require_beds24(session)
    code = req.code.strip()
    if not code:
        raise HTTPException(status_code=422, detail="El código no puede estar vacío")
    if not settings.sandbox:  # en pruebas el canal es simulado: no se canjea nada real
        try:
            token = await exchange_invite_code(code, base_url=settings.beds24_v2_base_url)
        except AuthError:
            raise HTTPException(
                status_code=422,
                detail="Beds24 rechazó el código (¿vencido o ya usado?). Genera uno nuevo.",
            ) from None
        except ChannelError:
            raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
        await secret_service.set_secret(session, "beds24_refresh_token", token)
        await session.commit()
    adapter = _adapter(session)
    try:
        conn = await sync_service.test_connection(session, adapter)
    finally:
        await adapter.aclose()
    if conn.status.value != "connected":
        await session.commit()
        raise HTTPException(
            status_code=422,
            detail="El código se canjeó, pero Beds24 no deja leer las propiedades. Revisa que el "
                   "código tenga los permisos de lectura de properties, bookings e inventory.",
        )
    await connection_service.record_ok(session, conn.account_label)
    await session.commit()
    try:
        return {"ok": True, "account": conn.account_label, **(await _rooms(session))}
    except AuthError:
        raise HTTPException(status_code=422, detail="Beds24 rechazó el acceso al leer las propiedades.") from None
    except ChannelError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None


@router.get("/beds24/rooms")
async def rooms(session: AsyncSession = Depends(get_session)):
    from app.channels.errors import AuthError, ChannelError

    _require_beds24(session)
    try:
        return await _rooms(session)
    except AuthError:
        raise HTTPException(status_code=422, detail="Beds24 rechazó el acceso: reconecta con un código nuevo.") from None
    except ChannelError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None


class SelectionIn(BaseModel):
    room_ids: list[str] | None = Field(default=None, max_length=500)  # None = todas


@router.put("/beds24/selection")
async def save_selection(req: SelectionIn, session: AsyncSession = Depends(get_session),
                         ctx: RequestContext = Depends(require_ctx)):
    """Paso 3: qué habitaciones sincroniza la cuenta. La importación (paso 4) es `/sync/import`."""
    await _require_owner(session, ctx)
    _require_beds24(session)
    if req.room_ids is not None and not req.room_ids:
        raise HTTPException(status_code=422, detail="Elige al menos una habitación")
    await connection_service.set_selection(session, req.room_ids)
    await session.commit()
    return {"selected_rooms": req.room_ids}


class LinkIn(BaseModel):
    room_ids: list[str] = Field(min_length=1, max_length=500)
    links: dict[int, str] = Field(default_factory=dict, max_length=50)  # unidad manual → habitación


@router.put("/beds24/link")
async def link_manual(req: LinkIn, session: AsyncSession = Depends(get_session),
                      ctx: RequestContext = Depends(require_ctx)):
    """Entrega 2: de «sin conexión» a Beds24. Guarda la selección, asocia cada apartamento
    manual con su habitación y pasa la cuenta a conectada. Luego el asistente importa con
    `/sync/import`, que además quita las reservas duplicadas de iCal."""
    from app.channels.errors import AuthError, ChannelError

    await _require_owner(session, ctx)
    _require_beds24(session)
    if not is_manual(session):
        raise HTTPException(status_code=409, detail="La cuenta ya está conectada a Beds24.")
    if any(r not in req.room_ids for r in req.links.values()):
        raise HTTPException(status_code=422, detail="Solo puedes asociar habitaciones que elegiste.")
    adapter = connection_service.beds24_adapter(session)
    try:
        props = await adapter.get_properties()
    except AuthError:
        raise HTTPException(status_code=422, detail="Beds24 rechazó el acceso: reconecta con un código nuevo.") from None
    except ChannelError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
    finally:
        await adapter.aclose()
    try:
        out = await connection_service.switch_from_manual(session, req.links, props)
    except connection_service.SwitchError as exc:
        await session.rollback()
        raise HTTPException(status_code=422, detail=str(exc)) from None
    all_ids = {str(r.external_id) for p in props for r in p.rooms}
    await connection_service.set_selection(
        session, None if set(req.room_ids) >= all_ids else req.room_ids
    )
    await session.commit()
    return {**out, "mode": "connected"}


# --------- comprobar Hostex (feature 063): solo lectura y solo el administrador ---------


@router.get("/hostex", dependencies=[Depends(require_platform_admin)])
async def hostex_status(session: AsyncSession = Depends(get_session)):
    token = secret_service.get_secret(hostex_service.SECRET, current_account_id(session))
    return {"sandbox": settings.sandbox, "has_token": bool(token)}


class HostexDemoWriteIn(BaseModel):
    action: Literal["price", "min_stay", "block", "open"]
    price: Decimal | None = Field(default=None, gt=0, le=100_000_000)
    nights: int | None = Field(default=None, ge=1, le=30)
    date_from: date
    date_to: date
    scenario: str = Field(default="ok", max_length=20)

    @model_validator(mode="after")
    def _complete(self):
        if self.scenario not in SCENARIOS[self.action]:
            raise ValueError("ese caso no existe para este cambio")
        if (self.action == "price" and self.price is None) or (
                self.action == "min_stay" and self.nights is None):
            raise ValueError("falta el valor que se va a enviar")
        return self


@router.post("/hostex/demo-write", dependencies=[Depends(require_platform_admin)])
async def hostex_demo_write(req: HostexDemoWriteIn):
    """Features 065 y 066: probar los envíos a Hostex con datos de ejemplo. Fuera del ambiente de
    pruebas no existe: StayLever todavía no escribe en Hostex."""
    if not settings.sandbox:
        raise HTTPException(status_code=404, detail="Not Found")
    if req.date_from < date.today() or not 0 <= (req.date_to - req.date_from).days < 60:
        raise HTTPException(
            status_code=422, detail="Elige entre 1 y 60 noches, desde hoy en adelante")
    return await hostex_service.demo_write(req.action, req.date_from, req.date_to, req.scenario,
                                           price=req.price, nights=req.nights)


@router.post("/hostex/demo-switch", dependencies=[Depends(require_platform_admin)])
async def hostex_demo_switch(session: AsyncSession = Depends(get_session)):
    """Feature 067: qué pasaría con las reservas al cambiar a Hostex, con un apartamento inventado.
    No guarda nada. Fuera del ambiente de pruebas no existe."""
    if not settings.sandbox:
        raise HTTPException(status_code=404, detail="Not Found")
    return await hostex_service.demo_switch(session)


class HostexCheckIn(BaseModel):
    token: str | None = Field(default=None, max_length=400)  # None = la ya guardada


@router.post("/hostex/check", dependencies=[Depends(require_platform_admin)])
async def hostex_check(req: HostexCheckIn, session: AsyncSession = Depends(get_session)):
    """Lee Hostex y resume lo que StayLever recibiría. La cuenta sigue con su conexión actual.
    La clave nueva se guarda solo si Hostex la acepta, y nunca en el ambiente de pruebas."""
    from app.channels.errors import (
        AuthError,
        ChannelError,
        PlanRequired,
        RateLimited,
        RequestRejected,
    )

    token = (req.token or "").strip() or None
    if token and not (token.isascii() and token.isprintable() and " " not in token):
        raise HTTPException(status_code=422, detail="Esa clave no tiene el formato de Hostex. Cópiala de nuevo.")
    stored = secret_service.get_secret(hostex_service.SECRET, current_account_id(session))
    if not (token or stored or settings.sandbox):
        raise HTTPException(status_code=422, detail="Pega la clave de Hostex")
    cm = hostex_service.adapter(session, token)
    try:
        report = await hostex_service.check(cm)
    except AuthError:
        raise HTTPException(
            status_code=422, detail="Hostex rechazó la clave (¿vencida o borrada?). Crea una nueva.",
        ) from None
    except PlanRequired:
        raise HTTPException(
            status_code=422,
            detail="Hostex dice que el plan está vencido o no incluye la API. Revísalo en Hostex.",
        ) from None
    except RateLimited:
        raise HTTPException(
            status_code=429, detail="Hostex está limitando las consultas. Intenta en unos minutos.",
        ) from None
    except RequestRejected as exc:  # mensaje propio: código y referencia, sin la respuesta
        raise HTTPException(status_code=502, detail=str(exc)) from None
    except ChannelError:
        raise HTTPException(
            status_code=503, detail="Hostex no respondió. Intenta en unos minutos.",
        ) from None
    except (AttributeError, KeyError, TypeError, ValueError) as exc:
        # La respuesta no tiene la forma documentada. Solo el tipo: trae datos de huéspedes.
        log.warning("hostex: respuesta con forma inesperada (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=502, detail="Hostex respondió algo que StayLever no entiende todavía.",
        ) from None
    finally:
        await cm.aclose()
    if token and not settings.sandbox:
        await secret_service.set_secret(session, hostex_service.SECRET, token)
        await session.commit()
    return report
