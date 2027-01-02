from datetime import date
from decimal import Decimal

from sqlalchemy import Date, Enum, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.enums import BookingStatus, ChannelKind
from app.models.mixins import TimestampMixin


class Booking(Base, AccountOwned, TimestampMixin):
    """Reserva proveniente de un canal. Reduce la disponibilidad de la unidad."""

    __tablename__ = "booking"
    # Único por cuenta (feature 020 → 026): un aviso y el cron simultáneos no duplican.
    __table_args__ = (
        UniqueConstraint("account_id", "external_ref", name="uq_booking_account_external_ref"),
    )

    unit_type_id: Mapped[int] = mapped_column(ForeignKey("unit_type.id"), index=True)
    channel_kind: Mapped[ChannelKind] = mapped_column(Enum(ChannelKind))
    check_in: Mapped[date] = mapped_column(Date)
    check_out: Mapped[date] = mapped_column(Date)
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus), default=BookingStatus.confirmed
    )
    external_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Dato personal: solo se muestra dentro de la app de su cuenta; nunca en logs.
    guest_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Feature 042: lo que reporta el channel manager (total cobrado y comisión del canal), en
    # `currency` (Airbnb vía Beds24 puede venir en USD). None = el canal no lo informa.
    amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    commission: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    # Feature 052: "channel" = llegó de un canal/iCal; "host" = reserva directa que el anfitrión
    # registró a mano (external_ref "host-…"; la sync y el iCal nunca la tocan).
    source: Mapped[str] = mapped_column(String(10), default="channel", server_default="channel")
    # Feature 067: Channel Manager que la trajo (None = iCal, a mano o sin conexión) y el número de
    # reserva del canal, lo único que dos Channel Managers tienen en común. No es único: un pedido
    # con varias estancias lo repite. Es un identificador de la reserva: nunca en logs ni a la IA.
    provider: Mapped[str | None] = mapped_column(String(20), nullable=True)
    channel_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Día en que se reconoció al cambiar de Channel Manager (`booking_match`).
    adopted_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Aseo de esta estancia; None = el valor por defecto de Rentabilidad.
    cleaning_cost: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
