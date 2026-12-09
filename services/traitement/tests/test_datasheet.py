"""Lecture des datasheets Excel remplies (US-03, travail IMPORT_DATASHEET) : valeurs lues, manquantes signalées, rien d'inventé."""
import io
import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from openpyxl import Workbook  # noqa: E402

from datasheet import Exigence, est_xlsx, lire_datasheet, nombre  # noqa: E402

PUISSANCE = Exigence(1, ("M-101", "CMP-0001"), "PUISSANCE_NOMINALE", "Puissance nominale", True, "kW")
IP = Exigence(2, ("M-101", "CMP-0001"), "INDICE_PROTECTION", "Indice de protection (IP)", False, None)
TENSION = Exigence(3, ("M-101", "CMP-0001"), "TENSION", "Tension d'alimentation", True, "V")
PUISSANCE_2 = Exigence(4, ("M-102", "CMP-0002"), "PUISSANCE_NOMINALE", "Puissance nominale", True, "kW")


def classeur(feuilles: dict[str, list[list[object]]]) -> bytes:
    wb = Workbook()
    wb.remove(wb.active)
    for nom, lignes in feuilles.items():
        ws = wb.create_sheet(nom)
        for ligne in lignes:
            ws.append(ligne)
    tampon = io.BytesIO()
    wb.save(tampon)
    return tampon.getvalue()


class UnComposant(unittest.TestCase):
    def test_valeurs_lues_avec_leur_cellule(self):
        x = classeur({"Datasheet": [["Caractéristique", "Valeur"], ["Puissance nominale (kW)", 75], ["INDICE DE PROTECTION", "IP55"]]})
        v = {r.exigence_id: r for r in lire_datasheet(x, [PUISSANCE, IP, TENSION])}
        self.assertEqual((v[1].trouve, v[1].valeur_num, v[1].unite, v[1].source), (True, Decimal("75"), "kW", "Datasheet!B2"))
        self.assertEqual((v[2].trouve, v[2].valeur_texte), (True, "IP55"))
        self.assertFalse(v[3].trouve)
        self.assertEqual(v[3].source, "non trouvée dans la datasheet")

    def test_texte_chiffre_au_format_europeen(self):
        self.assertEqual(nombre("1 250,5 kW"), (Decimal("1250.5"), "kW"))
        self.assertEqual(nombre("400 V"), (Decimal("400"), "V"))
        x = classeur({"S": [["Puissance nominale", "75,5 kW"]]})
        self.assertEqual(lire_datasheet(x, [PUISSANCE])[0].valeur_num, Decimal("75.5"))

    def test_autre_unite_signalee_pas_convertie(self):
        x = classeur({"S": [["Puissance nominale", "100 hp"]]})
        r = lire_datasheet(x, [PUISSANCE])[0]
        self.assertFalse(r.trouve)
        self.assertIn("unité différente", r.source)

    def test_valeur_ambigue_signalee(self):
        x = classeur({"S": [["Puissance nominale", 75], ["Puissance nominale", 90]]})
        r = lire_datasheet(x, [PUISSANCE])[0]
        self.assertFalse(r.trouve)
        self.assertIn("ambiguë", r.source)

    def test_valeur_non_chiffree(self):
        r = lire_datasheet(classeur({"S": [["Puissance nominale", "à confirmer"]]}), [PUISSANCE])[0]
        self.assertFalse(r.trouve)
        self.assertIsNone(r.valeur_num)

    def test_libelle_sans_valeur(self):
        r = lire_datasheet(classeur({"S": [["Puissance nominale", None]]}), [PUISSANCE])[0]
        self.assertFalse(r.trouve)


class PlusieursComposants(unittest.TestCase):
    def test_une_feuille_par_composant(self):
        x = classeur({"M-101": [["Puissance nominale", 75]], "M-102": [["Puissance nominale", 110]]})
        v = {r.exigence_id: r.valeur_num for r in lire_datasheet(x, [PUISSANCE, PUISSANCE_2])}
        self.assertEqual(v, {1: Decimal("75"), 4: Decimal("110")})

    def test_tableau_avec_tag_par_ligne(self):
        x = classeur({"Tableau": [["Tag", "Caractéristique", "Valeur"], ["M-101", "Puissance nominale", 75], ["CMP-0002", "Puissance nominale", 110]]})
        v = {r.exigence_id: (r.valeur_num, r.source) for r in lire_datasheet(x, [PUISSANCE, PUISSANCE_2])}
        self.assertEqual(v, {1: (Decimal("75"), "Tableau!C2"), 4: (Decimal("110"), "Tableau!C3")})

    def test_ligne_sans_tag_ignoree(self):
        x = classeur({"Tableau": [["Puissance nominale", 75]]})
        self.assertFalse(any(r.trouve for r in lire_datasheet(x, [PUISSANCE, PUISSANCE_2])))

    def test_datasheet_orvaine_sans_tag_vaut_pour_toute_la_serie(self):
        from datasheet import lire_datasheet_orvaine
        x = classeur({"Datasheet": [["Puissance nominale (kW)", "30 kW"]]})
        v = {r.exigence_id: r.valeur_num for r in lire_datasheet_orvaine(x, [PUISSANCE, PUISSANCE_2])}
        self.assertEqual(v, {1: Decimal("30"), 4: Decimal("30")})

    def test_datasheet_orvaine_marquee_garde_la_regle_stricte(self):
        from datasheet import lire_datasheet_orvaine
        x = classeur({"M-101": [["Puissance nominale", 75]], "Autre": [["Puissance nominale", 90]]})
        v = {r.exigence_id: (r.trouve, r.valeur_num) for r in lire_datasheet_orvaine(x, [PUISSANCE, PUISSANCE_2])}
        self.assertEqual(v, {1: (True, Decimal("75")), 4: (False, None)})


class Format(unittest.TestCase):
    def test_xlsx_reconnu(self):
        self.assertTrue(est_xlsx(classeur({"S": [["a"]]})))
        self.assertFalse(est_xlsx(b"%PDF-1.7 ..."))

    def test_classeur_illisible_signale_sans_panne(self):
        # Même forme que le faux classeur des données de démonstration (backend/test/outils.mjs, xlsx())
        import zipfile
        from datasheet import ClasseurIllisible
        tampon = io.BytesIO()
        with zipfile.ZipFile(tampon, "w") as z:
            z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
            z.writestr("xl/workbook.xml", '<?xml version="1.0"?><workbook/>')
        contenu = tampon.getvalue()
        self.assertTrue(est_xlsx(contenu))
        with self.assertRaises(ClasseurIllisible):
            lire_datasheet(contenu, [PUISSANCE])


if __name__ == "__main__":
    unittest.main()
