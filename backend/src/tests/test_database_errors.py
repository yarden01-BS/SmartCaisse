"""La base indisponible renvoie 503 sans faire échouer le processus API."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import InterfaceError

from src.db.session import get_session
from src.main import app


@pytest.fixture(params=["os_error", "interface_error"])
def database_error(request: pytest.FixtureRequest) -> Exception:
    """Les deux formes observées quand PostgreSQL n'écoute pas."""
    if request.param == "os_error":
        return OSError("connection refused")
    return InterfaceError("SELECT 1", {}, OSError("connection refused"))


@pytest.fixture
def client_without_database(database_error: Exception) -> Iterator[TestClient]:
    async def unavailable_session() -> Any:
        raise database_error
        yield  # pragma: no cover - rend la fonction async génératrice

    app.dependency_overrides[get_session] = unavailable_session
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_login_reports_database_unavailable(
    client_without_database: TestClient,
) -> None:
    response = client_without_database.post(
        "/auth/login",
        json={"email": "admin@smartcaisse.com", "password": "password123"},
    )

    assert response.status_code == 503
    detail = response.json()["detail"].lower()
    assert "database unavailable" in detail
    assert "connection refused" not in detail  # aucun détail technique de connexion
