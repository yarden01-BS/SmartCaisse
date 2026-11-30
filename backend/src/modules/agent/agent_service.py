"""Logique métier des opérations biométriques (WebSocket).

Le backend reste la seule source de vérité : l'agent local exécute une commande
et renvoie un résultat, puis le backend met à jour les statuts métier.

Un résultat peut arriver avant que la transaction SQL de la requête HTTP soit
validée (surtout en mode Mock, très rapide). L'application d'un résultat est donc
réessayée quelques instants, puis abandonnée proprement.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import logging
from datetime import UTC, datetime, timedelta
from enum import Enum

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.config import settings
from ...core.crypto import decrypt_template, encrypt_template
from ...db.database import SessionLocal
from ...db.models import Beneficiary, FingerStatus, PurchaseOrder, Transaction
from .agent_operations import (
    AgentOperationConflictError,
    PendingOperation,
    ResourceKind,
    operations,
)
from .agent_protocol import AgentError, AgentResult

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
OPERATION_TIMEOUT_SECONDS = settings.FINGERPRINT_OPERATION_TIMEOUT_SECONDS
RESULT_RETRY_ATTEMPTS = 40
RESULT_RETRY_DELAY_SECONDS = 0.05

_timeout_tasks: dict[str, asyncio.Task[None]] = {}


class ApplyOutcome(Enum):
    APPLIED = "applied"
    RETRY = "retry"
    OBSOLETE = "obsolete"


class AgentResourceNotFoundError(Exception):
    """La ressource biométrique demandée n'existe pas."""


class AgentReferenceMissingError(Exception):
    """Le bénéficiaire n'a pas encore de template de référence."""


async def _get_beneficiary(
    session: AsyncSession, beneficiary_id: int
) -> Beneficiary | None:
    result = await session.execute(
        select(Beneficiary).where(Beneficiary.id == beneficiary_id)
    )
    return result.scalars().first()


async def _get_transaction(
    session: AsyncSession, transaction_id: int
) -> Transaction | None:
    result = await session.execute(
        select(Transaction).where(Transaction.id == transaction_id)
    )
    return result.scalars().first()


def _is_expired(resource: Beneficiary | Transaction) -> bool:
    expires = resource.enroll_expires_at
    return expires is not None and expires < datetime.now(UTC)


async def _reference_template(
    session: AsyncSession, transaction: Transaction
) -> bytes | None:
    """Renvoie le template déchiffré du bénéficiaire de la transaction."""
    result = await session.execute(
        select(PurchaseOrder).where(PurchaseOrder.id == transaction.purchase_order_id)
    )
    order = result.scalars().first()
    if order is None:
        raise AgentResourceNotFoundError("Purchase order not found")

    result = await session.execute(
        select(Beneficiary).where(Beneficiary.id == order.beneficiary_id)
    )
    beneficiary = result.scalars().first()
    if beneficiary is None or not beneficiary.fingerprint_template:
        return None
    return decrypt_template(beneficiary.fingerprint_template)


async def cleanup_expired_operations(session: AsyncSession) -> None:
    """Clôt les opérations ``enrolling`` sans échéance valide.

    Remplace l'ancien nettoyage fait par le polling : au redémarrage du backend,
    les opérations en mémoire sont perdues et les lignes persistées restent
    ``enrolling``. Elles sont marquées ``failed`` avant toute nouvelle commande.
    """
    now = datetime.now(UTC)
    # Bénéficiaires expirés : marqués échoués.
    result = await session.execute(
        select(Beneficiary).where(
            Beneficiary.finger_status == FingerStatus.ENROLLING,
            or_(Beneficiary.enroll_expires_at.is_(None), Beneficiary.enroll_expires_at < now),
        )
    )
    for resource in result.scalars().all():
        resource.finger_status = FingerStatus.FAILED
        resource.enroll_expires_at = None

    # Transactions expirées : supprimées (pas de stockage d'échec).
    result = await session.execute(
        select(Transaction).where(
            Transaction.finger_status == FingerStatus.ENROLLING,
            or_(Transaction.enroll_expires_at.is_(None), Transaction.enroll_expires_at < now),
        )
    )
    for resource in result.scalars().all():
        await session.delete(resource)
    await session.flush()


