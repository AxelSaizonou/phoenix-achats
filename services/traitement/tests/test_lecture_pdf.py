"""Lecture isolée et plafonnée des PDF (MS-34, risque R17 de l'analyse de risques v1.4).

Ce que ces tests prouvent : un PDF qui fait boucler la lecture ou qui remplit la mémoire ne bloque plus le
service ; il échoue proprement (PdfIllisible) dans le délai, et la lecture suivante fonctionne. Le PDF piégé
réel est remplacé par un programme enfant qui boucle ou consomme de la mémoire : la parade ne dépend pas de la
faille exploitée, elle borne n'importe quelle lecture.
"""
import os
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lecture_pdf import PdfIllisible, lire_textes_pdf, rendre_images_pdf  # noqa: E402

LOT = Path(__file__).resolve().parent / "lot_fictif"
UN_PDF = next(p for p in sorted(LOT.glob("*.pdf")) if "sans_texte" not in p.name)


class LectureNormale(unittest.TestCase):
    def test_un_pdf_du_lot_se_lit_dans_l_enfant(self):
        textes = lire_textes_pdf(UN_PDF.read_bytes())
        self.assertTrue(textes)
        self.assertTrue(any(t.strip() for t in textes))

    def test_des_octets_qui_ne_sont_pas_un_pdf_echouent_proprement(self):
        with self.assertRaises(PdfIllisible) as e:
            lire_textes_pdf(b"ceci n'est pas un PDF")
        self.assertIn("illisible", str(e.exception))


class LecturePlafonnee(unittest.TestCase):
    def test_une_lecture_qui_boucle_est_arretee_au_delai(self):
        boucle = [sys.executable, "-c", "while True: pass"]
        debut = time.monotonic()
        with self.assertRaises(PdfIllisible) as e:
            lire_textes_pdf(b"%PDF-1.7", delai_s=2, _commande=boucle)
        self.assertLess(time.monotonic() - debut, 10, "l'enfant n'a pas été arrêté à temps")
        self.assertIn("délai", str(e.exception))

    @unittest.skipUnless(os.name == "posix", "plafond de mémoire : Linux (conteneur du service) seulement")
    def test_une_lecture_qui_remplit_la_memoire_est_arretee(self):
        gourmand = [sys.executable, "-c", "x = bytearray(2 * 1024 ** 3)"]  # 2 Go demandés, plafond 256 Mo
        with self.assertRaises(PdfIllisible) as e:
            lire_textes_pdf(b"%PDF-1.7", delai_s=30, memoire_mo=256, _commande=gourmand)
        self.assertIn("mémoire", str(e.exception))

    def test_apres_un_echec_la_lecture_suivante_passe(self):
        with self.assertRaises(PdfIllisible):
            lire_textes_pdf(b"%PDF-1.7", delai_s=1, _commande=[sys.executable, "-c", "while True: pass"])
        self.assertTrue(lire_textes_pdf(UN_PDF.read_bytes()))


class ServiceNeBloquePlus(unittest.TestCase):
    """traiter_extraction ne laisse plus remonter d'exception de lecture : le travail se termine, la file continue."""

    def test_le_service_utilise_la_lecture_plafonnee(self):
        source = (Path(__file__).resolve().parents[1] / "phoenix_traitement.py").read_text(encoding="utf-8")
        self.assertIn("lire_textes_pdf(contenu)", source)
        self.assertNotIn("PdfReader(", source, "le service ne doit plus lire un PDF hors du processus plafonné")

    def test_un_pdf_illisible_n_est_jamais_envoye_a_l_ia(self):
        source = (Path(__file__).resolve().parents[1] / "phoenix_traitement.py").read_text(encoding="utf-8")
        self.assertIn("(None, \"\") if illisible else analyser_par_ia(", source)

    def test_le_rendu_en_images_passe_par_le_processus_plafonne(self):
        source = (Path(__file__).resolve().parents[1] / "ia_extraction.py").read_text(encoding="utf-8")
        self.assertIn("rendre_images_pdf(", source)
        self.assertNotIn("PdfDocument(", source, "l'IA ne doit plus ouvrir un PDF hors du processus plafonné")


class RenduImagesPlafonne(unittest.TestCase):
    """Rendu d'un scan en images pour l'IA (base v1.34) : mêmes limites que la lecture du texte."""

    def test_un_rendu_qui_boucle_est_arrete_au_delai(self):
        debut = time.monotonic()
        with self.assertRaises(PdfIllisible):
            rendre_images_pdf(b"%PDF-1.7", 2, delai_s=2, _commande=[sys.executable, "-c", "while True: pass"])
        self.assertLess(time.monotonic() - debut, 10, "l'enfant n'a pas été arrêté à temps")

    def test_des_octets_qui_ne_sont_pas_un_pdf_echouent_proprement(self):
        with self.assertRaises(PdfIllisible):
            rendre_images_pdf(b"ceci n'est pas un PDF", 2)


if __name__ == "__main__":
    unittest.main()
