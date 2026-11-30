"""Initialise la base de données avec les comptes minimums (admin + caissier)."""

import asyncio

from src.core.security import hash_password
from src.db.database import SessionLocal
from src.db.models import (
    Account,
    AccountType,
    Beneficiary,
    Cashier,
    FingerStatus,
    Situation,
)

DEMO_PASSWORD = "password123"
ADMIN_EMAIL = "admin@smartcaisse.com"
CASHIER_EMAIL = "cashier@smartcaisse.com"


async def seed() -> None:
    """Réinitialise les données métier et crée uniquement admin + caissier."""
    async with SessionLocal() as session:
        # Réinitialisation complète (ordre respectant les clés étrangères).
        from sqlalchemy import delete

        from src.db.models import PurchaseOrder, Report, RevokedToken, Transaction

        await session.execute(delete(Transaction))
        await session.execute(delete(PurchaseOrder))
        await session.execute(delete(Report))
        await session.execute(delete(RevokedToken))
        await session.execute(delete(Account))
        await session.execute(delete(Cashier))
        await session.execute(delete(Beneficiary))
        await session.flush()

        # Bénéficiaire associé au compte admin.
        admin_beneficiary = Beneficiary(
            first_name="Admin",
            last_name="SmartCaisse",
            matricule="SIAT-001",
            profession="Administration",
            situation=Situation.PERMANENT,
            is_active=True,
            finger_status=FingerStatus.VALIDATED,
        )
        session.add(admin_beneficiary)
        await session.flush()

        admin_account = Account(
            beneficiary_id=admin_beneficiary.id,
            email=ADMIN_EMAIL,
            password_hash=hash_password(DEMO_PASSWORD),
            role=AccountType.ADMIN,
            is_active=True,
        )
        session.add(admin_account)

        # Caissier + compte caissier.
        cashier = Cashier(
            first_name="Cashier",
            last_name="SmartCaisse",
            company="SmartCaisse",
            is_active=True,
        )
        session.add(cashier)
        await session.flush()

        cashier_account = Account(
            cashier_id=cashier.id,
            email=CASHIER_EMAIL,
            password_hash=hash_password(DEMO_PASSWORD),
            role=AccountType.CASHIER,
            is_active=True,
        )
        session.add(cashier_account)

        await session.commit()

    print("Seeded: 1 admin account, 1 cashier account.")
    print(f"Demo logins: {ADMIN_EMAIL} / {CASHIER_EMAIL} (password: {DEMO_PASSWORD})")


if __name__ == "__main__":
    asyncio.run(seed())
