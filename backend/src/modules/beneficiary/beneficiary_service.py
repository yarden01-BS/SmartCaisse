"""Logique métier pour l'administration des bénéficiaires."""

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...db.models import (
    Account,
    Beneficiary,
    FingerStatus,
    PurchaseOrder,
    Transaction,
)
from ..agent import agent_service
from .beneficiary_repo import BeneficiaryRepository
from .beneficiary_schemas import (
    BeneficiaryCreate,
    BeneficiaryResponse,
    BeneficiarySort,
    BeneficiaryUpdate,
)


class BeneficiaryNotFoundError(Exception):
    """Levée lorsqu'aucun bénéficiaire ne correspond à l'identifiant demandé."""


class MatriculeAlreadyExistsError(Exception):
    """Levée lorsque le matricule est déjà attribué à un autre bénéficiaire."""


class EnrollmentConflictError(Exception):
    """Levée lorsqu'une autre ressource est déjà en cours d'enrôlement."""


class BeneficiaryHasAccountError(Exception):
    """Levée lorsqu'on tente de supprimer un bénéficiaire ayant un compte."""


# Un bénéficiaire n'est utilisable que lorsque l'agent a confirmé son empreinte.
VALIDATED_FINGER_STATUSES = (FingerStatus.VALIDATED,)
PENDING_FINGER_STATUSES = (
    FingerStatus.FINGER_PENDING,
    FingerStatus.ENROLLING,
    FingerStatus.FAILED,
    FingerStatus.CANCELLED,
)


def _to_response(beneficiary: Beneficiary) -> BeneficiaryResponse:
    return BeneficiaryResponse.model_validate(beneficiary)


async def create(session: AsyncSession, data: BeneficiaryCreate) -> BeneficiaryResponse:
    """Crée un nouveau bénéficiaire actif."""
    repository = BeneficiaryRepository(session)
    matricule = data.matricule.strip().upper()
    if await repository.get_by_matricule(matricule) is not None:
        raise MatriculeAlreadyExistsError(f"Matricule {matricule} is already in use")

    beneficiary = Beneficiary(
        first_name=data.first_name,
        last_name=data.last_name,
        matricule=matricule,
        profession=data.profession,
        situation=data.situation,
        is_active=True,
        # Aucune validation ni gabarit n'existe avant la réponse de l'agent.
        finger_status=FingerStatus.FINGER_PENDING,
        fingerprint_template=None,
        enroll_expires_at=None,
    )
    return _to_response(await repository.add(beneficiary))


async def _list_by_statuses(
    session: AsyncSession,
    sort: BeneficiarySort,
    is_active: bool | None,
    statuses: tuple[FingerStatus, ...] | None,
) -> list[BeneficiaryResponse]:
    repository = BeneficiaryRepository(session)
    if statuses is None:
        beneficiaries = await repository.list_all(sort, is_active)
    else:
        beneficiaries = await repository.list_by_finger_status(
            sort, statuses, is_active
        )
    return [_to_response(beneficiary) for beneficiary in beneficiaries]


async def list_all(
    session: AsyncSession, sort: BeneficiarySort, is_active: bool | None
) -> list[BeneficiaryResponse]:
    """Renvoie les employés (bénéficiaires) triés et filtrés selon la demande."""
    return await _list_by_statuses(session, sort, is_active, None)


async def list_validated(
    session: AsyncSession, sort: BeneficiarySort, is_active: bool | None
) -> list[BeneficiaryResponse]:
    """Renvoie uniquement les bénéficiaires dont l'empreinte est validée."""
    repository = BeneficiaryRepository(session)
    beneficiaries = await repository.list_by_finger_status(
        sort, VALIDATED_FINGER_STATUSES, is_active, exclude_admin_accounts=True
    )
    return [_to_response(beneficiary) for beneficiary in beneficiaries]


async def list_pending(
    session: AsyncSession, sort: BeneficiarySort, is_active: bool | None
) -> list[BeneficiaryResponse]:
    """Renvoie les bénéficiaires en attente ou en échec d'enrôlement."""
    return await _list_by_statuses(session, sort, is_active, PENDING_FINGER_STATUSES)


