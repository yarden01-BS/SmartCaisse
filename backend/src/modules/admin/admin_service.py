"""Logique métier pour l'administration des comptes utilisateurs."""

from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.security import hash_password
from ...db.models import (
    Account,
    AccountType,
    Beneficiary,
    Cashier,
    PurchaseOrder,
    Report,
    Situation,
    Transaction,
)
from ..beneficiary import beneficiary_service
from .admin_repo import AdminRepository
from ..beneficiary.beneficiary_repo import BeneficiaryRepository
from .admin_schemas import (
    AccountCreate,
    AccountResponse,
    AccountUpdate,
    CashierCreate,
    CashierResponse,
)


class EmailAlreadyExistsError(Exception):
    """Levée lorsqu'une adresse e-mail est déjà attribuée à un compte."""


class AccountNotFoundError(Exception):
    """Levée lorsqu'aucun compte ne correspond à l'identifiant demandé."""


class ProtectedAccountError(Exception):
    """Levée lorsqu'on tente de supprimer le compte administrateur de base."""


def _split_name(nom: str) -> tuple[str, str]:
    """Sépare un nom complet en prénom et nom de famille."""
    parties = nom.strip().split(maxsplit=1)
    if len(parties) == 1:
        return parties[0], parties[0]
    if not parties:
        return "", ""
    return parties[0], parties[1]


def _to_response(account: Account) -> AccountResponse:
    profil = account.beneficiary or account.cashier
    prenom = profil.first_name if profil is not None else ""
    nom = f"{prenom} {profil.last_name}".strip() if profil is not None else ""
    profil = account.beneficiary or account.cashier
    matricule = getattr(profil, "matricule", None) if profil is not None else None
    profession = getattr(profil, "profession", None) if profil is not None else None
    return AccountResponse(
        id=account.id,
        email=account.email,
        role=account.role,
        is_active=account.is_active,
        nom=nom,
        prenom=prenom,
        matricule=matricule,
        profession=profession,
    )


async def _generate_admin_matricule(session: AsyncSession) -> str:
    """Génère un matricule unique au format AA0000 pour un administrateur."""
    import random

    repository = BeneficiaryRepository(session)
    while True:
        candidate = f"AD{random.randint(0, 9999):04d}"
        if await repository.get_by_matricule(candidate) is None:
            return candidate


async def create(session: AsyncSession, data: AccountCreate) -> AccountResponse:
    """Crée un compte lié à un profil existant (bénéficiaire ou caissier)."""
    repository = AdminRepository(session)
    email = data.email.strip().lower()
    if await repository.get_by_email(email) is not None:
        raise EmailAlreadyExistsError(f"Email {email} is already in use")

    mot_de_passe_hash = hash_password(data.password)

    if data.profile_type == "cashier":
        profile = await repository.get_cashier(data.profile_id)
        if profile is None:
            raise AccountNotFoundError(f"Cashier {data.profile_id} not found")
        existing = await repository._session.execute(
            select(Account).where(Account.cashier_id == profile.id)
        )
        if existing.scalars().first() is not None:
            raise EmailAlreadyExistsError("This cashier already has an account")
        role = AccountType.CASHIER
        account = Account(
            email=email,
            password_hash=mot_de_passe_hash,
            role=role,
            is_active=data.is_active,
            cashier_id=profile.id,
        )
    else:
        profile = await repository.get_beneficiary(data.profile_id)
        if profile is None:
            raise AccountNotFoundError(f"Beneficiary {data.profile_id} not found")
        existing = await repository._session.execute(
            select(Account).where(Account.beneficiary_id == profile.id)
        )
        if existing.scalars().first() is not None:
            raise EmailAlreadyExistsError("This beneficiary already has an account")
        role = AccountType.ADMIN
        account = Account(
            email=email,
            password_hash=mot_de_passe_hash,
            role=role,
            is_active=data.is_active,
            beneficiary_id=profile.id,
        )

    return _to_response(await repository.add(account))


