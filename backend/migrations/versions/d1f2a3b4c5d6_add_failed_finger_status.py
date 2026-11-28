"""add failed finger status

Revision ID: d1f2a3b4c5d6
Revises: 8e846a661934
Create Date: 2026-11-28 10:00:00.000000

"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d1f2a3b4c5d6"
down_revision: Union[str, Sequence[str], None] = "8e846a661934"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Ajoute la valeur 'failed' au type d'énumération PostgreSQL partagé."""
    # ALTER TYPE ... ADD VALUE ne peut pas s'exécuter dans une transaction.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE finger_status ADD VALUE IF NOT EXISTS 'failed'")


def downgrade() -> None:
    """PostgreSQL ne permet pas de retirer une valeur d'énumération.

    Le retour arrière est volontairement sans effet : la valeur inutilisée
    reste dans le type sans affecter les données existantes.
    """
