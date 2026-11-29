"""Lecteur d'empreintes réel (Suprema BioMini).

La capture passe par ``UFScanner.dll``. Le comparateur ``UFMatcher.dll`` fourni
avec le SDK refuse la vérification (``ERROR: License not match``), donc la
comparaison 1:1 est faite sur les images BMP capturées par ``image_features``.

Les DLL ne sont chargées qu'au moment de l'opération, ce qui permet d'importer
ce module (et de lancer les tests) sans matériel.
"""

from __future__ import annotations

import os
import tempfile
import time

from .contract import (
    FingerprintError,
    FingerprintReader,
    NoFingerError,
    ReaderUnavailableError,
)


class RealFingerprintReader(FingerprintReader):
    """Lecteur physique piloté par le SDK Suprema."""

    def __init__(
        self,
        scanner_dll: str = "./UFScanner.dll",
        matcher_dll: str = "./UFMatcher.dll",
    ) -> None:
        self.scanner_dll = scanner_dll
        self.matcher_dll = matcher_dll

    def _capture_signature(self) -> bytes:
        from ctypes import byref, c_int, c_void_p

        from references.enroll import capturer_avec_reessai, charger_sdk

        from .image_features import extraire_signature

        try:
            sdk = charger_sdk(self.scanner_dll)
        except FileNotFoundError as exc:
            raise ReaderUnavailableError(str(exc)) from exc

        code = sdk.UFS_Init()
        if code != 0:
            raise ReaderUnavailableError(f"UFS_Init a échoué (code {code})")

        chemin_bmp = os.path.join(
            tempfile.gettempdir(),
            f"smartcaisse_{os.getpid()}_{time.time_ns()}.bmp",
        )
        try:
            sdk.UFS_Update()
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

            capturer_avec_reessai(sdk, handle)
            code = sdk.UFS_SaveCaptureImageBufferToBMP(
                handle, chemin_bmp.encode("utf-8")
            )
            if code != 0 or not os.path.exists(chemin_bmp):
                raise FingerprintError(
                    f"UFS_SaveCaptureImageBufferToBMP a échoué (code {code})"
                )
            return extraire_signature(chemin_bmp)
        except RuntimeError as exc:
            message = str(exc)
            if "capture" in message.lower() or "tentatives" in message.lower():
                raise NoFingerError(message) from exc
            raise FingerprintError(message) from exc
        finally:
            sdk.UFS_Uninit()
            try:
                os.remove(chemin_bmp)
            except OSError:
                pass

    def capture_template(self) -> bytes:
        return self._capture_signature()

    def verify(self, reference_template: bytes) -> bool:
        from .image_features import (
            comparer_signatures,
            score_details,
            score_orientation,
            score_signature,
        )

        live = self._capture_signature()
        global_score = score_signature(reference_template, live)
        details_score = score_details(reference_template, live)
        orientation_score = score_orientation(reference_template, live)
        accepte = comparer_signatures(reference_template, live)
        print(
            f"[verify] global={global_score:.3f} details={details_score:.3f} "
            f"orientation={orientation_score:.3f} accepte={accepte}",
            flush=True,
        )
        return accepte
