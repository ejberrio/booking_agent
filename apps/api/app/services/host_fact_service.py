"""Memoria del anfitrión para responder a huéspedes (feature 054).

Datos fijos que el anfitrión enseña una vez ("el check-in es desde las 3 pm", "no se aceptan
mascotas") y que usan las sugerencias de respuesta y el chat. Van a la IA, así que se rechazan
claves, correos, teléfonos, enlaces y números largos: la sugerencia deja un espacio como
[clave wifi] para que el anfitrión lo complete.
"""

from __future__ import annotations

import re

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.host_fact import HostFact

MAX_FACTS = 40
MAX_LEN = 300
MIN_LEN = 3


class HostFactError(ValueError):
    """Mensaje legible para el anfitrión."""


_SECRET_WORD = re.compile(
    r"\b(clave|contrase[ñn]a|password|passcode|pass|pin|c[oó]digo|code|senha|key)\b", re.I
)
_SECRET_VALUE = re.compile(r"(?:[:=]\s*\S{3,})|\b(?=\S*\d)[\w#*@$!-]{4,}\b")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
_URL = re.compile(r"(https?://|www\.)\S+", re.I)
_PHONE = re.compile(r"(?<!\w)\+?\d[\d\s().-]{6,}\d(?!\w)")
_LONGNUM = re.compile(r"\b\d{6,}\b")


def clean(text: object) -> str:
    t = " ".join(str(text or "").split())
    if len(t) < MIN_LEN:
        raise HostFactError("Escribe el dato que quieres que recuerde.")
    if len(t) > MAX_LEN:
        raise HostFactError(f"Máximo {MAX_LEN} caracteres por dato.")
    if _SECRET_WORD.search(t) and _SECRET_VALUE.search(t):
        raise HostFactError(
            "No guardo claves ni códigos de acceso: la IA los recibiría. La sugerencia dejará un "
            "espacio como [clave wifi] para que lo completes tú."
        )
    if _EMAIL.search(t) or _URL.search(t) or _PHONE.search(t) or _LONGNUM.search(t):
        raise HostFactError(
            "No guardo correos, enlaces, teléfonos ni números largos: la IA no debe recibirlos. "
            "La sugerencia dejará un espacio para que los completes tú."
        )
    return t


async def list_facts(session: AsyncSession) -> list[HostFact]:
    return list((await session.execute(select(HostFact).order_by(HostFact.id))).scalars())


async def get(session: AsyncSession, fact_id: object) -> HostFact:
    try:
        fid = int(fact_id)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        raise LookupError("No existe ese dato en tu memoria") from None
    fact = (await session.execute(select(HostFact).where(HostFact.id == fid))).scalar_one_or_none()
    if fact is None:  # el filtro por cuenta oculta los de otras cuentas
        raise LookupError("No existe ese dato en tu memoria")
    return fact


async def create(session: AsyncSession, text: object) -> HostFact:
    t = clean(text)
    count = (await session.execute(select(func.count()).select_from(HostFact))).scalar_one()
    if count >= MAX_FACTS:
        raise HostFactError(f"Ya tienes {MAX_FACTS} datos guardados: borra o edita alguno.")
    dup = (await session.execute(select(HostFact).where(func.lower(HostFact.text) == t.lower()))).scalar_one_or_none()
    if dup is not None:
        return dup
    fact = HostFact(text=t)
    session.add(fact)
    await session.flush()
    return fact


async def update(session: AsyncSession, fact_id: object, text: object) -> HostFact:
    fact = await get(session, fact_id)
    fact.text = clean(text)
    await session.flush()
    return fact


async def delete(session: AsyncSession, fact_id: object) -> str:
    fact = await get(session, fact_id)
    old = fact.text
    await session.delete(fact)
    await session.flush()
    return old


async def prompt_block(session: AsyncSession, *, with_ids: bool = False) -> str:
    """Texto para la IA. Vacío si no hay datos."""
    facts = await list_facts(session)
    if not facts:
        return ""
    lines = [f"- [{f.id}] {f.text}" if with_ids else f"- {f.text}" for f in facts]
    return "\n".join(lines)
