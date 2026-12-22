"""eventos que el anfitrión marcó como equivocados (feature 057)

Revision ID: f7a8b9c0d1e3
Revises: e6f7a8b9c0d2
Create Date: 2026-12-22
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'f7a8b9c0d1e3'
down_revision: str | None = 'e6f7a8b9c0d2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'event_flag',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('account_id', sa.Integer(), sa.ForeignKey('account.id'), nullable=False),
        sa.Column('name', sa.String(300), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=True),
        sa.Column('location', sa.String(300), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index('ix_event_flag_account_id', 'event_flag', ['account_id'])


def downgrade() -> None:
    op.drop_index('ix_event_flag_account_id', table_name='event_flag')
    op.drop_table('event_flag')
