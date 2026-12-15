"""Rentabilidad mensual (feature 042): costos de la unidad y tasas de cambio."""

from datetime import date
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.mixins import TimestampMixin


class UnitFinance(Base, AccountOwned, TimestampMixin):
    """Lo que el anfitrión declara para comparar la renta corta con un arriendo tradicional."""

    __tablename__ = "unit_finance"
    __table_args__ = (UniqueConstraint("unit_type_id", name="uq_unit_finance_unit"),)

    unit_type_id: Mapped[int] = mapped_column(ForeignKey("unit_type.id"), index=True)
    # Arriendo mensual de referencia (lo que daría un arriendo tradicional), en la moneda local.
    reference_rent: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    # Otros costos fijos al mes: administración, software (Beds24), reposición… Desde la
    # feature 052 los servicios (agua-energía-gas e internet) van mes a mes en UnitUtilityBill.
    fixed_costs: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    # Aseo por estancia (lo que paga el anfitrión, aunque el huésped pague tarifa de limpieza).
    cleaning_per_stay: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)


UTILITY_KINDS = ("utilities", "internet")  # agua-energía-gas (una factura) e internet


class UnitUtilityBill(Base, AccountOwned, TimestampMixin):
    """Factura de servicios de un mes (feature 052). Un mes sin factura usa la última conocida."""

    __tablename__ = "unit_utility_bill"
    __table_args__ = (UniqueConstraint("unit_type_id", "month", "kind", name="uq_unit_utility_bill"),)

    unit_type_id: Mapped[int] = mapped_column(ForeignKey("unit_type.id"), index=True)
    month: Mapped[date] = mapped_column(Date)  # primer día del mes
    kind: Mapped[str] = mapped_column(String(20))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))


class FxRate(Base, TimestampMixin):
    """Tasa de cambio a la moneda local por día (TRM del Banco de la República para USD→COP).

    Dato público de plataforma: no pertenece a ninguna cuenta.
    """

    __tablename__ = "fx_rate"
    __table_args__ = (UniqueConstraint("currency", "quote", "day", name="uq_fx_rate"),)

    currency: Mapped[str] = mapped_column(String(3))  # p. ej. USD
    quote: Mapped[str] = mapped_column(String(3), default="COP")
    day: Mapped[date] = mapped_column(Date, index=True)
    rate: Mapped[Decimal] = mapped_column(Numeric(14, 4))
    source: Mapped[str] = mapped_column(String(40), default="trm")
