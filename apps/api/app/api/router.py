from fastapi import APIRouter, Depends

from app.api.routes import (
    account,
    manual,
    messages,
    registration,
    public,
    report,
    admin,
    auth,
    bookings,
    calendar_notes,
    event_sources,
    host_facts,
    min_stay,
    connection,
    events,
    chat,
    health,
    hooks,
    pois,
    preferences,
    pricing,
    profitability,
    push,
    secrets,
    status,
    suggestions,
    sync,
)
from app.core.context import require_ctx

# Feature 026: toda ruta con datos exige el contexto de una cuenta (principio VI).
# Sin contexto: health (liveness) y hooks (la clave del aviso identifica la cuenta).
_ctx = [Depends(require_ctx)]

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(status.router, tags=["status"], dependencies=_ctx)
api_router.include_router(chat.router, prefix="/chat", tags=["chat"], dependencies=_ctx)
api_router.include_router(sync.router, prefix="/sync", tags=["sync"], dependencies=_ctx)
api_router.include_router(pricing.router, prefix="/pricing", tags=["pricing"], dependencies=_ctx)
api_router.include_router(suggestions.router, prefix="/suggestions", tags=["suggestions"], dependencies=_ctx)
api_router.include_router(bookings.router, prefix="/bookings", tags=["bookings"], dependencies=_ctx)
api_router.include_router(min_stay.router, prefix="/min-stay", tags=["min-stay"], dependencies=_ctx)
api_router.include_router(host_facts.router, prefix="/host-facts", tags=["host-facts"], dependencies=_ctx)  # 054
api_router.include_router(event_sources.router, prefix="/event-sources", tags=["event-sources"], dependencies=_ctx)  # 055
api_router.include_router(calendar_notes.router, prefix="/calendar-notes", tags=["calendar-notes"], dependencies=_ctx)
api_router.include_router(secrets.router, prefix="/settings/secrets", tags=["secrets"], dependencies=_ctx)
api_router.include_router(pois.router, tags=["pois"], dependencies=_ctx)  # /pois y /scan-config
api_router.include_router(hooks.router, prefix="/hooks", tags=["hooks"])  # feature 020
api_router.include_router(preferences.router, prefix="/preferences", tags=["preferences"], dependencies=_ctx)  # 021
api_router.include_router(push.router, prefix="/push", tags=["push"], dependencies=_ctx)  # 025
api_router.include_router(account.router, tags=["account"], dependencies=_ctx)  # 026
api_router.include_router(manual.router, prefix="/manual", tags=["manual"], dependencies=_ctx)  # 029
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])  # 026: sin ctx global
api_router.include_router(admin.router, prefix="/admin", tags=["admin"], dependencies=_ctx)  # 026
api_router.include_router(public.router, prefix="/public", tags=["public"])  # 030: sin sesión
api_router.include_router(report.router, prefix="/report", tags=["report"], dependencies=_ctx)  # 030
api_router.include_router(events.router, prefix="/events", tags=["events"], dependencies=_ctx)  # 035
api_router.include_router(profitability.router, prefix="/profitability", tags=["profitability"], dependencies=_ctx)  # 042
api_router.include_router(connection.router, prefix="/connection", tags=["connection"], dependencies=_ctx)  # 044
api_router.include_router(messages.router, prefix="/messages", tags=["messages"], dependencies=_ctx)  # 045
api_router.include_router(registration.router, prefix="/registration", tags=["registration"], dependencies=_ctx)  # 046
