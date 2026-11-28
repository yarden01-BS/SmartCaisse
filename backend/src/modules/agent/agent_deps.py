"""Authentification de l'agent biométrique local."""

import hmac

from ...core.config import settings


def agent_key_is_valid(key: str | None) -> bool:
    """Compare la clé fournie à ``AGENT_API_KEY`` en temps constant."""
    if not key:
        return False
    return hmac.compare_digest(key, settings.AGENT_API_KEY)
