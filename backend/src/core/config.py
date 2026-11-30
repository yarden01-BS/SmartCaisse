import pathlib

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = pathlib.Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    # URL asynchrone utilisée par l'application et le script d'amorçage.
    ASYNC_DATABASE_URL: str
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
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore")


settings = Settings()  # pyright: ignore[reportCallIssue]
