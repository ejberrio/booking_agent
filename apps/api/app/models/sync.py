from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.account import AccountOwned
from app.models.enums import (
    ConnectionStatus,
    IssueStatus,
    Provider,
    SyncDirection,
    SyncIssueKind,
    SyncStatus,
)
from app.models.mixins import JSONBType, TimestampMixin, _now


class ChannelManagerConnection(Base, AccountOwned, TimestampMixin):
    """Channel Manager conectado: uno por cuenta (feature 026)."""

    __tablename__ = "channel_manager_connection"
    __table_args__ = (UniqueConstraint("account_id", name="uq_cm_connection_account"),)

    provider: Mapped[Provider] = mapped_column(Enum(Provider), default=Provider.beds24)
    status: Mapped[ConnectionStatus] = mapped_column(
        Enum(ConnectionStatus), default=ConnectionStatus.unconfigured
    )
    # Nombre de la variable de entorno, NUNCA el secreto.
    credentials_ref: Mapped[str] = mapped_column(String(120), default="BEDS24_API_KEY")
    account_label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Feature 026: antes en variables de entorno (BEDS24_PROP_ID / BEDS24_PROMO_OFFER_ID).
    default_prop_ref: Mapped[str | None] = mapped_column(String(40), nullable=True)
    promo_offer_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Feature 044: habitaciones de Beds24 que la cuenta sincroniza (None = todas) y salud de la
    # conexión (desde cuándo está caída y cuándo se avisó, para avisar una sola vez).
    selected_rooms: Mapped[list | None] = mapped_column(JSONBType, nullable=True)
    invalid_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Feature 064: por qué está caída: "auth" (clave rechazada) o "plan" (vencido o sin API).
    invalid_reason: Mapped[str | None] = mapped_column(String(10), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(200), nullable=True)
    alerted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SyncRun(Base, AccountOwned, TimestampMixin):
    __tablename__ = "sync_run"

    direction: Mapped[SyncDirection] = mapped_column(Enum(SyncDirection))
    status: Mapped[SyncStatus] = mapped_column(Enum(SyncStatus), default=SyncStatus.running)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_count: Mapped[int] = mapped_column(Integer, default=0)
    issue_count: Mapped[int] = mapped_column(Integer, default=0)
    cursor: Mapped[str | None] = mapped_column(String(120), nullable=True)


class SyncIssue(Base, AccountOwned, TimestampMixin):
    __tablename__ = "sync_issue"

    sync_run_id: Mapped[int | None] = mapped_column(ForeignKey("sync_run.id"), nullable=True)
    kind: Mapped[SyncIssueKind] = mapped_column(Enum(SyncIssueKind))
    entity_ref: Mapped[str | None] = mapped_column(String(200), nullable=True)
    detail: Mapped[str] = mapped_column(Text)
    status: Mapped[IssueStatus] = mapped_column(Enum(IssueStatus), default=IssueStatus.open)
