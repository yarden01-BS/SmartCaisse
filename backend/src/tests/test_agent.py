"""Tests du canal WebSocket et des statuts biométriques."""

import asyncio
import base64
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from src.core.config import settings
from src.db.models import FingerStatus
from src.main import app
from src.modules.agent import agent_router, agent_service
from src.modules.agent.agent_deps import agent_key_is_valid
from src.modules.agent.agent_operations import (
    AgentOperationConflictError,
    AgentUnavailableError,
    PendingOperation,
    operations,
)
from src.modules.agent.agent_protocol import AgentResult

AGENT_HEADERS = {"X-Agent-Key": settings.AGENT_API_KEY}


class FakeWebSocket:
    """Double minimal d'un WebSocket Starlette."""

    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []
        self.closed: tuple[int, str] | None = None

    async def send_json(self, message: dict[str, Any]) -> None:
        self.sent.append(message)

    async def close(self, code: int = 1000, reason: str = "") -> None:
        self.closed = (code, reason)


class FakeTransaction:
    async def __aenter__(self) -> None:
        return None

    async def __aexit__(self, *args: object) -> bool:
        return False


class FakeScalars:
    def __init__(self, rows: list[Any]) -> None:
        self.rows = rows

    def all(self) -> list[Any]:
        return self.rows


class FakeResult:
    def __init__(self, rows: list[Any]) -> None:
        self.rows = rows

    def scalars(self) -> FakeScalars:
        return FakeScalars(self.rows)


class FakeSession:
    """Session SQLAlchemy factice, sans connexion à la base."""

    async def __aenter__(self) -> "FakeSession":
        return self

    async def __aexit__(self, *args: object) -> bool:
        return False

    def begin(self) -> FakeTransaction:
        return FakeTransaction()

    async def flush(self) -> None:
        return None


class CleanupSession(FakeSession):
    """Session renvoyant des lignes `enrolling` obsolètes."""

    def __init__(self, rows: list[Any]) -> None:
        self.rows = rows
        self.flushed = False

    async def execute(self, statement: Any) -> FakeResult:
        return FakeResult(self.rows)

    async def flush(self) -> None:
        self.flushed = True


@pytest.fixture(autouse=True)
def reset_operations() -> Iterator[None]:
    operations.reset()
    yield
    operations.reset()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def make_pending(**changes: Any) -> PendingOperation:
    values: dict[str, Any] = {
        "request_id": "request-1",
        "operation": "enroll",
        "resource_kind": "beneficiary",
        "resource_id": 5,
        "timeout_seconds": 5,
        "created_at": 0.0,
        "connection_id": "connection-1",
    }
    values.update(changes)
    return PendingOperation(**values)


def make_result(**changes: Any) -> AgentResult:
    values: dict[str, Any] = {
        "type": "result",
        "request_id": "request-1",
        "status": "success",
    }
    values.update(changes)
    return AgentResult(**values)


def test_failed_status_is_available() -> None:
    assert FingerStatus.FAILED.value == "failed"


def test_operation_timeout_is_forty_five_seconds() -> None:
    assert settings.FINGERPRINT_OPERATION_TIMEOUT_SECONDS == 45
    assert agent_service.OPERATION_TIMEOUT_SECONDS == 45


def test_cleanup_marks_stale_enrolling_as_failed() -> None:
    stale = SimpleNamespace(
        id=1,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
    )
    session = CleanupSession([stale])

    asyncio.run(agent_service.cleanup_expired_operations(session))

    assert stale.finger_status is FingerStatus.FAILED
    assert stale.enroll_expires_at is None
    assert session.flushed is True


def test_agent_key_validation() -> None:
    assert agent_key_is_valid(settings.AGENT_API_KEY) is True
    assert agent_key_is_valid("wrong") is False
    assert agent_key_is_valid(None) is False


def test_websocket_rejects_invalid_key(client: TestClient) -> None:
    with (
        pytest.raises(WebSocketDisconnect) as excinfo,
        client.websocket_connect(
            "/agent/ws", headers={"X-Agent-Key": "wrong"}
        ) as websocket,
    ):
        websocket.receive_json()
    assert excinfo.value.code == agent_router.AUTH_CLOSE_CODE


def test_websocket_answers_ping(client: TestClient) -> None:
    with client.websocket_connect("/agent/ws", headers=AGENT_HEADERS) as websocket:
        websocket.send_json({"type": "ping", "ts": 12.5})
        assert websocket.receive_json() == {"type": "pong", "ts": 12.5}


