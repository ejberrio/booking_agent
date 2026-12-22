"""Eventos que un anfitrión marcó como equivocados (feature 057).

La tabla de eventos es COMPARTIDA por ciudad: un anfitrión no puede borrar un evento para los
demás. La marca es de la cuenta y se guarda por nombre + fecha (no por id), así sigue
ocultando el evento aunque la búsqueda diaria lo vuelva a crear con otro id o con un nombre
parecido.
"""

from datetime import date

from sqlalchemy import Date, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.mixins import TimestampMixin


class EventFlag(Base, AccountOwned, TimestampMixin):
    __tablename__ = "event_flag"

    name: Mapped[str] = mapped_column(String(300))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    location: Mapped[str | None] = mapped_column(String(300), nullable=True)
