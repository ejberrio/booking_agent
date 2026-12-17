"""memoria del anfitrión para responder a huéspedes (feature 054)

Solo agrega una tabla nueva: volver a la versión anterior es seguro.

Revision ID: d5e6f7a8b9c1
Revises: c4d5e6f7a8b0
Create Date: 2026-12-17 09:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'd5e6f7a8b9c1'
down_revision: str | None = 'c4d5e6f7a8b0'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'host_fact',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('account_id', sa.Integer(), sa.ForeignKey('account.id'), nullable=False),
        sa.Column('text', sa.String(300), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index('ix_host_fact_account_id', 'host_fact', ['account_id'])


def downgrade() -> None:
    op.drop_index('ix_host_fact_account_id', table_name='host_fact')
    op.drop_table('host_fact')
