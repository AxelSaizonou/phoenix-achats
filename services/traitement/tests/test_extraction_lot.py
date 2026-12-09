"""Non-régression de l'extraction sur le lot fictif (TACHES C28, E-126).

Mesuré le 15/11 : 39 champs justes sur 42 (forme juridique « Ltda » non reconnue, « Proposal ref. X » qui donnait
« ref. », un « Total weight » pris pour le prix). Les trois défauts sont corrigés le 24/11 (N48) : 42 sur 42.
Le test échoue si la mesure baisse. Second banc, plus difficile : comparer_ia.py sur les 4 jeux de
presentation/demo/jeux-ia (77 champs sur 84 le 24/11 ; les 7 manquants sont ceux de l'offre scannée).
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mesurer_extraction import mesurer  # noqa: E402

PLANCHER = 42


class LotFictif(unittest.TestCase):
    def test_pas_de_baisse(self):
        r = mesurer()
        total = sum(r["par_champ"].values())
        self.assertEqual(r["nb_offres"], 6)
        self.assertGreaterEqual(total, PLANCHER, f"extraction en baisse : {total}/42, écarts {r['erreurs']}")

    def test_rien_d_invente_sur_un_pdf_sans_texte(self):
        r = mesurer()
        self.assertFalse([e for e in r["erreurs"] if e[0] == "offre_6_sans_texte.pdf"])


if __name__ == "__main__":
    unittest.main()
