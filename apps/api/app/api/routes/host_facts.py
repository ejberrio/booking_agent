"""Memoria para responder a huéspedes (feature 054): datos fijos del anfitrión."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.services import host_fact_service as svc

router = APIRouter()


class FactIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


def _out(f) -> dict:
    return {"id": f.id, "text": f.text, "updated_at": f.updated_at.isoformat() if f.updated_at else None}


async def _all(session: AsyncSession) -> dict:
    facts = await svc.list_facts(session)
    return {"facts": [_out(f) for f in facts], "max": svc.MAX_FACTS, "max_len": svc.MAX_LEN}


@router.get("")
async def list_facts(session: AsyncSession = Depends(get_session)):
    return await _all(session)


async def _run(session: AsyncSession, coro):
    try:
        await coro
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None
    except svc.HostFactError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    await session.commit()
    return await _all(session)


@router.post("")
async def create(req: FactIn, session: AsyncSession = Depends(get_session)):
    return await _run(session, svc.create(session, req.text))


@router.put("/{fact_id}")
async def update(fact_id: int, req: FactIn, session: AsyncSession = Depends(get_session)):
    return await _run(session, svc.update(session, fact_id, req.text))


@router.delete("/{fact_id}")
async def delete(fact_id: int, session: AsyncSession = Depends(get_session)):
    return await _run(session, svc.delete(session, fact_id))
