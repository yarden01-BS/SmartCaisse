import base64
import os
import sys
import time
from ctypes import (
    Array,
    POINTER,
    byref,
    c_char_p,
    c_int,
    c_ubyte,
    c_void_p,
    create_string_buffer,
    windll,
)
from pathlib import Path
from typing import Protocol

TOKEN_FILE = Path("template_token.txt")
MAX_TEMPLATE_SIZE = 1024
CAPTURE_FAILED_CODE = -212


class TemplateRepository(Protocol):
    def get_template_bytes(
        self, user_id: str
    ) -> bytes | bytearray | memoryview | str | None: ...


def charger_sdk(
    chemin_scanner_dll: str = "./UFScanner.dll",
    chemin_matcher_dll: str = "./UFMatcher.dll",
):
    abs_scanner = os.path.abspath(chemin_scanner_dll)
    abs_matcher = os.path.abspath(chemin_matcher_dll)

    if not os.path.exists(abs_scanner):
        raise FileNotFoundError(f"DLL scanner introuvable : '{abs_scanner}'")
    if not os.path.exists(abs_matcher):
        raise FileNotFoundError(f"DLL matcher introuvable : '{abs_matcher}'")

    for dossier in {os.path.dirname(abs_scanner), os.path.dirname(abs_matcher)}:
        if hasattr(os, "add_dll_directory"):
            os.add_dll_directory(dossier)
        os.environ["PATH"] = dossier + os.pathsep + os.environ.get("PATH", "")

    ufscanner = windll.LoadLibrary(abs_scanner)
    ufmatcher = windll.LoadLibrary(abs_matcher)

    # --- UFScanner.dll ---
    ufscanner.UFS_Init.argtypes = []
    ufscanner.UFS_Init.restype = c_int

    ufscanner.UFS_Uninit.argtypes = []
    ufscanner.UFS_Uninit.restype = c_int

    ufscanner.UFS_Update.argtypes = []
    ufscanner.UFS_Update.restype = c_int

    ufscanner.UFS_GetScannerNumber.argtypes = [POINTER(c_int)]
    ufscanner.UFS_GetScannerNumber.restype = c_int

    ufscanner.UFS_GetScannerHandle.argtypes = [c_int, POINTER(c_void_p)]
    ufscanner.UFS_GetScannerHandle.restype = c_int

    ufscanner.UFS_CaptureSingleImage.argtypes = [c_void_p]
    ufscanner.UFS_CaptureSingleImage.restype = c_int

    ufscanner.UFS_Extract.argtypes = [
        c_void_p,
        POINTER(c_ubyte),
        POINTER(c_int),
        POINTER(c_int),
    ]
    ufscanner.UFS_Extract.restype = c_int

    ufscanner.UFS_GetErrorString.argtypes = [c_int, c_char_p]
    ufscanner.UFS_GetErrorString.restype = c_int

    # --- UFMatcher.dll ---
    ufmatcher.UFM_Create.argtypes = [POINTER(c_void_p)]
    ufmatcher.UFM_Create.restype = c_int

    ufmatcher.UFM_Delete.argtypes = [c_void_p]
    ufmatcher.UFM_Delete.restype = c_int

    ufmatcher.UFM_Verify.argtypes = [
        c_void_p,
        POINTER(c_ubyte),
        c_int,
        POINTER(c_ubyte),
        c_int,
        POINTER(c_int),
    ]
    ufmatcher.UFM_Verify.restype = c_int

    ufmatcher.UFM_GetErrorString.argtypes = [c_int, c_char_p]
    ufmatcher.UFM_GetErrorString.restype = c_int

    return ufscanner, ufmatcher


def afficher_erreur(sdk, fn_name: str, etape: str, code_err: int) -> None:
    buf = create_string_buffer(256)
    getattr(sdk, fn_name)(code_err, buf)
    msg = buf.value.decode("utf-8", errors="ignore")
    print(f"[{etape}] Code : {code_err} -> {msg}")


def capturer_avec_reessai(
    ufscanner,
    handle_lecteur: c_void_p,
    max_tentatives: int = 20,
    delai: float = 0.6,
) -> bool:
    time.sleep(1.0)
    for tentative in range(1, max_tentatives + 1):
        print(
            f"Posez votre doigt sur le capteur BioMini... "
            f"(tentative {tentative}/{max_tentatives})"
        )
        code = ufscanner.UFS_CaptureSingleImage(handle_lecteur)
        if code == 0:
            return True

        if code == CAPTURE_FAILED_CODE:
            afficher_erreur(
                ufscanner, "UFS_GetErrorString", "UFS_CaptureSingleImage", code
            )
            if tentative < max_tentatives:
                time.sleep(delai)
            continue

        afficher_erreur(
            ufscanner, "UFS_GetErrorString", "UFS_CaptureSingleImage", code
        )
        return False

    print("Échec de la capture d'empreinte après plusieurs tentatives.")
    return False


