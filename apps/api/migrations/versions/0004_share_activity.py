"""Track successful shared PDF requests."""
from alembic import op
import sqlalchemy as sa

revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('consultation_shares', sa.Column('download_count', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('consultation_shares', sa.Column('last_download_at', sa.Integer(), nullable=True))


def downgrade():
    op.drop_column('consultation_shares', 'last_download_at')
    op.drop_column('consultation_shares', 'download_count')
