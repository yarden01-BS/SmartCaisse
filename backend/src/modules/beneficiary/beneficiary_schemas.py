"""Schémas pour l'administration des bénéficiaires."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ...db.models import FingerStatus, Situation

BeneficiarySort = Literal["old", "recent"]


class BeneficiaryCreate(BaseModel):
    first_name: str = Field(min_length=1)
    last_name: str = Field(min_length=1)
    matricule: str = Field(pattern=r"^[A-Z]{2}\d{4}$")
    profession: str = Field(min_length=1)
    situation: Situation

    @field_validator("matricule", mode="before")
    @classmethod
    def normaliser_matricule(cls, valeur: object) -> object:
        """Accepte 'sa7206' ou ' sa7206 ' et stocke 'SA7206'."""
        if isinstance(valeur, str):
            return valeur.strip().upper().replace(" ", "")
        return valeur


class BeneficiaryUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1)
    last_name: str | None = Field(default=None, min_length=1)
    profession: str | None = Field(default=None, min_length=1)
    situation: Situation | None = None
    is_active: bool | None = None


class BeneficiaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    first_name: str
    last_name: str
    matricule: str
    profession: str
    situation: Situation
    is_active: bool
    finger_status: FingerStatus
    created_at: datetime
