"""Point d'entrée de l'API SmartCaisse."""

import sys
from pathlib import Path

# Permet `uvicorn src.main:app` depuis backend/ et `uvicorn main:app` depuis src/.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError

from src.modules.admin.admin_router import router as admin_router
from src.modules.agent.agent_router import router as agent_router
from src.modules.auth.auth_router import router as auth_router
from src.modules.beneficiary.beneficiary_router import router as beneficiary_router
from src.modules.cashier.cashier_router import router as cashier_router
from src.modules.cashier.transaction_router import router as transaction_router
from src.modules.users.users_router import router as users_router

app = FastAPI(title="SmartCaisse")


def _database_unavailable_response() -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "detail": (
                "Database unavailable. Start PostgreSQL and retry "
                "(docker compose -f backend/compose.yml up -d)."
            )
        },
    )


@app.exception_handler(OSError)
async def connection_unavailable(_request: Request, _exc: OSError) -> JSONResponse:
    """asyncpg laisse remonter l'OSError de connexion refusée telle quelle."""
    return _database_unavailable_response()


@app.exception_handler(InterfaceError)
async def database_interface_error(
    _request: Request, _exc: InterfaceError
) -> JSONResponse:
    """SQLAlchemy enveloppe parfois cette même panne dans une InterfaceError."""
    return _database_unavailable_response()


app.include_router(auth_router)
app.include_router(users_router)
app.include_router(admin_router)
app.include_router(beneficiary_router)
app.include_router(cashier_router)
app.include_router(transaction_router)
app.include_router(agent_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # URL de ton front
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
