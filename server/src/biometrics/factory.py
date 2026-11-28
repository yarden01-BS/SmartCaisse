"""Sélection du lecteur biométrique selon ``FINGERPRINT_MODE``."""

import os

from .contract import FingerprintReader
from .mock_reader import MockFingerprintReader

DEFAULT_MODE = "mock"
VALID_MODES = {"mock", "real"}


def create_reader(mode: str | None = None) -> FingerprintReader:
    """Renvoie le lecteur correspondant au mode demandé.

    ``mock`` est le mode par défaut pour permettre de développer sans matériel.
    Le mode ``real`` n'importe le SDK Suprema qu'à l'instanciation.
    """
    selected = (mode or os.getenv("FINGERPRINT_MODE", DEFAULT_MODE)).strip().lower()
    if selected == "mock":
        return MockFingerprintReader()
    if selected == "real":
        from .real_reader import RealFingerprintReader

        return RealFingerprintReader(
            scanner_dll=os.getenv("UFSCANNER_DLL", "./UFScanner.dll"),
            matcher_dll=os.getenv("UFMATCHER_DLL", "./UFMatcher.dll"),
        )
    raise ValueError(
        f"FINGERPRINT_MODE invalide : {selected!r} "
        f"(valeurs acceptées : {', '.join(sorted(VALID_MODES))})"
    )
