"""Accès à la base de données pour les bénéficiaires."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sqlalchemy import or_

from ...db.base_repo import BaseRepository
from ...db.models import Account, AccountType, Beneficiary, FingerStatus
from .beneficiary_schemas import BeneficiarySort


class BeneficiaryRepository(BaseRepository[Beneficiary]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Beneficiary)

    async def get_by_id(self, beneficiary_id: int) -> Beneficiary | None:
        result = await self._session.execute(
            select(Beneficiary).where(Beneficiary.id == beneficiary_id)
        )
        return result.scalars().first()

    async def get_by_matricule(self, matricule: str) -> Beneficiary | None:
        result = await self._session.execute(
            select(Beneficiary).where(Beneficiary.matricule == matricule)
        )
        return result.scalars().first()

    async def list_all(
        self, sort: BeneficiarySort, is_active: bool | None
    ) -> list[Beneficiary]:
        """Liste les bénéficiaires, filtrés par statut et triés par date de création."""
        return await self.list_by_finger_status(sort, None, is_active)

    async def list_by_finger_status(
        self,
        sort: BeneficiarySort,
        statuses: Sequence[FingerStatus] | None,
        is_active: bool | None = None,
        exclude_admin_accounts: bool = False,
    ) -> list[Beneficiary]:
        """Liste les bénéficiaires dont le statut biométrique est demandé."""
        query = select(Beneficiary)
        if exclude_admin_accounts:
            query = query.outerjoin(Account, Account.beneficiary_id == Beneficiary.id).where(
                or_(Account.id.is_(None), Account.role != AccountType.ADMIN)
            )
        if statuses is not None:
            query = query.where(Beneficiary.finger_status.in_(statuses))
        if is_active is not None:
            query = query.where(Beneficiary.is_active == is_active)

        if sort == "recent":
            query = query.order_by(Beneficiary.created_at.desc(), Beneficiary.id.desc())
        else:
            query = query.order_by(Beneficiary.created_at.asc(), Beneficiary.id.asc())

        result = await self._session.execute(query)
        return list(result.scalars().all())
