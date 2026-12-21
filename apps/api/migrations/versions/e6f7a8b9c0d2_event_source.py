"""páginas de eventos de cada anfitrión (feature 055)

Solo agrega una tabla nueva: volver a la versión anterior es seguro.

Revision ID: e6f7a8b9c0d2
Revises: d5e6f7a8b9c1
Create Date: 2026-12-18 09:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'e6f7a8b9c0d2'
down_revision: str | None = 'd5e6f7a8b9c1'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'event_source',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('account_id', sa.Integer(), sa.ForeignKey('account.id'), nullable=False),
        sa.Column('url', sa.String(500), nullable=False),
        sa.Column('label', sa.String(120), nullable=True),
        sa.Column('last_read_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_status', sa.String(20), nullable=False, server_default='pending'),
        sa.Column('last_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('content_hash', sa.String(64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index('ix_event_source_account_id', 'event_source', ['account_id'])


def downgrade() -> None:
    op.drop_index('ix_event_source_account_id', table_name='event_source')
    op.drop_table('event_source')
