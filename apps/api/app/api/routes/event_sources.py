"""Páginas de eventos de cada anfitrión (feature 055)."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.services import custom_event_source_service as svc
from app.services import usage_service

router = APIRouter()


class SourceIn(BaseModel):
    url: str = Field(min_length=1, max_length=600)
    label: str | None = Field(default=None, max_length=200)


def _out(s) -> dict:
    return {
        "id": s.id, "url": s.url, "label": s.label, "status": s.last_status,
        "count": s.last_count,
        "last_read_at": s.last_read_at.isoformat() if s.last_read_at else None,
        "can_read": svc.can_read_now(s),
    }


async def _all(session: AsyncSession) -> dict:
    return {"sources": [_out(s) for s in await svc.list_sources(session)], "max": svc.MAX_SOURCES}


async def _read(session: AsyncSession, src) -> None:
    from app.llm.client import default_llm

    llm = default_llm()
    metered = usage_service.MeteredLLM(llm, session, usage_service.SCAN) if llm else None
    fetcher = svc.SafeFetcher()
    try:
        await svc.read_source(session, src, llm=metered, fetcher=fetcher)
    finally:
        await fetcher.aclose()


@router.get("")
async def list_sources(session: AsyncSession = Depends(get_session)):
    return await _all(session)


@router.post("")
async def create(req: SourceIn, session: AsyncSession = Depends(get_session)):
    try:
        src = await svc.create(session, req.url, req.label)
    except svc.SourceError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    if src.last_read_at is None:
        await _read(session, src)
    await session.commit()
    return await _all(session)


@router.post("/{source_id}/read")
async def read_now(source_id: int, session: AsyncSession = Depends(get_session)):
    try:
        src = await svc.get(session, source_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None
    if not svc.can_read_now(src):
        raise HTTPException(status_code=429, detail="Ya se leyó hace poco: espera unos minutos.")
    await _read(session, src)
    await session.commit()
    return await _all(session)


@router.delete("/{source_id}")
async def delete(source_id: int, session: AsyncSession = Depends(get_session)):
    try:
        await svc.delete(session, source_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None
    await session.commit()
    return await _all(session)
