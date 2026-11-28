"""Point d'entrée WebSocket de l'agent biométrique local.

L'agent initiateur se connecte à ``/agent/ws`` avec l'en-tête ``X-Agent-Key``.
Le backend lui envoie des commandes et reçoit des résultats corrélés par
``request_id``.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from ...core.config import settings
from ...db.database import SessionLocal
from . import agent_protocol, agent_service
from .agent_deps import agent_key_is_valid
from .agent_operations import AgentConnection, operations

logger = logging.getLogger(__name__)

AUTH_CLOSE_CODE = 4401
HEARTBEAT_TIMEOUT_SECONDS = settings.AGENT_HEARTBEAT_TIMEOUT_SECONDS

router = APIRouter(prefix="/agent", tags=["agent"])


async def _handle_message(connection: AgentConnection, raw: dict[str, Any]) -> None:
    message_type = raw.get("type")

    if message_type == "ping":
        await connection.send(
            agent_protocol.AgentPong(ts=raw.get("ts")).model_dump()
        )
        return

    if message_type == "hello":
        hello = agent_protocol.AgentHello.model_validate(raw)
        logger.info(
            "Biometric agent connected (mode=%s, version=%s)",
            hello.mode,
            hello.agent_version,
        )
        return

    if message_type == "result":
        result = agent_protocol.AgentResult.model_validate(raw)
        async with SessionLocal() as session, session.begin():
            applied = await agent_service.handle_result(session, result)
        if not applied:
            logger.info("Ignored biometric result %s", result.request_id)
        return

    logger.warning("Unknown biometric agent message type: %r", message_type)


@router.websocket("/ws")
async def agent_websocket(websocket: WebSocket) -> None:
    # Accepte d'abord pour que le client reçoive un vrai code de fermeture
    # WebSocket (4401) au lieu d'un HTTP 403 pendant le handshake.
    await websocket.accept()
    if not agent_key_is_valid(websocket.headers.get("x-agent-key")):
        await websocket.close(code=AUTH_CLOSE_CODE, reason="Invalid agent key")
        return

    connection, replaced = await operations.connect(websocket)
    if replaced:
        async with SessionLocal() as session, session.begin():
            await agent_service.handle_disconnect(session, replaced)

    try:
        while True:
            raw = await asyncio.wait_for(
                websocket.receive_json(), timeout=HEARTBEAT_TIMEOUT_SECONDS
            )
            if not isinstance(raw, dict):
                logger.warning("Ignored non-object biometric agent message")
                continue
            try:
                await _handle_message(connection, raw)
            except ValidationError:
                logger.warning("Ignored invalid biometric agent message")
    except TimeoutError:
        logger.info("Biometric agent heartbeat timeout")
    except WebSocketDisconnect:
        logger.info("Biometric agent disconnected")
    except Exception:  # pragma: no cover - transport inattendu
        logger.exception("Biometric agent connection failed")
    finally:
        pending = operations.disconnect(connection)
        if pending:
            async with SessionLocal() as session, session.begin():
                await agent_service.handle_disconnect(session, pending)
