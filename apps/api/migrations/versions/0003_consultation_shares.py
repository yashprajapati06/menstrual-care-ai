"""Store private, expiring consultation shares."""
from alembic import op
import sqlalchemy as sa

revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'consultation_shares',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('token_hash', sa.String(64), nullable=False, unique=True),
        sa.Column('created_at', sa.Integer(), nullable=False),
        sa.Column('expires_at', sa.Integer(), nullable=False),
        sa.Column('revoked_at', sa.Integer()),
        sa.Column('pdf', sa.LargeBinary()),
    )
    op.create_index('ix_consultation_shares_user_id', 'consultation_shares', ['user_id'])


def downgrade():
    op.drop_index('ix_consultation_shares_user_id', table_name='consultation_shares')
    op.drop_table('consultation_shares')
