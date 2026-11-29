"""Lecteur d'empreintes réel (Suprema BioMini 2).

Ce module réutilise exactement les primitives des scripts éprouvés de
``src/references`` :

- ``enroll.py`` : initialisation SDK, sélection du lecteur, capture et
  extraction du gabarit ;
- ``checker.py`` : chargement du gabarit de référence, capture 1:1 et
  comparaison ``UFM_Verify``.

Aucune validation n'est renvoyée sans résultat explicite du matériel : la
seule valeur ``success`` possible après une vérification est celle où
``UFM_Verify`` a répondu ``1``. Les erreurs SDK (absence de doigt, lecteur
indisponible, échec d'extraction ou de comparaison) sont classées et
transmises au backend comme telles, jamais comme une correspondance.

Les DLL ne sont chargées qu'au moment de l'opération, ce qui permet
d'importer ce module (et de lancer les tests) sans matériel.
"""

import base64
from ctypes import byref, c_int, c_ubyte, c_void_p
from typing import Any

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


def _sdk_error(sdk: Any, error_fn: str, step: str, code: int) -> str:
    """Affiche l'erreur SDK comme dans ``references`` et renvoie un message."""
    from references import checker

    checker.afficher_erreur(sdk, error_fn, step, code)
    return f"{step} a échoué (code {code})"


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
        from references import enroll

        try:
            sdk = enroll.charger_sdk(self.scanner_dll)
        except FileNotFoundError as exc:
            raise ReaderUnavailableError(str(exc)) from exc

        code = sdk.UFS_Init()
        if code != 0:
            raise ReaderUnavailableError(
                _sdk_error(sdk, "UFS_GetErrorString", "UFS_Init", code)
            )

        try:
            sdk.UFS_Update()

            count = c_int(0)
            code = sdk.UFS_GetScannerNumber(byref(count))
            if code != 0 or count.value <= 0:
                raise ReaderUnavailableError(
                    _sdk_error(sdk, "UFS_GetErrorString", "UFS_GetScannerNumber", code)
                )

            handle = c_void_p()
            code = sdk.UFS_GetScannerHandle(0, byref(handle))
            if code != 0 or not handle.value:
                raise ReaderUnavailableError(
                    _sdk_error(sdk, "UFS_GetErrorString", "UFS_GetScannerHandle", code)
                )

            # Même capture + extraction que references/enroll.py.
            token = enroll.extraire_template_token(sdk, handle, fichier_bmp=None)
        except RuntimeError as exc:
            message = str(exc)
            if "capture" in message.lower() or "tentatives" in message.lower():
                raise NoFingerError(message) from exc
            raise FingerprintError(message) from exc
        finally:
            sdk.UFS_Uninit()

        return base64.b64decode(token)

    def verify(self, reference_template: bytes) -> bool:
        from references import checker

        try:
            ufscanner, ufmatcher = checker.charger_sdk(
                self.scanner_dll, self.matcher_dll
            )
        except FileNotFoundError as exc:
            raise ReaderUnavailableError(str(exc)) from exc

        try:
            buf_ref, taille_ref = checker.charger_template_depuis_bdd(
                _ReferenceRepository(reference_template), "transaction"
            )
        except (TypeError, ValueError) as exc:
            raise FingerprintError(f"Gabarit de référence invalide : {exc}") from exc

        code = ufscanner.UFS_Init()
        if code != 0:
            raise ReaderUnavailableError(
                _sdk_error(ufscanner, "UFS_GetErrorString", "UFS_Init", code)
            )

        h_matcher = c_void_p()
        try:
            code_m = ufmatcher.UFM_Create(byref(h_matcher))
            if code_m != 0 or not h_matcher.value:
                raise ReaderUnavailableError(
                    _sdk_error(ufmatcher, "UFM_GetErrorString", "UFM_Create", code_m)
                )

            ufscanner.UFS_Update()
            nb_lecteurs = c_int(0)
            code = ufscanner.UFS_GetScannerNumber(byref(nb_lecteurs))
            if code != 0 or nb_lecteurs.value <= 0:
                raise ReaderUnavailableError(
                    _sdk_error(
                        ufscanner, "UFS_GetErrorString", "UFS_GetScannerNumber", code
                    )
                )

            handle = c_void_p()
            code = ufscanner.UFS_GetScannerHandle(0, byref(handle))
            if code != 0 or not handle.value:
                raise ReaderUnavailableError(
                    _sdk_error(
                        ufscanner, "UFS_GetErrorString", "UFS_GetScannerHandle", code
                    )
                )

            # Même tentative de capture que references/checker.py. Un échec
            # ici n'est PAS une non-correspondance : le doigt n'a pas été lu.
            if not checker.capturer_avec_reessai(ufscanner, handle):
                raise NoFingerError("Aucune empreinte lue sur le capteur BioMini.")

            buf_live = (c_ubyte * checker.MAX_TEMPLATE_SIZE)()
            taille_live = c_int(0)
            qualite_live = c_int(0)
            code = ufscanner.UFS_Extract(
                handle,
                buf_live,
                byref(taille_live),
                byref(qualite_live),
            )
            if code != 0:
                raise FingerprintError(
                    _sdk_error(ufscanner, "UFS_GetErrorString", "UFS_Extract", code)
                )
            if taille_live.value <= 0:
                raise NoFingerError("Template extrait vide (qualité insuffisante).")

            est_valide = c_int(0)
            code_m = ufmatcher.UFM_Verify(
                h_matcher,
                buf_live,
                taille_live.value,
                buf_ref,
                taille_ref,
                byref(est_valide),
            )
            if code_m != 0:
                raise FingerprintError(
                    _sdk_error(ufmatcher, "UFM_GetErrorString", "UFM_Verify", code_m)
                )

            # Seule la réponse positive du matériel permet de valider.
            return est_valide.value == 1
        finally:
            if h_matcher.value:
                ufmatcher.UFM_Delete(h_matcher)
            ufscanner.UFS_Uninit()