def test_websocket_forwards_result(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    received: list[AgentResult] = []

    async def fake_handle(session: Any, result: AgentResult) -> bool:
        received.append(result)
        return True

    monkeypatch.setattr(agent_router, "SessionLocal", FakeSession)
    monkeypatch.setattr(agent_service, "handle_result", fake_handle)

    with client.websocket_connect("/agent/ws", headers=AGENT_HEADERS) as websocket:
        websocket.send_json(
            {
                "type": "result",
                "request_id": "request-1",
                "status": "success",
                "data": {"template": "AA=="},
            }
        )
        websocket.send_json({"type": "ping"})
        websocket.receive_json()

    assert [result.request_id for result in received] == ["request-1"]
    assert received[0].status == "success"


def test_websocket_ignores_invalid_result(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    received: list[AgentResult] = []

    async def fake_handle(session: Any, result: AgentResult) -> bool:
        received.append(result)
        return True

    monkeypatch.setattr(agent_router, "SessionLocal", FakeSession)
    monkeypatch.setattr(agent_service, "handle_result", fake_handle)

    with client.websocket_connect("/agent/ws", headers=AGENT_HEADERS) as websocket:
        websocket.send_json({"type": "result", "request_id": "bad", "status": "nope"})
        websocket.send_json({"type": "ping"})
        websocket.receive_json()

    assert received == []


def test_start_requires_connected_agent() -> None:
    with pytest.raises(AgentUnavailableError):
        asyncio.run(operations.start("enroll", "beneficiary", 5, {}, 5))


def test_only_one_operation_at_a_time() -> None:
    async def scenario() -> None:
        websocket = FakeWebSocket()
        await operations.connect(websocket)
        pending = await operations.start("enroll", "beneficiary", 5, {}, 5)
        assert websocket.sent[0]["request_id"] == pending.request_id
        assert websocket.sent[0]["type"] == "command"
        with pytest.raises(AgentOperationConflictError):
            await operations.start("enroll", "beneficiary", 6, {}, 5)

    asyncio.run(scenario())


def test_start_enrollment_sends_the_configured_deadline() -> None:
    async def scenario() -> None:
        websocket = FakeWebSocket()
        await operations.connect(websocket)
        beneficiary = SimpleNamespace(
            id=5,
            first_name="Jane",
            last_name="Doe",
            finger_status=FingerStatus.FINGER_PENDING,
            enroll_expires_at=None,
            fingerprint_template=None,
        )

        await agent_service.start_enrollment(FakeSession(), beneficiary)
        command = websocket.sent[0]

        assert command["operation"] == "enroll"
        assert command["payload"] == {"first_name": "Jane", "last_name": "Doe"}
        assert command["timeout_ms"] == 45_000
        assert beneficiary.finger_status is FingerStatus.ENROLLING
        assert beneficiary.enroll_expires_at is not None

        await agent_service.cancel_operation("beneficiary", beneficiary.id)

    asyncio.run(scenario())


def test_disconnect_returns_pending_operations() -> None:
    async def scenario() -> None:
        websocket = FakeWebSocket()
        connection, replaced = await operations.connect(websocket)
        assert replaced == []
        pending = await operations.start("enroll", "beneficiary", 5, {}, 5)

        returned = operations.disconnect(connection)
        assert returned == [pending]
        assert operations.is_connected is False

    asyncio.run(scenario())


def test_reconnect_replaces_previous_agent() -> None:
    async def scenario() -> None:
        first = FakeWebSocket()
        await operations.connect(first)
        pending = await operations.start("enroll", "beneficiary", 5, {}, 5)

        second = FakeWebSocket()
        _, replaced = await operations.connect(second)

        assert replaced == [pending]
        assert first.closed is not None
        assert first.closed[0] == 4001
        assert operations.is_connected is True

    asyncio.run(scenario())


def test_unknown_result_is_ignored() -> None:
    async def scenario() -> None:
        applied = await agent_service.handle_result(FakeSession(), make_result())
        assert applied is False

    asyncio.run(scenario())


def test_duplicate_result_is_applied_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    beneficiary = SimpleNamespace(
        id=5,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        fingerprint_template=None,
    )

    async def fake_beneficiary(session: Any, beneficiary_id: int) -> Any:
        return beneficiary

    monkeypatch.setattr(agent_service, "_get_beneficiary", fake_beneficiary)

    async def scenario() -> tuple[bool, bool]:
        websocket = FakeWebSocket()
        await operations.connect(websocket)
        pending = await operations.start("enroll", "beneficiary", 5, {}, 5)
        result = make_result(
            request_id=pending.request_id,
            data={"template": base64.b64encode(b"template").decode("ascii")},
        )
        first = await agent_service.handle_result(FakeSession(), result)
        second = await agent_service.handle_result(FakeSession(), result)
        return first, second

    first, second = asyncio.run(scenario())
    assert first is True
    assert second is False
    assert beneficiary.finger_status is FingerStatus.VALIDATED


def test_apply_enroll_failure_marks_failed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    beneficiary = SimpleNamespace(
        id=5,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        fingerprint_template=None,
    )

    async def fake_beneficiary(session: Any, beneficiary_id: int) -> Any:
        return beneficiary

    monkeypatch.setattr(agent_service, "_get_beneficiary", fake_beneficiary)

    outcome = asyncio.run(
        agent_service.apply_result(
            FakeSession(), make_pending(), make_result(status="no_finger")
        )
    )

    assert outcome is agent_service.ApplyOutcome.APPLIED
    assert beneficiary.finger_status is FingerStatus.FAILED
    assert beneficiary.enroll_expires_at is None


def test_enrollment_timeout_marks_beneficiary_failed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    beneficiary = SimpleNamespace(
        id=5,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        fingerprint_template=None,
    )

    async def fake_beneficiary(session: Any, beneficiary_id: int) -> Any:
        return beneficiary

    monkeypatch.setattr(agent_service, "_get_beneficiary", fake_beneficiary)

    outcome = asyncio.run(
        agent_service.apply_result(
            FakeSession(), make_pending(), make_result(status="timeout")
        )
    )

    assert outcome is agent_service.ApplyOutcome.APPLIED
    assert beneficiary.finger_status is FingerStatus.FAILED
    assert beneficiary.fingerprint_template is None
    assert beneficiary.enroll_expires_at is None


def test_apply_obsolete_result_is_ignored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    beneficiary = SimpleNamespace(
        id=5,
        finger_status=FingerStatus.VALIDATED,
        enroll_expires_at=None,
        fingerprint_template=b"existing",
    )

    async def fake_beneficiary(session: Any, beneficiary_id: int) -> Any:
        return beneficiary

    monkeypatch.setattr(agent_service, "_get_beneficiary", fake_beneficiary)

    outcome = asyncio.run(
        agent_service.apply_result(FakeSession(), make_pending(), make_result())
    )

    assert outcome is agent_service.ApplyOutcome.OBSOLETE
    assert beneficiary.fingerprint_template == b"existing"


def test_apply_verify_no_match_counts_attempts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transaction = SimpleNamespace(
        id=9,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        verification_attempts=0,
    )

    async def fake_transaction(session: Any, transaction_id: int) -> Any:
        return transaction

    monkeypatch.setattr(agent_service, "_get_transaction", fake_transaction)
    pending = make_pending(
        operation="verify", resource_kind="transaction", resource_id=9
    )

    outcome = asyncio.run(
        agent_service.apply_result(
            FakeSession(), pending, make_result(status="no_match")
        )
    )

    assert outcome is agent_service.ApplyOutcome.APPLIED
    assert transaction.verification_attempts == 1
    assert transaction.finger_status is FingerStatus.FAILED
    assert transaction.enroll_expires_at is None


def test_apply_verify_no_match_fails_immediately(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transaction = SimpleNamespace(
        id=9,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        verification_attempts=2,
    )

    async def fake_transaction(session: Any, transaction_id: int) -> Any:
        return transaction

    monkeypatch.setattr(agent_service, "_get_transaction", fake_transaction)
    pending = make_pending(
        operation="verify", resource_kind="transaction", resource_id=9
    )

    asyncio.run(
        agent_service.apply_result(
            FakeSession(), pending, make_result(status="no_match")
        )
    )

    assert transaction.verification_attempts == 3
    assert transaction.finger_status is FingerStatus.FAILED
    assert transaction.enroll_expires_at is None


def test_apply_verify_success_validates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transaction = SimpleNamespace(
        id=9,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        verification_attempts=0,
    )

    async def fake_transaction(session: Any, transaction_id: int) -> Any:
        return transaction

    monkeypatch.setattr(agent_service, "_get_transaction", fake_transaction)
    pending = make_pending(
        operation="verify", resource_kind="transaction", resource_id=9
    )

    asyncio.run(
        agent_service.apply_result(FakeSession(), pending, make_result())
    )

    assert transaction.finger_status is FingerStatus.VALIDATED
    assert transaction.enroll_expires_at is None


def test_timeout_marks_transaction_failed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transaction = SimpleNamespace(
        id=9,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        verification_attempts=0,
    )

    async def fake_transaction(session: Any, transaction_id: int) -> Any:
        return transaction

    monkeypatch.setattr(agent_service, "_get_transaction", fake_transaction)
    pending = make_pending(
        operation="verify", resource_kind="transaction", resource_id=9
    )

    asyncio.run(
        agent_service.apply_result(
            FakeSession(), pending, make_result(status="timeout")
        )
    )

    assert transaction.finger_status is FingerStatus.FAILED
    assert transaction.enroll_expires_at is None


def test_disconnect_marks_pending_failed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    beneficiary = SimpleNamespace(
        id=5,
        finger_status=FingerStatus.ENROLLING,
        enroll_expires_at=None,
        fingerprint_template=None,
    )

    async def fake_beneficiary(session: Any, beneficiary_id: int) -> Any:
        return beneficiary

    monkeypatch.setattr(agent_service, "_get_beneficiary", fake_beneficiary)

    async def scenario() -> None:
        websocket = FakeWebSocket()
        connection, _ = await operations.connect(websocket)
        pending = await operations.start("enroll", "beneficiary", 5, {}, 5)
        returned = operations.disconnect(connection)
        await agent_service.handle_disconnect(FakeSession(), returned)
        assert pending.request_id not in operations._pending

    asyncio.run(scenario())
    assert beneficiary.finger_status is FingerStatus.FAILED