async def start_enrollment(
    session: AsyncSession, beneficiary: Beneficiary
) -> PendingOperation:
    """Passe le bénéficiaire en ``enrolling`` et envoie la commande d'enrôlement."""
    logger.info(
        "Requesting fingerprint enrollment for beneficiary %s (timeout=%ss)",
        beneficiary.id,
        OPERATION_TIMEOUT_SECONDS,
    )
    beneficiary.finger_status = FingerStatus.ENROLLING
    beneficiary.enroll_expires_at = datetime.now(UTC) + timedelta(
        seconds=OPERATION_TIMEOUT_SECONDS
    )
    await session.flush()

    pending = await operations.start(
        "enroll",
        "beneficiary",
        beneficiary.id,
        {
            "first_name": beneficiary.first_name,
            "last_name": beneficiary.last_name,
        },
        OPERATION_TIMEOUT_SECONDS,
    )
    _schedule_timeout(pending)
    return pending


async def start_verification(
    session: AsyncSession, transaction: Transaction
) -> PendingOperation:
    """Envoie la commande de vérification avec le template de référence."""
    if transaction.finger_status != FingerStatus.ENROLLING or _is_expired(transaction):
        raise AgentOperationConflictError("Transaction is not enrolling or expired")

    reference = await _reference_template(session, transaction)
    if reference is None:
        raise AgentReferenceMissingError("Reference template not found")

    logger.info(
        "Requesting fingerprint verification for transaction %s (timeout=%ss)",
        transaction.id,
        OPERATION_TIMEOUT_SECONDS,
    )
    pending = await operations.start(
        "verify",
        "transaction",
        transaction.id,
        {"reference_template": base64.b64encode(reference).decode("ascii")},
        OPERATION_TIMEOUT_SECONDS,
    )
    _schedule_timeout(pending)
    return pending


async def cancel_operation(resource_kind: ResourceKind, resource_id: int) -> bool:
    """Abandonne l'opération en cours pour une ressource, si elle existe."""
    pending = operations.pop_for_resource(resource_kind, resource_id)
    if pending is None:
        return False
    _forget_timeout(pending.request_id)
    await operations.cancel(pending)
    return True


def _timeout_result(pending: PendingOperation) -> AgentResult:
    return AgentResult(
        type="result",
        request_id=pending.request_id,
        status="timeout",
        error=AgentError(code="timeout", message="Biometric operation timed out"),
    )


def _disconnected_result(pending: PendingOperation) -> AgentResult:
    return AgentResult(
        type="result",
        request_id=pending.request_id,
        status="error",
        error=AgentError(
            code="agent_disconnected",
            message="Biometric agent disconnected during the operation",
        ),
    )


async def handle_result(session: AsyncSession, result: AgentResult) -> bool:
    """Applique un résultat ; renvoie ``False`` pour un doublon ou un inconnu."""
    pending = operations.pop(result.request_id)
    if pending is None:
        logger.info(
            "Ignored unknown or duplicate biometric result %s", result.request_id
        )
        return False

    outcome = await _apply_with_retry(session, pending, result)
    if outcome is ApplyOutcome.RETRY:
        logger.warning(
            "Biometric resource %s:%s was not visible; failure will be retried",
            pending.resource_kind,
            pending.resource_id,
        )
        _schedule_late_failure(pending)
    return outcome is ApplyOutcome.APPLIED


