"""reservas directas del anfitrión y servicios por mes (feature 052)

Solo agrega columnas con valor por defecto y una tabla nueva: volver a la versión anterior
del código es seguro.

Revision ID: b3c4d5e6f7a9
Revises: 68d46311b5dc
Create Date: 2026-12-15 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'b3c4d5e6f7a9'
down_revision: str | None = '68d46311b5dc'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('booking', sa.Column('source', sa.String(10), nullable=False, server_default='channel'))
    op.add_column('booking', sa.Column('cleaning_cost', sa.Numeric(14, 2), nullable=True))
    op.create_table(
        'unit_utility_bill',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('account_id', sa.Integer(), sa.ForeignKey('account.id'), nullable=False),
        sa.Column('unit_type_id', sa.Integer(), sa.ForeignKey('unit_type.id'), nullable=False),
        sa.Column('month', sa.Date(), nullable=False),
        sa.Column('kind', sa.String(20), nullable=False),
        sa.Column('amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('unit_type_id', 'month', 'kind', name='uq_unit_utility_bill'),
    )
    op.create_index('ix_unit_utility_bill_account_id', 'unit_utility_bill', ['account_id'])
    op.create_index('ix_unit_utility_bill_unit_type_id', 'unit_utility_bill', ['unit_type_id'])


def downgrade() -> None:
    op.drop_index('ix_unit_utility_bill_unit_type_id', table_name='unit_utility_bill')
    op.drop_index('ix_unit_utility_bill_account_id', table_name='unit_utility_bill')
    op.drop_table('unit_utility_bill')
    op.drop_column('booking', 'cleaning_cost')
    op.drop_column('booking', 'source')
