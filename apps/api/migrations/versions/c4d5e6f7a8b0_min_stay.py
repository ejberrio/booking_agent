"""estadía mínima por día y por defecto (feature 053)

Solo agrega columnas nulas y una tabla nueva: volver a la versión anterior es seguro.

Revision ID: c4d5e6f7a8b0
Revises: b3c4d5e6f7a9
Create Date: 2026-12-16 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'c4d5e6f7a8b0'
down_revision: str | None = 'b3c4d5e6f7a9'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('calendar_day', sa.Column('min_stay', sa.Integer(), nullable=True))
    op.add_column('unit_type', sa.Column('min_stay_default', sa.Integer(), nullable=True))
    op.create_table(
        'min_stay_change',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('account_id', sa.Integer(), sa.ForeignKey('account.id'), nullable=False),
        sa.Column('unit_type_id', sa.Integer(), sa.ForeignKey('unit_type.id'), nullable=False),
        sa.Column('date_from', sa.Date(), nullable=True),
        sa.Column('date_to', sa.Date(), nullable=True),
        sa.Column('nights', sa.Integer(), nullable=False),
        sa.Column('previous', sa.String(200), nullable=False, server_default=''),
        sa.Column('origin', sa.String(20), nullable=False, server_default='manual'),
        sa.Column('verified', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index('ix_min_stay_change_account_id', 'min_stay_change', ['account_id'])
    op.create_index('ix_min_stay_change_unit_type_id', 'min_stay_change', ['unit_type_id'])


def downgrade() -> None:
    op.drop_index('ix_min_stay_change_unit_type_id', table_name='min_stay_change')
    op.drop_index('ix_min_stay_change_account_id', table_name='min_stay_change')
    op.drop_table('min_stay_change')
    op.drop_column('unit_type', 'min_stay_default')
    op.drop_column('calendar_day', 'min_stay')
