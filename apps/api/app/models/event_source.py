"""Páginas de eventos que agrega cada anfitrión (feature 055).

La cartelera de un recinto ("https://www.daviarena.com/") o la agenda de su ciudad. La
plataforma la lee una vez por semana: primero datos estructurados (gratis) y, si no hay, el
texto visible con la IA (una llamada pequeña, y solo si la página cambió).
"""

from datetime import datetime

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.mixins import TimestampMixin


class EventSource(Base, AccountOwned, TimestampMixin):
    __tablename__ = "event_source"

    url: Mapped[str] = mapped_column(String(500))
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # ok | empty | blocked | error | pending
    last_status: Mapped[str] = mapped_column(String(20), default="pending")
    last_count: Mapped[int] = mapped_column(Integer, default=0)
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