def normaliser_template_bytes(
    raw_template: bytes | bytearray | memoryview | str,
) -> bytes:
    if isinstance(raw_template, memoryview):
        return raw_template.tobytes()
    if isinstance(raw_template, bytearray):
        return bytes(raw_template)
    if isinstance(raw_template, str):
        cleaned = raw_template.strip()
        if not cleaned:
            raise ValueError("Le template texte en base de données est vide.")
        return base64.b64decode(cleaned.encode("utf-8"), validate=True)
    if isinstance(raw_template, bytes):
        if not raw_template:
            raise ValueError("Le template binaire en base de données est vide.")
        try:
            decoded = base64.b64decode(raw_template, validate=True)
            if len(decoded) > 0:
                return decoded
        except Exception:
            pass
        return raw_template
    raise TypeError(f"Type de template non supporté : {type(raw_template).__name__}")


def bytes_vers_buffer_ctypes(data: bytes) -> tuple[Array[c_ubyte], int]:
    if not data:
        raise ValueError("Template vide : impossible de construire le buffer ctypes.")
    taille = len(data)
    return (c_ubyte * taille)(*data), taille


def charger_template_depuis_bdd(
    repo: TemplateRepository, user_id: str
) -> tuple[Array[c_ubyte], int]:
    raw_template = repo.get_template_bytes(user_id)
    if raw_template is None:
        raise ValueError(f"Aucun template trouvé en base pour l'utilisateur '{user_id}'.")
    return bytes_vers_buffer_ctypes(normaliser_template_bytes(raw_template))


def charger_template_depuis_fichier(fichier: Path) -> tuple[Array[c_ubyte], int]:
    if not fichier.exists():
        raise FileNotFoundError(f"Fichier template introuvable : '{fichier}'.")
    token_b64 = fichier.read_text(encoding="utf-8").strip()
    if not token_b64:
        raise ValueError(f"Le fichier '{fichier}' est vide.")
    return bytes_vers_buffer_ctypes(
        base64.b64decode(token_b64.encode("utf-8"), validate=True)
    )


def valider_transaction(
    montant: float,
    devise: str = "XAF",
    chemin_scanner_dll: str = "./UFScanner.dll",
    chemin_matcher_dll: str = "./UFMatcher.dll",
    repo: TemplateRepository | None = None,
    user_id: str | None = None,
    fichier_token: Path = TOKEN_FILE,
) -> bool:
    if repo is not None and user_id is not None:
        buf_ref, taille_ref = charger_template_depuis_bdd(repo, user_id)
    else:
        buf_ref, taille_ref = charger_template_depuis_fichier(fichier_token)

    ufscanner, ufmatcher = charger_sdk(chemin_scanner_dll, chemin_matcher_dll)

    code = ufscanner.UFS_Init()
    if code != 0:
        afficher_erreur(ufscanner, "UFS_GetErrorString", "UFS_Init", code)
        return False

    h_matcher = c_void_p()
    code_m = ufmatcher.UFM_Create(byref(h_matcher))
    if code_m != 0 or not h_matcher.value:
        afficher_erreur(ufmatcher, "UFM_GetErrorString", "UFM_Create", code_m)
        ufscanner.UFS_Uninit()
        return False

    try:
        ufscanner.UFS_Update()
        nb_lecteurs = c_int(0)
        code = ufscanner.UFS_GetScannerNumber(byref(nb_lecteurs))
        if code != 0 or nb_lecteurs.value <= 0:
            afficher_erreur(
                ufscanner, "UFS_GetErrorString", "UFS_GetScannerNumber", code
            )
            print("Aucun lecteur BioMini détecté.")
            return False

        handle_lecteur = c_void_p()
        code = ufscanner.UFS_GetScannerHandle(0, byref(handle_lecteur))
        if code != 0 or not handle_lecteur.value:
            afficher_erreur(
                ufscanner, "UFS_GetErrorString", "UFS_GetScannerHandle", code
            )
            return False

        if not capturer_avec_reessai(ufscanner, handle_lecteur):
            return False

        buf_live = (c_ubyte * MAX_TEMPLATE_SIZE)()
        taille_live = c_int(0)
        qualite_live = c_int(0)

        code = ufscanner.UFS_Extract(
            handle_lecteur,
            buf_live,
            byref(taille_live),
            byref(qualite_live),
        )
        if code != 0:
            afficher_erreur(ufscanner, "UFS_GetErrorString", "UFS_Extract", code)
            return False

        if taille_live.value <= 0:
            print("Template extrait vide (qualité insuffisante).")
            return False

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
            afficher_erreur(ufmatcher, "UFM_GetErrorString", "UFM_Verify", code_m)
            return False

        if est_valide.value == 1:
            print(f"TRANSACTION VALIDÉE ({montant} {devise}) — empreinte confirmée.")
            return True

        print(f"TRANSACTION REFUSÉE ({montant} {devise}) — empreinte non reconnue.")
        return False

    finally:
        if h_matcher.value:
            ufmatcher.UFM_Delete(h_matcher)
        ufscanner.UFS_Uninit()


if __name__ == "__main__":
    scanner_path = sys.argv[1] if len(sys.argv) > 1 else "./UFScanner.dll"
    matcher_path = sys.argv[2] if len(sys.argv) > 2 else "./UFMatcher.dll"
    valider_transaction(
        montant=15000,
        devise="XAF",
        chemin_scanner_dll=scanner_path,
        chemin_matcher_dll=matcher_path,
    )