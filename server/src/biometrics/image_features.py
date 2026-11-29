"""Signature d'image et comparaison 1:1 sans dépendance externe.

Le lecteur Suprema fournit une image BMP 8 bits en niveaux de gris. Le
comparateur UFMatcher fourni avec le SDK refuse toute vérification
(``ERROR: License not match``), donc la décision est prise ici sur une version
réduite et normalisée de cette image.
"""

from __future__ import annotations

import math
import struct
from pathlib import Path

LARGEUR = 48
HAUTEUR = 64


def lire_bmp_grayscale(chemin: str | Path) -> tuple[int, int, list[int]]:
    """Lit un BMP 8 bits non compressé et renvoie (largeur, hauteur, pixels)."""
    data = Path(chemin).read_bytes()
    if len(data) < 54 or data[:2] != b"BM":
        raise ValueError("Fichier BMP invalide.")

    offset_pixels = struct.unpack_from("<I", data, 10)[0]
    taille_entete = struct.unpack_from("<I", data, 14)[0]
    largeur, hauteur = struct.unpack_from("<ii", data, 18)
    plans, bits_par_pixel = struct.unpack_from("<HH", data, 26)
    compression = struct.unpack_from("<I", data, 30)[0]

    if (
        taille_entete < 40
        or plans != 1
        or bits_par_pixel != 8
        or compression != 0
        or largeur <= 0
        or hauteur <= 0
    ):
        raise ValueError("Seuls les BMP 8 bits non compressés sont pris en charge.")

    nombre_couleurs = struct.unpack_from("<I", data, 46)[0] or 256
    palette = data[54 : 54 + nombre_couleurs * 4]
    gris_palette = [palette[i * 4 + 2] for i in range(nombre_couleurs)]

    pas_ligne = ((largeur + 3) // 4) * 4
    pixels: list[int] = []
    for y in range(hauteur):
        ligne = data[offset_pixels + y * pas_ligne : offset_pixels + y * pas_ligne + largeur]
        pixels.extend(gris_palette[v] for v in ligne)

    # Les lignes d'un BMP sont stockées du bas vers le haut.
    if hauteur > 1:
        for y in range(hauteur // 2):
            debut = y * largeur
            fin = (hauteur - 1 - y) * largeur
            pixels[debut : debut + largeur], pixels[fin : fin + largeur] = (
                pixels[fin : fin + largeur],
                pixels[debut : debut + largeur],
            )

    return largeur, hauteur, pixels


def extraire_signature(chemin: str | Path) -> bytes:
    """Réduit l'image à une signature normalisée de ``LARGEUR*HAUTEUR`` octets."""
    largeur, hauteur, pixels = lire_bmp_grayscale(chemin)
    reduite: list[float] = []

    for sy in range(HAUTEUR):
        y0 = sy * hauteur // HAUTEUR
        y1 = max(y0 + 1, (sy + 1) * hauteur // HAUTEUR)
        for sx in range(LARGEUR):
            x0 = sx * largeur // LARGEUR
            x1 = max(x0 + 1, (sx + 1) * largeur // LARGEUR)
            total = 0
            for y in range(y0, y1):
                base = y * largeur
                total += sum(pixels[base + x0 : base + x1])
            reduite.append(total / ((y1 - y0) * (x1 - x0)))

    moyenne = sum(reduite) / len(reduite)
    ecart = math.sqrt(sum((v - moyenne) ** 2 for v in reduite) / len(reduite))
    if ecart < 1.0:
        ecart = 1.0

    return bytes(
        max(0, min(255, int((v - moyenne) * 127 / ecart + 128))) for v in reduite
    )


def _correlation(a: list[int], b: list[int]) -> float:
    moyenne_a = sum(a) / len(a)
    moyenne_b = sum(b) / len(b)
    numerateur = 0.0
    somme_a = 0.0
    somme_b = 0.0
    for va, vb in zip(a, b):
        da = va - moyenne_a
        db = vb - moyenne_b
        numerateur += da * db
        somme_a += da * da
        somme_b += db * db
    if somme_a == 0 or somme_b == 0:
        return 0.0
    return numerateur / math.sqrt(somme_a * somme_b)


def score_signature(reference: bytes, live: bytes) -> float:
    """Renvoie la meilleure corrélation trouvée avec un léger décalage."""
    if len(reference) != LARGEUR * HAUTEUR or len(live) != LARGEUR * HAUTEUR:
        return 0.0

    return _meilleure_correlation_decalee(list(reference), list(live))


def _filtrer_haut_passe(signature: bytes, rayon: int = 1) -> list[int]:
    """Supprime l'éclairage global pour ne garder que les détails des crêtes."""
    valeurs = list(signature)
    resultat: list[int] = []
    for y in range(HAUTEUR):
        y0 = max(0, y - rayon)
        y1 = min(HAUTEUR, y + rayon + 1)
        for x in range(LARGEUR):
            x0 = max(0, x - rayon)
            x1 = min(LARGEUR, x + rayon + 1)
            voisinage = [
                valeurs[yy * LARGEUR + xx]
                for yy in range(y0, y1)
                for xx in range(x0, x1)
            ]
            moyenne = sum(voisinage) / len(voisinage)
            resultat.append(int(valeurs[y * LARGEUR + x] - moyenne))
    return resultat


def _meilleure_correlation_decalee(a: list[int], b: list[int]) -> float:
    meilleur = 0.0
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            y0 = max(0, -dy)
            y1 = min(HAUTEUR, HAUTEUR - dy)
            x0 = max(0, -dx)
            x1 = min(LARGEUR, LARGEUR - dx)
            bloc_a = [
                a[y * LARGEUR + x]
                for y in range(y0, y1)
                for x in range(x0, x1)
            ]
            bloc_b = [
                b[(y + dy) * LARGEUR + (x + dx)]
                for y in range(y0, y1)
                for x in range(x0, x1)
            ]
            meilleur = max(meilleur, _correlation(bloc_a, bloc_b))
    return meilleur


def score_details(reference: bytes, live: bytes) -> float:
    """Corrélation des détails de crêtes, indépendante de la pression globale."""
    if len(reference) != LARGEUR * HAUTEUR or len(live) != LARGEUR * HAUTEUR:
        return 0.0
    return _meilleure_correlation_decalee(
        _filtrer_haut_passe(reference), _filtrer_haut_passe(live)
    )


def _champ_orientation(signature: bytes) -> list[tuple[float, float]]:
    """Vecteur d'orientation moyen des crêtes dans chaque bloc 4x4.

    L'angle est doublé : une crête garde la même orientation après une rotation
    de 180°. La norme du vecteur mesure la cohérence locale : elle est proche de
    zéro sur du bruit et élevée sur des crêtes bien structurées.
    """
    valeurs = list(signature)
    champ: list[tuple[float, float]] = []
    for by in range(4):
        for bx in range(4):
            sx = sy = poids = 0.0
            y0, y1 = by * HAUTEUR // 4, (by + 1) * HAUTEUR // 4
            x0, x1 = bx * LARGEUR // 4, (bx + 1) * LARGEUR // 4
            for y in range(y0, y1):
                for x in range(x0, x1):
                    i = y * LARGEUR + x
                    gx = valeurs[y * LARGEUR + min(LARGEUR - 1, x + 1)] - valeurs[
                        y * LARGEUR + max(0, x - 1)
                    ]
                    gy = valeurs[min(HAUTEUR - 1, y + 1) * LARGEUR + x] - valeurs[
                        max(0, y - 1) * LARGEUR + x
                    ]
                    magnitude = math.hypot(gx, gy)
                    if magnitude > 8:
                        angle = 2 * math.atan2(gy, gx)
                        sx += magnitude * math.cos(angle)
                        sy += magnitude * math.sin(angle)
                        poids += magnitude
            champ.append((sx / poids, sy / poids) if poids else (0.0, 0.0))
    return champ


def score_orientation(reference: bytes, live: bytes) -> float:
    """Similarité des orientations de crêtes, robuste à la pression du doigt."""
    if len(reference) != LARGEUR * HAUTEUR or len(live) != LARGEUR * HAUTEUR:
        return 0.0
    champ_ref = _champ_orientation(reference)
    champ_live = _champ_orientation(live)
    produit = sum(
        a[0] * b[0] + a[1] * b[1] for a, b in zip(champ_ref, champ_live)
    )
    norme_ref = math.sqrt(sum(a[0] ** 2 + a[1] ** 2 for a in champ_ref))
    norme_live = math.sqrt(sum(b[0] ** 2 + b[1] ** 2 for b in champ_live))
    if norme_ref == 0 or norme_live == 0:
        return 0.0
    return produit / (norme_ref * norme_live)


def comparer_signatures(
    reference: bytes,
    live: bytes,
    seuil_global: float = 0.55,
    seuil_details: float = 0.15,
    seuil_orientation: float = 0.82,
) -> bool:
    """Exige structure globale, détails des crêtes et orientations compatibles."""
    return (
        score_signature(reference, live) >= seuil_global
        and score_details(reference, live) >= seuil_details
        and score_orientation(reference, live) >= seuil_orientation
    )
