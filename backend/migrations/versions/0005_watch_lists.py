"""Named lists the user sorts watched stocks into, and which stocks are on them.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-27 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0005'
down_revision: str | Sequence[str] | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'watch_lists',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.String(length=128), nullable=False),
        sa.Column('name', sa.String(length=60), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'name'),
    )
    op.create_index('ix_watch_lists_user_id', 'watch_lists', ['user_id'])
    op.create_table(
        'watch_list_items',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.String(length=128), nullable=False),
        sa.Column('list_id', sa.Integer(), sa.ForeignKey('watch_lists.id', ondelete='CASCADE'), nullable=False),
        sa.Column('item_id', sa.Integer(), sa.ForeignKey('watchlist.id', ondelete='CASCADE'), nullable=False),
        sa.UniqueConstraint('list_id', 'item_id'),
    )
    op.create_index('ix_watch_list_items_user_id', 'watch_list_items', ['user_id'])
    op.create_index('ix_watch_list_items_item_id', 'watch_list_items', ['item_id'])


def downgrade() -> None:
    op.drop_table('watch_list_items')
    op.drop_table('watch_lists')
