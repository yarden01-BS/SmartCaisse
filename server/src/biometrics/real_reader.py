"""Lecteur d'empreintes réel (Suprema BioMini 2).

Ce module réutilise la logique existante de ``src/references/enroll.py`` et
``src/references/checker.py`` :
- la capture et l'extraction du template passent par ``extraire_template_token`` ;
- la comparaison 1:1 passe par ``valider_transaction`` et son ``UFM_Verify``.

Les DLL ne sont chargées qu'au moment de l'opération, ce qui permet d'importer
ce module (et de lancer les tests) sans matériel.
"""

import base64

from .contract import (
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderUnavailableError,
)


class _ReferenceRepository:
    """Adaptateur minimal du ``TemplateRepository`` attendu par ``checker``."""

    def __init__(self, template: bytes) -> None:
        # ``normaliser_template_bytes`` décode une chaîne base64 de façon sûre.
        self._encoded = base64.b64encode(template).decode("ascii")

    def get_template_bytes(self, user_id: str) -> str:
        return self._encoded


class RealFingerprintReader(FingerprintReader):
    """Lecteur physique piloté par le SDK Suprema."""

    def __init__(
        self,
        scanner_dll: str = "./UFScanner.dll",
        matcher_dll: str = "./UFMatcher.dll",
    ) -> None:
        self.scanner_dll = scanner_dll
        self.matcher_dll = matcher_dll

    def capture_template(self) -> bytes:
        from references.enroll import charger_sdk, extraire_template_token

        try:
            sdk = charger_sdk(self.scanner_dll)
        except FileNotFoundError as exc:
            raise ReaderUnavailableError(str(exc)) from exc

        code = sdk.UFS_Init()
        if code != 0:
            raise ReaderUnavailableError(f"UFS_Init a échoué (code {code})")

        try:
            sdk.UFS_Update()

            from ctypes import byref, c_int, c_void_p

            count = c_int(0)
            code = sdk.UFS_GetScannerNumber(byref(count))
            if code != 0 or count.value <= 0:
                raise ReaderUnavailableError("Aucun lecteur BioMini détecté")

            handle = c_void_p()
            code = sdk.UFS_GetScannerHandle(0, byref(handle))
            if code != 0 or not handle.value:
                raise ReaderUnavailableError(
                    f"UFS_GetScannerHandle a échoué (code {code})"
                )

            token = extraire_template_token(sdk, handle, fichier_bmp=None)
        except RuntimeError as exc:
            message = str(exc)
            if "capture" in message.lower():
                raise NoFingerError(message) from exc
            raise FingerprintError(message) from exc
        finally:
            sdk.UFS_Uninit()

        return base64.b64decode(token)

    def verify(self, reference_template: bytes) -> bool:
        from references.checker import valider_transaction

        try:
            return valider_transaction(
                montant=0.0,
                chemin_scanner_dll=self.scanner_dll,
                chemin_matcher_dll=self.matcher_dll,
                repo=_ReferenceRepository(reference_template),
                user_id="transaction",
            )
        except FileNotFoundError as exc:
            raise ReaderUnavailableError(str(exc)) from exc
