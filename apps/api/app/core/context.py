"""Contexto de cada petición (feature 026): cuenta y usuario, derivados SOLO de la sesión.

La cuenta nunca sale de un parámetro del navegador ni del agente (principio VI).
`require_ctx` fija la cuenta en la sesión de base de datos de la petición, y el filtro
automático de `app/db/tenancy.py` hace el resto.
"""

from __future__ import annotations

from dataclasses import dataclass

import json

from fastapi import Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_session
from app.db.tenancy import set_tenant
from app.models.account import FIRST_ACCOUNT_ID


class TermsRequired(Exception):
    """Falta aceptar la versión vigente de los documentos legales → 403 `terms_required`."""


@dataclass(frozen=True)
class RequestContext:
    account_id: int
    user_id: int | None = None
    is_platform_admin: bool = False
    session_kind: str | None = None  # "web" | "app" (sesiones de usuario)


def bearer_token(request: Request) -> str | None:
    auth = request.headers.get("authorization") or ""
    return auth[7:].strip() or None if auth.lower().startswith("bearer ") else None


async def current_identity(
    request: Request, session: AsyncSession = Depends(get_session)
) -> RequestContext:
    """Quién hace la petición, SOLO desde su sesión. Las pruebas de aislamiento sustituyen
    únicamente esta pieza."""
    from app.services import auth_service

    token = bearer_token(request)
    if token:
        resolved = await auth_service.resolve_session(session, token)
        if resolved is None:
            raise HTTPException(status_code=401, detail="Sesión no válida")
        return RequestContext(
            account_id=resolved.account_id,
            user_id=resolved.user.id,
            is_platform_admin=resolved.user.is_platform_admin,
            session_kind=resolved.kind,
        )
    if settings.auth_mode == "legacy":
        # Transición: la web antigua (contraseña compartida) no envía sesión → cuenta nº 1.
        return RequestContext(account_id=FIRST_ACCOUNT_ID, is_platform_admin=True)
    raise HTTPException(status_code=401, detail="Sesión no válida")


async def require_ctx(
    request: Request,
    session: AsyncSession = Depends(get_session),
    ctx: RequestContext = Depends(current_identity),
) -> RequestContext:
    """Fija la cuenta de la petición en la sesión de base de datos (filtro automático)."""
    set_tenant(session, ctx.account_id, ctx.user_id)
    request.state.ctx = ctx
    await _load_channel_mode(session, ctx)
    await _ensure_terms(request, session, ctx)
    await _ensure_unit_param(request, session)
    return ctx


async def _load_channel_mode(session: AsyncSession, ctx: RequestContext) -> None:
    """Modo de canal de la cuenta (feature 029) para elegir el adaptador sin otra consulta.

    Sin usuario (modo `legacy`, cuenta nº 1 del host) la cuenta siempre está conectada.
    """
    from app.channels.factory import load_provider, set_channel_mode
    from app.models.account import Account

    if ctx.user_id is None:
        try:
            await load_provider(session)
        except OSError:  # base caída: `/status` debe poder decirlo en vez de fallar
            pass
        set_channel_mode(session, None)
        return
    await load_provider(session)  # feature 064
    acc = await session.get(Account, ctx.account_id)
    set_channel_mode(session, acc.channel_mode if acc else None)


async def _ensure_terms(request: Request, session: AsyncSession, ctx: RequestContext) -> None:
    """Sin aceptar la versión vigente de los Términos y la Privacidad, la app no responde
    (feature 028). Se impone aquí, en el servidor, para la web y la app por igual."""
    from app.core.legal import TERMS_EXEMPT_PATHS
    from app.services.auth_service import has_accepted

    if ctx.user_id is None or request.url.path in TERMS_EXEMPT_PATHS:
        return
    if not await has_accepted(session, ctx.user_id):
        raise TermsRequired()


async def _ensure_unit_param(request: Request, session: AsyncSession) -> None:
    """`unit_type_id` (query o cuerpo JSON) de otra cuenta → 404, igual que uno inexistente.

    Defensa uniforme para ~40 rutas: el filtro por cuenta ya impide leer o escribir datos
    ajenos; esto da además la respuesta honesta "no existe" antes de tocar servicios.
    """
    from app.models.property import UnitType

    raw = request.query_params.get("unit_type_id")
    if raw is None and request.method in ("POST", "PUT", "PATCH"):
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                body = json.loads(await request.body() or b"{}")
            except ValueError:
                body = None
            if isinstance(body, dict):
                raw = body.get("unit_type_id")
    if raw is None:
        return
    try:
        uid = int(raw)
    except (TypeError, ValueError):
        return  # la validación de la ruta responde 422
    if await session.get(UnitType, uid) is None:
        raise HTTPException(status_code=404, detail="Unidad no encontrada")


async def require_platform_admin(ctx: RequestContext = Depends(require_ctx)) -> RequestContext:
    if not ctx.is_platform_admin:
        raise HTTPException(status_code=403, detail="Solo el administrador de la plataforma")
    return ctx
