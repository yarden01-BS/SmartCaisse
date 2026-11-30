"""Schémas pour l'administration des comptes utilisateurs."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from ...db.models import AccountType, Cashier

AccountRole = Literal["admin", "cashier"]
ProfileType = Literal["beneficiary", "cashier"]


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    role: AccountType
    is_active: bool
    nom: str
    prenom: str
    matricule: str | None = None
    profession: str | None = None
    company: str | None = None


class AccountCreate(BaseModel):
    profile_type: ProfileType
    profile_id: int
    email: EmailStr
    password: str = Field(min_length=1)
    is_active: bool = True


class CashierCreate(BaseModel):
    first_name: str = Field(min_length=1)
    last_name: str = Field(min_length=1)
    company: str = Field(min_length=1)
    is_active: bool = True


class CashierUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1)
    last_name: str | None = Field(default=None, min_length=1)
    company: str | None = Field(default=None, min_length=1)


class CashierResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    first_name: str
    last_name: str
    company: str
    is_active: bool
    has_account: bool = False


class AccountUpdate(BaseModel):
    nom: str | None = Field(default=None, min_length=1)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=1)
    is_active: bool | None = None
    matricule: str | None = Field(default=None, pattern=r"^[A-Z]{2}\d{4}$")
    profession: str | None = None
    company: str | None = Field(default=None, min_length=1)
