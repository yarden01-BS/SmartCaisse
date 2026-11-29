"""Sélection du lecteur biométrique selon ``FINGERPRINT_MODE``."""

import os

from .contract import FingerprintReader
from .mock_reader import MockFingerprintReader

# Le mode réel est la valeur par défaut : un agent démarré sans configuration
# explicite ne doit jamais valider une empreinte sans lire le capteur.
DEFAULT_MODE = "real"
VALID_MODES = {"mock", "real"}


def create_reader(mode: str | None = None) -> FingerprintReader:
    """Renvoie le lecteur correspondant au mode demandé.

    ``real`` est le mode par défaut. ``mock`` doit être demandé explicitement
    (tests ou développement sans matériel) et simule alors la réponse du
    lecteur. Le mode ``real`` n'importe le module du SDK qu'à l'instanciation et
    ne charge les DLL Suprema qu'au moment de la capture.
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
