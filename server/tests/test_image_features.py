import random
import struct
import tempfile
import unittest
from pathlib import Path

from biometrics.image_features import (
    HAUTEUR,
    LARGEUR,
    comparer_signatures,
    extraire_signature,
    lire_bmp_grayscale,
    score_details,
    score_orientation,
    score_signature,
)


def ecrire_bmp_grayscale(chemin: Path, pixels: list[int], largeur: int, hauteur: int) -> None:
    palette = b"".join(bytes((i, i, i, 0)) for i in range(256))
    pas_ligne = ((largeur + 3) // 4) * 4
    lignes = []
    for y in range(hauteur - 1, -1, -1):
        ligne = bytes(pixels[y * largeur : (y + 1) * largeur])
        lignes.append(ligne + b"\x00" * (pas_ligne - largeur))
    donnees = b"".join(lignes)
    offset = 54 + len(palette)
    taille = offset + len(donnees)
    entete = b"BM" + struct.pack("<IHHI", taille, 0, 0, offset)
    infos = struct.pack("<IiiHHIIiiII", 40, largeur, hauteur, 1, 8, 0, len(donnees), 0, 0, 256, 0)
    chemin.write_bytes(entete + infos + palette + donnees)


class ImageFeaturesTest(unittest.TestCase):
    def setUp(self) -> None:
        self.dossier = tempfile.TemporaryDirectory()
        self.chemin = Path(self.dossier.name)

    def tearDown(self) -> None:
        self.dossier.cleanup()

    def test_lecture_bmp_8_bits(self) -> None:
        pixels = [i % 256 for i in range(12)]
        chemin = self.chemin / "gris.bmp"
        ecrire_bmp_grayscale(chemin, pixels, 4, 3)

        largeur, hauteur, lu = lire_bmp_grayscale(chemin)

        self.assertEqual((largeur, hauteur), (4, 3))
        self.assertEqual(lu, pixels)

    def test_signature_et_comparaison(self) -> None:
        aleatoire = random.Random(42)
        largeur, hauteur = 24, 32
        reference_pixels = [aleatoire.randrange(256) for _ in range(largeur * hauteur)]
        autre_pixels = [aleatoire.randrange(256) for _ in range(largeur * hauteur)]
        chemin_ref = self.chemin / "reference.bmp"
        chemin_autre = self.chemin / "autre.bmp"
        ecrire_bmp_grayscale(chemin_ref, reference_pixels, largeur, hauteur)
        ecrire_bmp_grayscale(chemin_autre, autre_pixels, largeur, hauteur)

        reference = extraire_signature(chemin_ref)
        autre = extraire_signature(chemin_autre)

        self.assertEqual(len(reference), LARGEUR * HAUTEUR)
        self.assertTrue(comparer_signatures(reference, reference))
        self.assertGreater(score_signature(reference, reference), 0.99)
        self.assertGreater(score_details(reference, reference), 0.99)
        self.assertGreater(score_orientation(reference, reference), 0.99)
        self.assertFalse(comparer_signatures(reference, autre))
        self.assertLess(score_details(reference, autre), 0.15)
        self.assertLess(score_orientation(reference, autre), 0.82)


if __name__ == "__main__":
    unittest.main()
