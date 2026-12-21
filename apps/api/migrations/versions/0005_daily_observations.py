"""Store daily flow and optional wellness observations."""
import sqlalchemy as sa
from alembic import op

revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'daily_observations',
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('log_date', sa.Date(), primary_key=True),
        sa.Column('flow', sa.String(12)),
        sa.Column('mood', sa.String(12)),
        sa.Column('energy', sa.String(12)),
        sa.Column('sleep_minutes', sa.Integer()),
    )


def downgrade():
    op.drop_table('daily_observations')
