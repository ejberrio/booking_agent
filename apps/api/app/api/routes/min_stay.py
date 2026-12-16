"""Estadía mínima (feature 053): por defecto de la unidad y excepciones por fechas."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.errors import ChannelError
from app.channels.factory import get_adapter, is_manual
from app.db.session import get_session
from app.services import min_stay_service
from app.services.min_stay_service import MinStayError
from app.services.usage_service import local_today

router = APIRouter()


class DefaultIn(BaseModel):
    unit_type_id: int
    nights: int = Field(ge=1, le=min_stay_service.MAX_NIGHTS)


class RangeIn(DefaultIn):
    date_from: date
    date_to: date


@router.get("")
async def get_min_stay(unit_type_id: int, session: AsyncSession = Depends(get_session)):
    try:
        out = await min_stay_service.overview(session, unit_type_id, local_today(), days=365)
    except MinStayError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None
    return {**out, "manual": is_manual(session), "max_nights": min_stay_service.MAX_NIGHTS}


async def _run(session: AsyncSession, fn):
    adapter = get_adapter(session)
    try:
        res = await fn(adapter)
    except MinStayError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except ChannelError:
        raise HTTPException(status_code=502, detail="El channel manager no respondió. Intenta en unos minutos.") from None
    finally:
        await adapter.aclose()
    await session.commit()
    return {**res, "manual": is_manual(session)}


@router.put("/default")
async def set_default(req: DefaultIn, session: AsyncSession = Depends(get_session)):
    return await _run(session, lambda a: min_stay_service.apply_default(
        session, a, unit_type_id=req.unit_type_id, nights=req.nights, today=local_today()))


@router.put("/range")
async def set_range(req: RangeIn, session: AsyncSession = Depends(get_session)):
    return await _run(session, lambda a: min_stay_service.apply_range(
        session, a, unit_type_id=req.unit_type_id, date_from=req.date_from, date_to=req.date_to,
        nights=req.nights, today=local_today()))
