"""Adaptador del Channel Manager de la cuenta del contexto (feature 026).

El adaptador no sabe de cuentas (principio II): recibe la credencial y los ids. Aquí se
resuelven los de la cuenta de la sesión — nunca de otra.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.beds24 import Beds24Adapter
from app.channels.beds24_v2 import Beds24V2Adapter
from app.core.config import settings
from app.db.tenancy import TenantContextMissing, current_account_id
from app.models.account import FIRST_ACCOUNT_ID
from app.models.enums import Provider

REFRESH_TOKEN = "beds24_refresh_token"
#: Clave en `session.info` con el modo de canal de la cuenta (feature 029). La fijan
#: `require_ctx` (peticiones) y el cron (por cuenta) con `set_channel_mode`.
CHANNEL_MODE_KEY = "channel_mode"
MANUAL = "manual"
#: Clave en `session.info` con el Channel Manager de la cuenta (feature 064). Se fija con
#: `load_provider` donde empieza cada trabajo; sin ella vale Beds24, el de siempre.
PROVIDER_KEY = "channel_provider"
HOSTEX_TOKEN = "hostex_access_token"
PROVIDER_NAMES = {Provider.beds24.value: "Beds24", Provider.hostex.value: "Hostex"}
#: Credencial de cada Channel Manager en el almacén cifrado de secretos.
PROVIDER_SECRETS = {Provider.beds24.value: REFRESH_TOKEN, Provider.hostex.value: HOSTEX_TOKEN}


def set_channel_mode(session: AsyncSession, mode: str | None) -> None:
    session.info[CHANNEL_MODE_KEY] = mode or "connected"


def is_manual(session: AsyncSession) -> bool:
    return session.info.get(CHANNEL_MODE_KEY) == MANUAL


async def load_provider(session: AsyncSession) -> str:
    """Lee qué Channel Manager usa la cuenta de la sesión y lo deja a mano para `get_adapter`."""
    from app.models.sync import ChannelManagerConnection

    value = (
        await session.execute(select(ChannelManagerConnection.provider))
    ).scalar_one_or_none()
    session.info[PROVIDER_KEY] = (value or Provider.beds24).value
    return session.info[PROVIDER_KEY]


def provider_of(session: AsyncSession) -> str:
    return session.info.get(PROVIDER_KEY) or Provider.beds24.value


def provider_name(session: AsyncSession) -> str:
    """Nombre para mostrar del Channel Manager de la cuenta."""
    return PROVIDER_NAMES[provider_of(session)]


def _account(session: AsyncSession) -> int:
    account_id = current_account_id(session)
    if account_id is None:
        raise TenantContextMissing("adaptador del canal sin cuenta en el contexto")
    return account_id


def has_credentials(session: AsyncSession) -> bool:
    """¿La cuenta de la sesión tiene credencial del Channel Manager?"""
    from app.services.secret_service import get_secret

    account_id = _account(session)
    if settings.sandbox or is_manual(session):
        # Ambiente de pruebas o cuenta sin conexión: el "canal" es la propia base.
        return True
    if provider_of(session) == Provider.hostex.value:
        return bool(get_secret(HOSTEX_TOKEN, account_id))
    if account_id == FIRST_ACCOUNT_ID and settings.beds24_api_version != "v2":
        return bool(settings.beds24_api_key)
    return bool(get_secret(REFRESH_TOKEN, account_id))


def get_adapter(session: AsyncSession):
    """Adaptador construido por petición: una rotación del token aplica de inmediato."""
    from app.services.secret_service import get_secret

    account_id = _account(session)
    if is_manual(session):
        # Modo sin conexión (feature 029): los cambios quedan en StayLever y el anfitrión los
        # aplica a mano en cada plataforma; nunca se habla con un Channel Manager.
        from app.channels.simulated import ManualChannelAdapter

        return ManualChannelAdapter(session)
    if settings.sandbox:
        # Ambiente de pruebas: jamás se construye un adaptador real (ni con credenciales).
        from app.channels.simulated import SimulatedChannelAdapter

        return SimulatedChannelAdapter(session)
    if provider_of(session) == Provider.hostex.value:
        # Antes que el entorno de la cuenta nº 1, que es de Beds24. Solo lee: el adaptador
        # rechaza toda escritura (feature 063).
        from app.channels.hostex import HostexAdapter

        return HostexAdapter(token=get_secret(HOSTEX_TOKEN, account_id))
    first = account_id == FIRST_ACCOUNT_ID
    # La cuenta nº 1 conserva su configuración de entorno (V1 de solo lectura o V2).
    if first and settings.beds24_api_version != "v2":
        return Beds24Adapter(
            api_key=settings.beds24_api_key,
            prop_key=settings.beds24_prop_key,
            prop_id=settings.beds24_prop_id,
            room_id=settings.beds24_room_id,
            base_url=settings.beds24_base_url,
        )
    # Los roomId de Beds24 son únicos globalmente; propertyId solo es un valor por
    # defecto opcional para precios fijos (la cuenta nº 1 mantiene el suyo).
    return Beds24V2Adapter(
        refresh_token=get_secret(REFRESH_TOKEN, account_id),
        prop_id=settings.beds24_prop_id if first else None,
        room_id=settings.beds24_room_id if first else None,
        base_url=settings.beds24_v2_base_url,
    )
