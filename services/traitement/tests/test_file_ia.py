"""File de travaux avec l'IA (analyse de risques v1.5, ER12) : une extraction par l'IA, qui peut durer plusieurs
minutes, ne doit pas retarder l'antivirus des autres dépôts. Faux accès à la base : aucune base ni réseau."""
import contextlib
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import ia_extraction  # noqa: E402
import phoenix_traitement as pt  # noqa: E402


class FausseBase:
    """Rend les travaux en attente par type, et note l'ordre dans lequel le service les prend."""

    def __init__(self, travaux: dict[str, int]):
        self.attente = dict(travaux)
        self.pris: list[str] = []
        self._dernier = None

    def transaction(self):
        return contextlib.nullcontext()

    def execute(self, sql, params=()):
        if "prendre_travail" in sql:
            type_travail = params[0]
            if self.attente.get(type_travail, 0) > 0:
                self.attente[type_travail] -= 1
                self.pris.append(type_travail)
                self._dernier = (len(self.pris), 1, 1, None)  # travail_id, fichier_id, projet_id, rfq_id (v1.36)
            else:
                self._dernier = None
        elif "terminer_travail" in sql:
            self._dernier = ("TERMINE",)
        return self

    def fetchone(self):
        return self._dernier


class FileAvecIA(unittest.TestCase):
    def setUp(self):
        self.ia, self.traitements = pt.IA, dict(pt.TRAITEMENTS)
        for t in pt.TRAITEMENTS:
            pt.TRAITEMENTS[t] = lambda conn, travail: (True, "ok")

    def tearDown(self):
        pt.IA = self.ia
        pt.TRAITEMENTS.clear()
        pt.TRAITEMENTS.update(self.traitements)

    def test_sans_ia_tout_passe_dans_le_tour(self):
        pt.IA = ia_extraction.Reglages("off")
        base = FausseBase({"ANTIVIRUS": 2, "EXTRACTION_OFFRE": 5})
        self.assertEqual(pt.un_tour(base), 7)
        self.assertEqual(base.attente["EXTRACTION_OFFRE"], 0)

    def test_avec_ia_une_extraction_par_tour_puis_l_antivirus(self):
        pt.IA = ia_extraction.Reglages("local", "http://127.0.0.1:11434/v1", "m", "LOCAL", 300)
        base = FausseBase({"ANTIVIRUS": 1, "EXTRACTION_OFFRE": 5})
        pt.un_tour(base)
        self.assertEqual(base.pris, ["ANTIVIRUS", "EXTRACTION_OFFRE"])
        base.attente["ANTIVIRUS"] = 3  # trois offres déposées pendant l'extraction
        pt.un_tour(base)
        self.assertEqual(base.pris[2:], ["ANTIVIRUS", "ANTIVIRUS", "ANTIVIRUS", "EXTRACTION_OFFRE"],
                         "les dépôts arrivés pendant une lecture de l'IA passent l'antivirus avant la lecture suivante")

    def test_demandes_sur_une_rfq_une_par_tour(self):
        # v1.36 · notes proposées et classement expliqué (E-172) : longues aussi, une de chaque par tour au plus
        pt.IA = ia_extraction.Reglages("local", "http://127.0.0.1:11434/v1", "m", "LOCAL", 300)
        base = FausseBase({"ANTIVIRUS": 1, "SUGGESTION_NOTES_IA": 2, "EXPLICATION_CLASSEMENT_IA": 2})
        pt.un_tour(base)
        self.assertEqual(base.pris, ["ANTIVIRUS", "SUGGESTION_NOTES_IA", "EXPLICATION_CLASSEMENT_IA"])


if __name__ == "__main__":
    unittest.main()
