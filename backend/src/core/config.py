import pathlib

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = pathlib.Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    # Environnement d'exécution : development ou production.
    ENVIRONMENT: str = "development"
    # URL asynchrone utilisée par l'application et le script d'amorçage.
    ASYNC_DATABASE_URL: str
    # URL Supabase utilisée automatiquement en production.
    PROD_ASYNC_DATABASE_URL: str | None = None
    DEBUG: bool
    SECRET_KEY: str
    ALGORITHM: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int
    REFRESH_TOKEN_EXPIRE_MINUTES: int
    # À activer en production (HTTPS uniquement) ; désactivé en local.
    COOKIE_SECURE: bool
    AGENT_API_KEY: str
    TEMPLATE_KEY: str
    # Délai maximal d'une opération biométrique (enrôlement ou vérification).
    # Passé ce délai sans réponse du capteur, la ressource passe en `failed`.
    FINGERPRINT_OPERATION_TIMEOUT_SECONDS: int = 45
    # Délai sans message au-delà duquel la connexion de l'agent est considérée
    # comme perdue. Doit rester supérieur à la durée maximale d'une opération.
    AGENT_HEARTBEAT_TIMEOUT_SECONDS: int = 150
    @model_validator(mode="after")
    def _select_database_url(self) -> "Settings":
        if (
            self.ENVIRONMENT.lower() in {"production", "prod"}
            and self.PROD_ASYNC_DATABASE_URL
        ):
            self.ASYNC_DATABASE_URL = self.PROD_ASYNC_DATABASE_URL
        return self

    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore")


settings = Settings()  # pyright: ignore[reportCallIssue]