async def create_cashier(session: AsyncSession, data: CashierCreate) -> CashierResponse:
    repository = AdminRepository(session)
    cashier = Cashier(
        first_name=data.first_name.strip(),
        last_name=data.last_name.strip(),
        company=data.company.strip(),
        is_active=data.is_active,
    )
    session.add(cashier)
    await session.flush()
    saved = cashier
    return CashierResponse(
        id=saved.id,
        first_name=saved.first_name,
        last_name=saved.last_name,
        company=saved.company,
        is_active=saved.is_active,
        has_account=False,
    )


async def list_unlinked_beneficiaries(session: AsyncSession):
    repository = AdminRepository(session)
    return await repository.list_unlinked_beneficiaries()


async def list_unlinked_cashiers(session: AsyncSession):
    repository = AdminRepository(session)
    return await repository.list_unlinked_cashiers()


async def list_all(session: AsyncSession) -> list[AccountResponse]:
    """Renvoie tous les comptes avec le nom de leur propriétaire."""
    comptes = await AdminRepository(session).list_all()
    return [_to_response(account) for account in comptes]


async def update(
    session: AsyncSession, account_id: int, data: AccountUpdate
) -> AccountResponse:
    """Met à jour un compte existant et, si besoin, le nom de son profil."""
    repository = AdminRepository(session)
    account = await repository.get_by_id(account_id)
    if account is None:
        raise AccountNotFoundError(f"Account {account_id} not found")

    changes = data.model_dump(exclude_unset=True)

    if account.role == AccountType.ADMIN and changes.get("is_active") is False:
        raise ProtectedAccountError("Administrator accounts cannot be suspended")

    if "email" in changes and changes["email"]:
        email = changes["email"].strip().lower()
        doublon = await repository.get_by_email(email)
        if doublon is not None and doublon.id != account_id:
            raise EmailAlreadyExistsError(f"Email {email} is already in use")
        account.email = email

    if "password" in changes and changes["password"]:
        account.password_hash = hash_password(changes["password"])

    if "is_active" in changes and changes["is_active"] is not None:
        account.is_active = changes["is_active"]
        if account.beneficiary is not None:
            account.beneficiary.is_active = changes["is_active"]
        if account.cashier is not None:
            account.cashier.is_active = changes["is_active"]

    if "nom" in changes and changes["nom"]:
        prenom, nom = _split_name(changes["nom"])
        if account.beneficiary is not None:
            account.beneficiary.first_name = prenom
            account.beneficiary.last_name = nom
        if account.cashier is not None:
            account.cashier.first_name = prenom
            account.cashier.last_name = nom

    if account.beneficiary is not None:
        if "matricule" in changes and changes["matricule"]:
            account.beneficiary.matricule = changes["matricule"].strip().upper()
        if "profession" in changes and changes["profession"]:
            account.beneficiary.profession = changes["profession"].strip()

    return _to_response(await repository.update(account))


async def remove(session: AsyncSession, account_id: int) -> None:
    """Supprime un compte ainsi que les données qui lui sont rattachées."""
    repository = AdminRepository(session)
    account = await repository.get_by_id(account_id)
    if account is None:
        raise AccountNotFoundError(f"Account {account_id} not found")

    if account.role == AccountType.ADMIN:
        raise ProtectedAccountError("Administrator accounts cannot be deleted")

    if account.cashier_id is not None:
        raise ProtectedAccountError("Cashier accounts cannot be deleted; suspend the account instead")

    if account.beneficiary_id is not None:
        beneficiary_id = account.beneficiary_id
        await session.execute(delete(Report).where(Report.account_id == account_id))
        await session.execute(
            delete(Account).where(Account.beneficiary_id == beneficiary_id)
        )
        await beneficiary_service.remove_cascade(session, beneficiary_id)
        return

    await repository.delete(account)
