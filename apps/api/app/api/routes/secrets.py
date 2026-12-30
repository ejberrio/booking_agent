"""Gestión write-only de secretos (feature 017). NINGUNA respuesta contiene valores.

Los mensajes de error son FIJOS (nunca interpolan valores ni excepciones crudas).
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.context import RequestContext, require_ctx
from app.db.session import get_session
from app.db.tenancy import current_account_id
from app.services import secret_service
from app.services.secret_service import PLATFORM, SECRET_NAMES, SecretError, get_secret

router = APIRouter()


class SecretValueRequest(BaseModel):
    value: str


def _allowed(name: str, ctx: RequestContext) -> None:
    """Secretos de plataforma: solo el administrador de plataforma (feature 026)."""
    meta = SECRET_NAMES.get(name)
    restricted = meta is not None and (meta["scope"] == PLATFORM or meta.get("admin_only"))
    if meta is None or (restricted and not ctx.is_platform_admin):
        raise HTTPException(status_code=404, detail="Secreto no gestionable")


async def _one_status(session: AsyncSession, name: str) -> dict:
    for s in await secret_service.status(session):
        if s["name"] == name:
            return s
    raise HTTPException(status_code=404, detail="Secreto no gestionable")


@router.get("")
async def list_secrets(
    session: AsyncSession = Depends(get_session), ctx: RequestContext = Depends(require_ctx)
):
    return {
        "secrets": await secret_service.status(session, include_platform=ctx.is_platform_admin)
    }


@router.get("/audit")
async def audit(
    session: AsyncSession = Depends(get_session), ctx: RequestContext = Depends(require_ctx)
):
    return {
        "entries": await secret_service.list_audit(
            session, include_platform=ctx.is_platform_admin
        )
    }


@router.put("/{name}")
async def set_secret(
    name: str,
    req: SecretValueRequest,
    session: AsyncSession = Depends(get_session),
    ctx: RequestContext = Depends(require_ctx),
):
    _allowed(name, ctx)
    if settings.sandbox and name == "hostex_access_token":
        raise HTTPException(
            status_code=409, detail="Ambiente de pruebas: no guardes aquí la clave real de Hostex"
        )
    try:
        await secret_service.set_secret(session, name, req.value)
        await session.commit()
        return await _one_status(session, name)
    except LookupError:
        raise HTTPException(status_code=404, detail="Secreto no gestionable") from None
    except SecretError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


class InviteCodeRequest(BaseModel):
    code: str


@router.post("/beds24_refresh_token/invite")
async def redeem_beds24_invite(
    req: InviteCodeRequest, session: AsyncSession = Depends(get_session)
):
    """Canjea un código de invitación de Beds24 y guarda el refresh token resultante.

    El host solo pega el código (Beds24 → Settings → Marketplace → API → Generate invite code);
    el token nunca sale del servidor.
    """
    from app.channels.beds24_v2 import exchange_invite_code
    from app.channels.errors import AuthError, ChannelError

    if settings.sandbox:
        raise HTTPException(
            status_code=409, detail="Ambiente de pruebas: el canal es simulado, no se conecta Beds24"
        )
    if not req.code.strip():
        raise HTTPException(status_code=422, detail="El código no puede estar vacío")
    try:
        token = await exchange_invite_code(req.code, base_url=settings.beds24_v2_base_url)
    except AuthError:
        raise HTTPException(
            status_code=422,
            detail="Beds24 rechazó el código (¿vencido o ya usado?). Genera uno nuevo.",
        ) from None
    except ChannelError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
    await secret_service.set_secret(session, "beds24_refresh_token", token)
    await session.commit()
    return await _one_status(session, "beds24_refresh_token")


@router.delete("/{name}")
async def delete_secret(
    name: str,
    session: AsyncSession = Depends(get_session),
    ctx: RequestContext = Depends(require_ctx),
):
    _allowed(name, ctx)
    try:
        await secret_service.delete_secret(session, name)
        await session.commit()
        return await _one_status(session, name)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None


# --------- probar por servicio (solo lectura; detail categorizado y FIJO) ---------

_OK = "conexión OK"
_BAD_CREDENTIAL = "credencial rechazada por el proveedor"
_UNAVAILABLE = "servicio no disponible o error de red"


async def _test_llm(name: str) -> dict:
    api_key = get_secret(name)
    if not api_key:
        return {"ok": False, "detail": "sin credencial configurada"}
    import litellm

    # Petición mínima con un modelo barato del proveedor correspondiente.
    from app.llm.client import reasoning_kwargs

    openai = name != "anthropic_api_key"
    model = f"openai/{settings.llm_model}" if openai else "anthropic/claude-haiku-4-5-20251001"
    # Los modelos nuevos de OpenAI (gpt-5.x / gpt-6) rechazan `max_tokens`: exigen
    # `max_completion_tokens`, que también aceptan los clásicos (gpt-4o).
    limit = {"max_completion_tokens": 16} if openai else {"max_tokens": 16}
    try:
        await litellm.acompletion(
            model=model,
            messages=[{"role": "user", "content": "ping"}],
            api_key=api_key,
            **limit,
            **(reasoning_kwargs() if openai else {}),
        )
        return {"ok": True, "detail": _OK}
    except Exception as exc:  # mensajes categorizados, jamás la excepción cruda
        text = type(exc).__name__.lower()
        if "auth" in text or "permission" in text:
            return {"ok": False, "detail": _BAD_CREDENTIAL}
        return {"ok": False, "detail": _UNAVAILABLE}


async def _test_search() -> dict:
    from app.search.tavily import TavilyProvider

    api_key = get_secret("search_api_key")
    if not api_key:
        return {"ok": False, "detail": "sin credencial configurada"}
    provider = TavilyProvider(api_key=api_key)
    try:
        results = await provider.search("ping", max_results=1)
        if results:
            return {"ok": True, "detail": _OK}
        return {"ok": False, "detail": _BAD_CREDENTIAL}
    except Exception:
        return {"ok": False, "detail": _UNAVAILABLE}
    finally:
        await provider.aclose()


async def _test_beds24(session: AsyncSession) -> dict:
    from app.api.routes.sync import get_adapter
    from app.channels.errors import AuthError
    from app.channels.factory import provider_of
    from app.models.enums import Provider
    from app.services import connection_service

    # Feature 064: se prueba la clave de Beds24, aunque la cuenta use otro Channel Manager.
    beds24 = provider_of(session) == Provider.beds24.value
    adapter = get_adapter(session) if beds24 else connection_service.beds24_adapter(session)
    try:
        info = await adapter.test_connection()
        if info.ok:
            n = len(info.properties or [])
            return {"ok": True, "detail": f"{_OK} ({n} propiedad{'es' if n != 1 else ''})"}
        return {"ok": False, "detail": _BAD_CREDENTIAL}
    except AuthError:
        return {
            "ok": False,
            "detail": "Beds24 rechazó el token: genera un código de invitación y usa Canjear",
        }
    except Exception:
        return {"ok": False, "detail": _UNAVAILABLE}
    finally:
        await adapter.aclose()


async def _test_hostex(session: AsyncSession) -> dict:
    from app.channels.errors import AuthError, PlanRequired
    from app.services import hostex_service

    if not settings.sandbox and not get_secret(
        hostex_service.SECRET, current_account_id(session)
    ):
        return {"ok": False, "detail": "sin credencial configurada"}
    cm = hostex_service.adapter(session)
    try:
        n = len(await cm.get_properties())
        return {"ok": True, "detail": f"{_OK} ({n} propiedad{'es' if n != 1 else ''})"}
    except AuthError:
        return {"ok": False, "detail": _BAD_CREDENTIAL}
    except PlanRequired:
        return {"ok": False, "detail": "el plan de Hostex está vencido o no incluye la API"}
    except Exception:  # mensaje fijo, nunca la excepción cruda
        return {"ok": False, "detail": _UNAVAILABLE}
    finally:
        await cm.aclose()


async def _test_push() -> dict:
    """Credencial de Firebase: se prueba obteniendo un token de acceso (no envía avisos)."""
    from app.push.fcm import FcmConfigError, FcmSender
    from app.services.push_service import SECRET

    try:
        sender = FcmSender(get_secret(SECRET))
    except FcmConfigError as exc:
        return {"ok": False, "detail": str(exc)}
    try:
        await sender.check()
        return {"ok": True, "detail": f"Firebase OK (proyecto {sender.info['project_id']})"}
    except FcmConfigError as exc:
        return {"ok": False, "detail": str(exc)}
    except Exception as exc:  # noqa: BLE001 — solo el tipo, nunca el mensaje
        return {"ok": False, "detail": f"Firebase no respondió ({type(exc).__name__})"}
    finally:
        await sender.aclose()


async def _test_webhook(session: AsyncSession) -> dict:
    """La clave de avisos no se "prueba" contra un proveedor: se informa su actividad."""
    from app.services import webhook_service

    st = await webhook_service.status(session)
    if not st["configured"]:
        return {"ok": False, "detail": "sin configurar"}
    if st["last_accepted_at"]:
        return {"ok": True, "detail": f"último aviso: {st['last_accepted_at'][:16].replace('T', ' ')} UTC"}
    return {"ok": True, "detail": "clave guardada; sin avisos aún"}


@router.post("/{name}/test")
async def test_secret(
    name: str,
    session: AsyncSession = Depends(get_session),
    ctx: RequestContext = Depends(require_ctx),
):
    _allowed(name, ctx)
    kind = SECRET_NAMES[name]["test"]
    if kind == "llm":
        return await _test_llm(name)
    if kind == "search":
        return await _test_search()
    if kind == "webhook":
        return await _test_webhook(session)
    if kind == "push":
        return await _test_push()
    if kind == "beds24":
        return await _test_beds24(session)
    if kind == "hostex":
        return await _test_hostex(session)
    return {"ok": True, "detail": "sin prueba automática"}
