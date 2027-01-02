"""reservas: Channel Manager de origen y número del canal (feature 067)

Las reservas que ya trajo un Channel Manager quedan marcadas con el suyo. El número del canal lo
completa la siguiente sincronización.

Revision ID: b2d4f6a8c0e3
Revises: a1c3e5f7b9d2
Create Date: 2027-01-02 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'b2d4f6a8c0e3'
down_revision: str | None = 'a1c3e5f7b9d2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TYPE syncissuekind ADD VALUE IF NOT EXISTS 'booking_unmatched'")
    op.add_column('booking', sa.Column('provider', sa.String(20), nullable=True))
    op.add_column('booking', sa.Column('channel_ref', sa.String(120), nullable=True))
    op.add_column('booking', sa.Column('adopted_on', sa.Date(), nullable=True))
    op.execute(sa.text(
        "UPDATE booking SET provider = (SELECT p.provider FROM unit_type u "
        "JOIN property p ON p.id = u.property_id WHERE u.id = booking.unit_type_id) "
        "WHERE source = 'channel' AND external_ref IS NOT NULL AND external_ref NOT LIKE 'ical:%' "
        "AND unit_type_id IN (SELECT u.id FROM unit_type u JOIN property p ON p.id = u.property_id "
        "WHERE p.provider IN ('beds24', 'hostex'))"
    ))


def downgrade() -> None:
    # PostgreSQL no permite quitar valores de un enum.
    op.drop_column('booking', 'adopted_on')
    op.drop_column('booking', 'channel_ref')
    op.drop_column('booking', 'provider')
