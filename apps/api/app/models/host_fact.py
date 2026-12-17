"""Memoria del anfitrión para responder a huéspedes (feature 054).

Datos fijos que el anfitrión le enseña a la IA ("el check-in es desde las 3 pm"). Los usan las
sugerencias de respuesta y el chat. Nunca claves, datos de huéspedes, teléfonos ni enlaces.
"""

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.mixins import TimestampMixin


class HostFact(Base, AccountOwned, TimestampMixin):
    __tablename__ = "host_fact"

    text: Mapped[str] = mapped_column(String(300))