async def get(session: AsyncSession, beneficiary_id: int) -> BeneficiaryResponse:
    """Renvoie un bénéficiaire ou lève BeneficiaryNotFoundError."""
    beneficiary = await BeneficiaryRepository(session).get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")
    return _to_response(beneficiary)


async def update(
    session: AsyncSession, beneficiary_id: int, data: BeneficiaryUpdate
) -> BeneficiaryResponse:
    """Applique les champs fournis à un bénéficiaire existant."""
    repository = BeneficiaryRepository(session)
    beneficiary = await repository.get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")

    changes = data.model_dump(exclude_unset=True)
    return _to_response(await repository.update(beneficiary, **changes))


async def suspend(session: AsyncSession, beneficiary_id: int) -> BeneficiaryResponse:
    """Marque un bénéficiaire comme inactif sans supprimer ses données."""
    repository = BeneficiaryRepository(session)
    beneficiary = await repository.get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")

    return _to_response(await repository.update(beneficiary, is_active=False))


async def remove_cascade(session: AsyncSession, beneficiary_id: int) -> None:
    """Supprime un bénéficiaire et toutes les données qui lui sont rattachées."""
    repository = BeneficiaryRepository(session)
    beneficiary = await repository.get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")

    comptes = (
        await session.execute(
            select(Account.id).where(Account.beneficiary_id == beneficiary_id)
        )
    ).scalars().all()
    if comptes:
        raise BeneficiaryHasAccountError(
            "Ce bénéficiaire est associé à un compte et ne peut pas être supprimé."
        )

    commandes = (
        await session.execute(
            select(PurchaseOrder.id).where(
                PurchaseOrder.beneficiary_id == beneficiary_id
            )
        )
    ).scalars().all()
    if commandes:
        await session.execute(
            delete(Transaction).where(Transaction.purchase_order_id.in_(commandes))
        )
        await session.execute(
            delete(PurchaseOrder).where(PurchaseOrder.id.in_(commandes))
        )

    await session.delete(beneficiary)
    await session.flush()


async def _has_enrolling_resource(
    session: AsyncSession,
    exclude_beneficiary_id: int | None = None,
    exclude_transaction_id: int | None = None,
) -> bool:
    stmt = select(Beneficiary.id).where(
        Beneficiary.finger_status == FingerStatus.ENROLLING
    )
    if exclude_beneficiary_id is not None:
        stmt = stmt.where(Beneficiary.id != exclude_beneficiary_id)
    result = await session.execute(stmt)
    if result.scalars().first() is not None:
        return True

    stmt = select(Transaction.id).where(
        Transaction.finger_status == FingerStatus.ENROLLING
    )
    if exclude_transaction_id is not None:
        stmt = stmt.where(Transaction.id != exclude_transaction_id)
    result = await session.execute(stmt)
    return result.scalars().first() is not None


async def start_enrollment(
    session: AsyncSession, beneficiary_id: int
) -> BeneficiaryResponse:
    beneficiary = await BeneficiaryRepository(session).get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")
    await agent_service.cleanup_expired_operations(session)
    if await _has_enrolling_resource(session, exclude_beneficiary_id=beneficiary_id):
        raise EnrollmentConflictError("Another resource is already enrolling")
    await agent_service.start_enrollment(session, beneficiary)
    return _to_response(beneficiary)


async def cancel_enrollment(
    session: AsyncSession, beneficiary_id: int
) -> BeneficiaryResponse:
    beneficiary = await BeneficiaryRepository(session).get_by_id(beneficiary_id)
    if beneficiary is None:
        raise BeneficiaryNotFoundError(f"Beneficiary {beneficiary_id} not found")
    await agent_service.cancel_operation("beneficiary", beneficiary_id)
    beneficiary.finger_status = FingerStatus.FINGER_PENDING
    beneficiary.enroll_expires_at = None
    await session.flush()
    return _to_response(beneficiary)
