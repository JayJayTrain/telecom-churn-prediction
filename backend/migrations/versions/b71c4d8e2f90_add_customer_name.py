"""Add optional customer name.

Revision ID: b71c4d8e2f90
Revises: a29a2899dcb7
"""
from alembic import op
import sqlalchemy as sa

revision = "b71c4d8e2f90"
down_revision = "a29a2899dcb7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "customers",
        sa.Column("customer_name", sa.String(length=255), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("customers", "customer_name")
