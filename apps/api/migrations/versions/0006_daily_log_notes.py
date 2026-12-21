"""Add private notes to daily observations."""

import sqlalchemy as sa
from alembic import op

revision = '0006'
down_revision = '0005'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('daily_observations', sa.Column('notes', sa.String(1000), nullable=True))


def downgrade():
    op.drop_column('daily_observations', 'notes')
