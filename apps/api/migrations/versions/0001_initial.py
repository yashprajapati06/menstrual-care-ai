"""Initial tracking schema."""
from alembic import op
import sqlalchemy as sa

revision = '0001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('users', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('email', sa.String(254), nullable=False, unique=True), sa.Column('name', sa.String(80), nullable=False), sa.Column('password_hash', sa.String(255), nullable=False))
    op.create_table('sessions', sa.Column('token_hash', sa.String(64), primary_key=True), sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False), sa.Column('expires_at', sa.Integer(), nullable=False))
    op.create_index('ix_sessions_user_id', 'sessions', ['user_id'])
    op.create_table('periods', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False), sa.Column('start_date', sa.Date(), nullable=False), sa.Column('end_date', sa.Date(), nullable=True), sa.Column('flow', sa.String(20), nullable=False), sa.UniqueConstraint('user_id', 'start_date'))
    op.create_index('ix_periods_user_id', 'periods', ['user_id'])


def downgrade():
    op.drop_table('periods')
    op.drop_table('sessions')
    op.drop_table('users')
