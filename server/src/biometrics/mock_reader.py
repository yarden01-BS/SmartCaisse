"""Lecteur d'empreintes simulé, utilisable sans matériel.

Le scénario est choisi par ``FINGERPRINT_MOCK_SCENARIO`` :

- ``success``   : capture et vérification réussissent ;
- ``no_match``  : la vérification renvoie ``False`` ;
- ``no_finger`` : aucune capture (doigt absent) ;
- ``timeout``   : la capture dépasse le délai ;
- ``error``     : erreur matérielle simulée.
"""

import os
import time

from .contract import (
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderTimeoutError,
)

DEFAULT_SCENARIO = "success"
DEFAULT_TEMPLATE = b"smartcaisse-mock-template"


class MockFingerprintReader(FingerprintReader):
    """Lecteur factice déterministe, piloté par variables d'environnement."""

    def __init__(
        self,
        scenario: str | None = None,
        delay_ms: int | None = None,
    ) -> None:
        self.scenario = (
            scenario or os.getenv("FINGERPRINT_MOCK_SCENARIO", DEFAULT_SCENARIO)
        ).strip().lower()
        if delay_ms is None:
            delay_ms = int(os.getenv("FINGERPRINT_MOCK_DELAY_MS", "0"))
        self.delay_seconds = max(delay_ms, 0) / 1000

    def _simulate(self) -> None:
        if self.delay_seconds:
            time.sleep(self.delay_seconds)
        if self.scenario == "no_finger":
            raise NoFingerError("Mock: aucun doigt détecté")
        if self.scenario == "timeout":
            raise ReaderTimeoutError("Mock: délai de capture dépassé")
        if self.scenario == "error":
            raise FingerprintError("Mock: erreur matérielle simulée")

    def capture_template(self) -> bytes:
        self._simulate()
        return DEFAULT_TEMPLATE

    def verify(self, reference_template: bytes) -> bool:
        self._simulate()
        if self.scenario == "no_match":
            return False
        return True
