"""Protocole WebSocket entre le backend et l'agent biométrique local.

Les messages sont volontairement simples et validés par Pydantic afin qu'un
agent hors service ou malveillant ne puisse pas injecter de commandes.
"""

from typing import Literal

from pydantic import BaseModel, Field

OperationName = Literal["enroll", "verify"]
ResourceKind = Literal["beneficiary", "transaction"]
ResultStatus = Literal[
    "success",
    "no_match",
    "no_finger",
    "timeout",
    "error",
    "cancelled",
]
ErrorCode = Literal[
    "no_reader",
    "reader_error",
    "capture_failed",
    "timeout",
    "invalid_request",
    "cancelled",
    "internal_error",
    "agent_disconnected",
]


class AgentError(BaseModel):
    code: ErrorCode
    message: str = ""


class AgentHello(BaseModel):
    type: Literal["hello"]
    agent_version: str | None = None
    mode: Literal["real", "mock"] | None = None


class AgentPing(BaseModel):
    type: Literal["ping"]
    ts: float | None = None


class AgentPong(BaseModel):
    type: Literal["pong"] = "pong"
    ts: float | None = None


class AgentResult(BaseModel):
    type: Literal["result"]
    request_id: str
    status: ResultStatus
    data: dict[str, object] | None = None
    error: AgentError | None = None


class CommandResource(BaseModel):
    kind: ResourceKind
    id: int


class AgentCommand(BaseModel):
    type: Literal["command"] = "command"
    request_id: str
    operation: OperationName
    resource: CommandResource
    timeout_ms: int = Field(gt=0)
    payload: dict[str, object] = Field(default_factory=dict)


class AgentCancel(BaseModel):
    type: Literal["cancel"] = "cancel"
    request_id: str
