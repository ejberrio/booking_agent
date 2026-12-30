"""canal por cuenta (feature 064): Provider.hostex, moneda del canal y causa de la caída

Ninguna fila cambia: todas las cuentas siguen en Beds24.

Revision ID: a1c3e5f7b9d2
Revises: f7a8b9c0d1e3
Create Date: 2026-12-30 15:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'a1c3e5f7b9d2'
down_revision: str | None = 'f7a8b9c0d1e3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # El enum nativo solo existe en PostgreSQL (en SQLite es VARCHAR).
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TYPE provider ADD VALUE IF NOT EXISTS 'hostex'")
    op.add_column('property', sa.Column('remote_currency', sa.String(3), nullable=True))
    op.add_column('channel_manager_connection',
                  sa.Column('invalid_reason', sa.String(10), nullable=True))


def downgrade() -> None:
    # PostgreSQL no permite quitar valores de un enum.
    op.drop_column('channel_manager_connection', 'invalid_reason')
    op.drop_column('property', 'remote_currency')
