"""Contrat commun aux lecteurs d'empreintes (réel et simulé).

L'agent WebSocket ne connaît que cette interface : le mode réel et le mode
mock sont interchangeables sans modifier le protocole ni le backend.
"""

from abc import ABC, abstractmethod


class FingerprintError(Exception):
    """Erreur générique du lecteur d'empreintes."""

    code = "reader_error"


class NoFingerError(FingerprintError):
    """Aucun doigt détecté ou capture invalide."""

    code = "capture_failed"


class ReaderUnavailableError(FingerprintError):
    """Le lecteur ou son SDK n'est pas disponible."""

    code = "no_reader"


class ReaderTimeoutError(FingerprintError):
    """La capture a dépassé le délai autorisé."""

    code = "timeout"


class FingerprintReader(ABC):
    """Interface unique utilisée par l'agent WebSocket."""

    @abstractmethod
    def capture_template(self) -> bytes:
        """Capture un doigt et renvoie le template biométrique brut."""

    @abstractmethod
    def verify(self, reference_template: bytes) -> bool:
        """Compare un doigt capturé au template de référence fourni."""
