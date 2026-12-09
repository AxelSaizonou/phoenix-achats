"""Aperçu d'une liste de composants en Excel (base v1.25, US-03) : lignes lues, erreurs nommées, rien de créé."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from datasheet import lire_liste, norm  # noqa: E402
from test_datasheet import classeur  # noqa: E402

TYPES = {norm("MOTEUR"): "MOTEUR", norm("Moteur"): "MOTEUR", norm("AUTRE"): "AUTRE", norm("Autre"): "AUTRE"}


class Liste(unittest.TestCase):
    def test_lignes_valides_et_refusees(self):
        x = classeur({"Composants": [
            ["Liste des moteurs du package"],
            ["Tag", "Désignation", "Type"],
            ["M-301A", "Moteur de pompe", "Moteur"],
            ["M-301B", "", "Moteur"],
            ["M-301C", "Moteur de secours", "Pompe"],
            ["M-301A", "Doublon", "Moteur"],
            ["M-100", "Déjà au projet", "MOTEUR"],
            [None, "Sans tag", "Autre"],
        ]})
        lignes, message = lire_liste(x, TYPES, {norm("M-100")})
        self.assertEqual([(l.tag, l.type_composant, l.erreur is None) for l in lignes], [
            ("M-301A", "MOTEUR", True), ("M-301B", "MOTEUR", False), ("M-301C", None, False),
            ("M-301A", "MOTEUR", False), ("M-100", "MOTEUR", False), (None, "AUTRE", True)])
        self.assertEqual(lignes[0].source, "Composants!3")
        self.assertIn("inconnu ou non admis", lignes[2].erreur)
        self.assertIn("en double", lignes[3].erreur)
        self.assertIn("déjà utilisé", lignes[4].erreur)
        self.assertEqual(message, "2 ligne(s) à créer, 4 refusée(s), à relire avant création")

    def test_sans_entete(self):
        lignes, message = lire_liste(classeur({"S": [["a", "b"], ["c", "d"]]}), TYPES, set())
        self.assertEqual(lignes, [])
        self.assertIn("en-tête introuvable", message)

    def test_type_manquant(self):
        lignes, _ = lire_liste(classeur({"S": [["Tag", "Désignation"], ["M-1", "Moteur"]]}), TYPES, set())
        self.assertIn("type de composant manquant", lignes[0].erreur)


if __name__ == "__main__":
    unittest.main()
