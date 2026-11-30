"""Logique métier pour le profil de l'utilisateur authentifié."""

from sqlalchemy.ext.asyncio import AsyncSession

import time

from ...core.security import hash_password, verify_password
from ...db.models import Account, AccountType
from .users_repo import UserRepository
from .users_schemas import (
    BeneficiaryProfile,
    CashierProfile,
    PasswordChangeRequest,
    UserProfileResponse,
)

_PASSWORD_ATTEMPTS: dict[int, list[float]] = {}
_MAX_ATTEMPTS = 5
_WINDOW_SECONDS = 300


class AccountNotFoundError(Exception):
    """Levée lorsque le jeton pointe vers un compte supprimé ou inactif."""


def _to_response(account: Account) -> UserProfileResponse:
    profile: BeneficiaryProfile | CashierProfile | None = None
    if account.beneficiary is not None:
        profile = BeneficiaryProfile.model_validate(account.beneficiary)
    elif account.cashier is not None:
        profile = CashierProfile.model_validate(account.cashier)

    return UserProfileResponse(
        account_id=account.id,
        email=account.email,
        role=account.role,
        is_active=account.is_active,
        profile=profile,
    )


async def get_profile(session: AsyncSession, account_id: int) -> UserProfileResponse:
    """Renvoie le profil appartenant au compte authentifié donné."""
    account = await UserRepository(session).get_with_profile(account_id)

    if account is None or not account.is_active:
        raise AccountNotFoundError("Account not found or inactive")

    return _to_response(account)


class CurrentPasswordError(Exception):
    """Mot de passe actuel incorrect."""


class PasswordMismatchError(Exception):
    """La confirmation ne correspond pas au nouveau mot de passe."""


class WeakPasswordError(Exception):
    """Le nouveau mot de passe ne respecte pas les règles."""


class RateLimitError(Exception):
    """Trop de tentatives de changement de mot de passe."""


def _rate_limit_check(account_id: int) -> None:
    now = time.time()
    attempts = [t for t in _PASSWORD_ATTEMPTS.get(account_id, []) if now - t < _WINDOW_SECONDS]
    if len(attempts) >= _MAX_ATTEMPTS:
        raise RateLimitError("Too many attempts, try again later")
    attempts.append(now)
    _PASSWORD_ATTEMPTS[account_id] = attempts


async def change_password(
    session: AsyncSession, account_id: int, data: PasswordChangeRequest
) -> None:
    repository = UserRepository(session)
    account = await repository.get_with_profile(account_id)
    if account is None or not account.is_active:
        raise AccountNotFoundError("Account not found or inactive")
    if account.role != AccountType.ADMIN:
        raise AccountNotFoundError("Account not found or inactive")

    _rate_limit_check(account_id)

    if not verify_password(data.current_password, account.password_hash):
        raise CurrentPasswordError("Current password is incorrect")

    if data.new_password != data.confirm_password:
        raise PasswordMismatchError("Passwords do not match")

    if len(data.new_password) < 8 or not any(c.isalpha() for c in data.new_password) or not any(c.isdigit() for c in data.new_password):
        raise WeakPasswordError("Password must be at least 8 characters with letters and numbers")

    if data.new_password == data.current_password:
        raise WeakPasswordError("New password must be different from current password")

    account.password_hash = hash_password(data.new_password)
    await session.flush()