async def apply_result(
    session: AsyncSession,
    pending: PendingOperation,
    result: AgentResult,
) -> ApplyOutcome:
    """Met à jour la ressource concernée, de façon idempotente."""
    if result.status != "success" and result.status != "no_match":
        return await _mark_failed(session, pending)

    if pending.operation == "enroll":
        beneficiary = await _get_beneficiary(session, pending.resource_id)
        if beneficiary is None:
            return ApplyOutcome.RETRY
        if beneficiary.finger_status != FingerStatus.ENROLLING:
            return ApplyOutcome.OBSOLETE

        if _is_expired(beneficiary) or result.status != "success":
            beneficiary.finger_status = FingerStatus.FAILED
        else:
            template = (result.data or {}).get("template")
            if not isinstance(template, str) or not template:
                beneficiary.finger_status = FingerStatus.FAILED
            else:
                try:
                    beneficiary.fingerprint_template = encrypt_template(
                        base64.b64decode(template, validate=True)
                    )
                    beneficiary.finger_status = FingerStatus.VALIDATED
                except (binascii.Error, ValueError):
                    logger.warning(
                        "Invalid fingerprint template returned for beneficiary %s",
                        beneficiary.id,
                    )
                    beneficiary.finger_status = FingerStatus.FAILED
        beneficiary.enroll_expires_at = None
        await session.flush()
        _forget_timeout(pending.request_id)
        return ApplyOutcome.APPLIED

    transaction = await _get_transaction(session, pending.resource_id)
    if transaction is None:
        return ApplyOutcome.RETRY
    if transaction.finger_status != FingerStatus.ENROLLING:
        return ApplyOutcome.OBSOLETE

    if _is_expired(transaction):
        await session.delete(transaction)
    elif result.status == "success":
        transaction.finger_status = FingerStatus.VALIDATED
        transaction.enroll_expires_at = None
    else:
        # Échec de vérification : on annule la transaction pour ne pas la stocker.
        await session.delete(transaction)

    await session.flush()
    _forget_timeout(pending.request_id)
    return ApplyOutcome.APPLIED


async def _mark_failed(
    session: AsyncSession, pending: PendingOperation
) -> ApplyOutcome:
    """Marque une opération en échec technique, sans dépendre d'une lecture."""
    if pending.resource_kind == "beneficiary":
        resource = await _get_beneficiary(session, pending.resource_id)
    else:
        resource = await _get_transaction(session, pending.resource_id)

    if resource is None:
        return ApplyOutcome.RETRY
    if resource.finger_status != FingerStatus.ENROLLING:
        return ApplyOutcome.OBSOLETE

    if pending.resource_kind == "transaction":
        await session.delete(resource)
    else:
        resource.finger_status = FingerStatus.FAILED
        resource.enroll_expires_at = None
    await session.flush()
    _forget_timeout(pending.request_id)
    return ApplyOutcome.APPLIED


async def _apply_with_retry(
    session: AsyncSession,
    pending: PendingOperation,
    result: AgentResult,
) -> ApplyOutcome:
    for _ in range(RESULT_RETRY_ATTEMPTS):
        outcome = await apply_result(session, pending, result)
        if outcome is not ApplyOutcome.RETRY:
            return outcome
        await asyncio.sleep(RESULT_RETRY_DELAY_SECONDS)
    return ApplyOutcome.RETRY


async def handle_disconnect(
    session: AsyncSession, pending_operations: list[PendingOperation]
) -> None:
    """Clôt immédiatement les opérations d'un agent qui vient de se déconnecter."""
    for pending in pending_operations:
        await _apply_with_retry(session, pending, _disconnected_result(pending))


def _schedule_timeout(pending: PendingOperation) -> None:
    task = asyncio.create_task(_expire_operation(pending))
    _timeout_tasks[pending.request_id] = task


def _forget_timeout(request_id: str) -> None:
    task = _timeout_tasks.pop(request_id, None)
    if task is not None and task is not asyncio.current_task():
        task.cancel()


def _schedule_late_failure(pending: PendingOperation) -> None:
    """Dernier filet de sécurité si la ressource reste invisible après les essais."""
    asyncio.create_task(_late_failure(pending))


async def _late_failure(pending: PendingOperation) -> None:
    await asyncio.sleep(5)
    try:
        async with SessionLocal() as session, session.begin():
            await apply_result(session, pending, _timeout_result(pending))
    except Exception:  # pragma: no cover - dépend de la base de données
        logger.exception(
            "Could not mark biometric operation %s as failed", pending.request_id
        )


async def _expire_operation(pending: PendingOperation) -> None:
    try:
        await asyncio.sleep(pending.timeout_seconds)
    except asyncio.CancelledError:
        return

    current = operations.pop(pending.request_id)
    if current is None:
        return

    await operations.cancel(current)
    try:
        async with SessionLocal() as session, session.begin():
            await apply_result(session, current, _timeout_result(current))
    except Exception:  # pragma: no cover - dépend de la base de données
        logger.exception("Could not expire biometric operation %s", current.request_id)
