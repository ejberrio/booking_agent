from __future__ import annotations

from decimal import Decimal

from sqlalchemy import Boolean, Enum, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.enums import ChannelKind, PropertyStatus
from app.models.mixins import TimestampMixin


class Property(Base, AccountOwned, TimestampMixin):
    __tablename__ = "property"
    # Una propiedad del channel manager pertenece a UNA sola cuenta (feature 026, FR-022).
    __table_args__ = (
        UniqueConstraint("provider", "external_ref", name="uq_property_provider_external_ref"),
    )

    name: Mapped[str] = mapped_column(String(200))
    city: Mapped[str] = mapped_column(String(120), default="Medellín")
    currency: Mapped[str] = mapped_column(String(3), default="COP")
    # Feature 064: moneda que informó el Channel Manager en la última sincronización. Si no es la
    # de la propiedad, no se publica ningún precio. NULL = no la informa (o aún no se lee).
    remote_currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    # Ubicación reportada por el Channel Manager (feature 018); el import la corrige.
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    external_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(20), nullable=True, default="beds24")
    status: Mapped[PropertyStatus] = mapped_column(
        Enum(PropertyStatus), default=PropertyStatus.active
    )

    channels: Mapped[list[Channel]] = relationship(
        back_populates="property", cascade="all, delete-orphan"
    )
    unit_types: Mapped[list[UnitType]] = relationship(
        back_populates="property", cascade="all, delete-orphan"
    )


class Channel(Base, AccountOwned, TimestampMixin):
    __tablename__ = "channel"
    __table_args__ = (UniqueConstraint("property_id", "kind", name="uq_channel_property_kind"),)

    property_id: Mapped[int] = mapped_column(ForeignKey("property.id"))
    kind: Mapped[ChannelKind] = mapped_column(Enum(ChannelKind))
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    external_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Channel-aware: modelado pero NO aplicado todavía.
    price_offset_pct: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    # Feature 029 (modo sin conexión): anuncio público y calendario iCal de exportación.
    listing_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    ical_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)

    property: Mapped[Property] = relationship(back_populates="channels")


class UnitType(Base, AccountOwned, TimestampMixin):
    __tablename__ = "unit_type"

    property_id: Mapped[int] = mapped_column(ForeignKey("property.id"))
    name: Mapped[str] = mapped_column(String(200))
    units_count: Mapped[int] = mapped_column(default=1)
    # Habitaciones (feature 038): para comparar con el mercado de su tamaño. NULL = se deduce
    # del nombre ("Three-Bedroom", "3BR", "3 habitaciones") o no se usa.
    bedrooms: Mapped[int | None] = mapped_column(nullable=True)
    external_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Feature 053: estadía mínima por defecto elegida en StayLever (se aplica día a día).
    min_stay_default: Mapped[int | None] = mapped_column(nullable=True)

    property: Mapped[Property] = relationship(back_populates="unit_types")
