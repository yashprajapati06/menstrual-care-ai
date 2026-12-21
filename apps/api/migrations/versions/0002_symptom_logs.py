"""Add daily symptom logs."""
from alembic import op
import sqlalchemy as sa

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'symptom_logs',
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('log_date', sa.Date(), primary_key=True),
        sa.Column('symptom', sa.String(24), primary_key=True),
        sa.Column('severity', sa.String(12), nullable=False),
    )


def downgrade():
    op.drop_table('symptom_logs')
