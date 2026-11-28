"""Gestionnaire en mémoire des opérations biométriques.

Un seul agent (un seul lecteur physique) et une seule opération à la fois sont
autorisés. Les limites de cette première version sont assumées :

- l'état des opérations en cours vit en mémoire : un redémarrage du backend les
  perd, et les ressources concernées retombent alors sur leur expiration
  persistée (``enroll_expires_at``) ;
- un déploiement multi-worker nécessiterait un stockage partagé (Redis ou
  équivalent), volontairement exclu pour cette version.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Literal

from fastapi import WebSocket

from .agent_protocol import AgentCancel, AgentCommand

logger = logging.getLogger(__name__)

OperationName = Literal["enroll", "verify"]
ResourceKind = Literal["beneficiary", "transaction"]


class AgentUnavailableError(Exception):
    """Aucun agent biométrique n'est connecté au backend."""


class AgentOperationConflictError(Exception):
    """Une opération biométrique incompatible est déjà en cours."""


@dataclass
class PendingOperation:
    """Opération envoyée à l'agent et en attente de son résultat."""

    request_id: str
    operation: OperationName
    resource_kind: ResourceKind
    resource_id: int
    timeout_seconds: float
    created_at: float
    connection_id: str


@dataclass
class AgentConnection:
    """Connexion WebSocket d'un agent, avec sérialisation des envois."""

    connection_id: str
    websocket: WebSocket
    _send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def send(self, message: dict[str, Any]) -> None:
        async with self._send_lock:
            await self.websocket.send_json(message)


class AgentOperationManager:
    """Coordonne la connexion de l'agent et les commandes en attente."""

    def __init__(self) -> None:
        self._connection: AgentConnection | None = None
        self._pending: dict[str, PendingOperation] = {}
        self._active_request_id: str | None = None

    @property
    def is_connected(self) -> bool:
        return self._connection is not None

    @property
    def pending_count(self) -> int:
        return len(self._pending)

    @property
    def active_request_id(self) -> str | None:
        return self._active_request_id

    def reset(self) -> None:
        """Réinitialise l'état (utilisé par les tests et les redémarrages)."""
        self._connection = None
        self._pending.clear()
        self._active_request_id = None

    async def connect(
        self, websocket: WebSocket
    ) -> tuple[AgentConnection, list[PendingOperation]]:
        """Enregistre la connexion et remplace l'agent précédent le cas échéant."""
        replaced: list[PendingOperation] = []
        if self._connection is not None:
            previous = self._connection
            replaced = self.pop_for_connection(previous.connection_id)
            try:
                await previous.websocket.close(
                    code=4001, reason="Replaced by a new agent connection"
                )
            except Exception:  # pragma: no cover - fermeture best effort
                logger.debug("Could not close the previous agent connection")

        connection = AgentConnection(
            connection_id=uuid.uuid4().hex,
            websocket=websocket,
        )
        self._connection = connection
        return connection, replaced

    def disconnect(self, connection: AgentConnection) -> list[PendingOperation]:
        """Retire la connexion et renvoie ses opérations encore en attente."""
        if (
            self._connection is not None
            and self._connection.connection_id == connection.connection_id
        ):
            self._connection = None
        return self.pop_for_connection(connection.connection_id)

    async def start(
        self,
        operation: OperationName,
        resource_kind: ResourceKind,
        resource_id: int,
        payload: dict[str, Any],
        timeout_seconds: float,
    ) -> PendingOperation:
        """Envoie une commande à l'agent et mémorise l'opération en attente."""
        if self._connection is None:
            raise AgentUnavailableError("No biometric agent is connected")
        if self._active_request_id is not None:
            raise AgentOperationConflictError(
                "A biometric operation is already in progress"
            )

        request_id = uuid.uuid4().hex
        command = AgentCommand(
            request_id=request_id,
            operation=operation,
            resource={"kind": resource_kind, "id": resource_id},
            timeout_ms=int(timeout_seconds * 1000),
            payload=payload,
        )

        # Enregistre l'opération avant l'envoi : un agent très rapide (mock)
        # peut répondre avant que l'envoi ne rende la main.
        pending = PendingOperation(
            request_id=request_id,
            operation=operation,
            resource_kind=resource_kind,
            resource_id=resource_id,
            timeout_seconds=timeout_seconds,
            created_at=time.monotonic(),
            connection_id=self._connection.connection_id,
        )
        self._pending[request_id] = pending
        self._active_request_id = request_id

        try:
            await self._connection.send(command.model_dump())
        except Exception:
            self.pop(request_id)
            raise
        return pending

    def get(self, request_id: str) -> PendingOperation | None:
        return self._pending.get(request_id)

    def pop(self, request_id: str) -> PendingOperation | None:
        """Retire une opération ; un doublon de résultat renvoie ``None``."""
        pending = self._pending.pop(request_id, None)
        if pending is not None and self._active_request_id == request_id:
            self._active_request_id = None
        return pending

    def pop_for_resource(
        self, resource_kind: ResourceKind, resource_id: int
    ) -> PendingOperation | None:
        for request_id, pending in list(self._pending.items()):
            if (
                pending.resource_kind == resource_kind
                and pending.resource_id == resource_id
            ):
                return self.pop(request_id)
        return None

    def pop_for_connection(self, connection_id: str) -> list[PendingOperation]:
        request_ids = [
            request_id
            for request_id, pending in self._pending.items()
            if pending.connection_id == connection_id
        ]
        return [
            pending
            for request_id in request_ids
            if (pending := self.pop(request_id)) is not None
        ]

    async def cancel(self, pending: PendingOperation) -> None:
        """Demande à l'agent d'abandonner une opération (best effort)."""
        connection = self._connection
        if connection is None or connection.connection_id != pending.connection_id:
            return
        try:
            await connection.send(
                AgentCancel(request_id=pending.request_id).model_dump()
            )
        except Exception:  # pragma: no cover - connexion déjà perdue
            logger.debug("Could not send cancel for %s", pending.request_id)


operations = AgentOperationManager()
