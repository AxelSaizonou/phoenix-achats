"""Étape 2 de la MVP V1, partie B : décision antivirus du service de traitement (réponse Cyber 15, TR-52, R6).

Defender for Storage est simulé par un faux stockage Azure : ces tests prouvent la LOGIQUE de décision
(tout ce qui n'est pas « aucune menace » + contrôles de forme réussis reste bloqué), pas le comportement
réel de Defender, à vérifier sur le compte de stockage du pôle Cloud.
Lancement : python -m unittest discover -s services/traitement/tests -v   (aucune base, aucun réseau)
"""
from __future__ import annotations

import hashlib
import io
import os
import sys
import unittest
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

# Attente courte pour les tests : 0,3 s au lieu de 120 s, relecture toutes les 0,05 s
os.environ.update({"DEFENDER_ATTENTE_SECONDES": "0.3", "DEFENDER_INTERVALLE_SECONDES": "0.05", "PHOENIX_ENV": "", "NODE_ENV": "test"})
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import phoenix_traitement as pt  # noqa: E402

from azure.core.exceptions import ResourceExistsError, ResourceNotFoundError  # noqa: E402

PDF = b"%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"
MIME_PDF = "application/pdf"
MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def docx_avec_macros() -> bytes:
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", "<w:document/>")
        z.writestr("word/vbaProject.bin", "Attribute VB_Name")
    return tampon.getvalue()


class FauxStockage:
    """Verdicts successifs renvoyés à chaque relecture (None = pas encore analysé)."""

    def __init__(self, verdicts=(), quarantaine=None):
        self.verdicts = list(verdicts)
        self.lectures = 0
        self.quarantaine = quarantaine or {}
        self.sain = {}

    def verdict_defender(self, chemin):
        self.lectures += 1
        return self.verdicts.pop(0) if self.verdicts else None

    def lire(self, zone, chemin):
        return (self.quarantaine if zone == "quarantaine" else self.sain).get(chemin)

    def ecrire_sain(self, chemin, contenu):
        self.sain.setdefault(chemin, contenu)


class EnModeAzure(unittest.TestCase):
    def setUp(self):
        self._mode = pt.STORAGE_MODE
        pt.STORAGE_MODE = "azure"

    def tearDown(self):
        pt.STORAGE_MODE = self._mode


class DecisionDefender(EnModeAzure):
    def analyser(self, stockage, contenu=PDF, nom="offre.pdf", mime=MIME_PDF, empreinte=None):
        return pt.analyser(stockage, "p/k/doc/r/rev-0/x.pdf", contenu, nom, mime, empreinte or sha(contenu))

    def test_aucune_menace_et_controles_reussis_donne_sain(self):
        self.assertEqual(self.analyser(FauxStockage([pt.DEFENDER_AUCUNE_MENACE])), ("SAIN", None, pt.MOTEUR_DEFENDER))

    def test_malveillant_donne_rejet_avec_motif(self):
        etat, motif, moteur = self.analyser(FauxStockage([pt.DEFENDER_MALVEILLANT]))
        self.assertEqual((etat, moteur), ("REJETE", pt.MOTEUR_DEFENDER))
        self.assertIn("Defender", motif)

    def test_verdict_tardif_est_attendu(self):
        s = FauxStockage([None, None, pt.DEFENDER_AUCUNE_MENACE])
        self.assertEqual(self.analyser(s)[0], "SAIN")
        self.assertEqual(s.lectures, 3)

    def test_verdict_jamais_recu_reste_indetermine(self):
        s = FauxStockage([])
        etat, motif, _ = self.analyser(s)
        self.assertEqual(etat, "INDETERMINE")
        self.assertIn("non reçu", motif)
        self.assertGreater(s.lectures, 1, "le verdict est relu pendant le délai d'attente")

    def test_verdict_inexploitable_reste_indetermine(self):
        for verdict in ("Error", "Not Scanned", "valeur inconnue"):
            with self.subTest(verdict=verdict):
                self.assertEqual(self.analyser(FauxStockage([verdict]))[0], "INDETERMINE")

    def test_macros_rejetees_meme_sans_menace(self):
        contenu = docx_avec_macros()
        etat, motif, _ = self.analyser(FauxStockage([pt.DEFENDER_AUCUNE_MENACE]), contenu, "note.docx", MIME_DOCX)
        self.assertEqual(etat, "REJETE")
        self.assertIn("macros", motif)

    def test_empreinte_differente_rejetee_avant_le_verdict(self):
        s = FauxStockage([pt.DEFENDER_AUCUNE_MENACE])
        etat, motif, _ = self.analyser(s, empreinte="0" * 64)
        self.assertEqual(etat, "REJETE")
        self.assertIn("empreinte", motif)
        self.assertEqual(s.lectures, 0, "aucun verdict ne peut rattraper un fichier modifié")


class FausseConnexion:
    """Connexion psycopg minimale : enregistre les requêtes, renvoie la ligne du fichier."""

    def __init__(self, ligne):
        self.ligne, self.requetes = ligne, []

    def execute(self, sql, params=()):
        self.requetes.append(sql)
        ligne = self.ligne

        class R:
            def fetchone(self_inner):
                return ligne

        return R()

    def transaction(self):
        import contextlib

        return contextlib.nullcontext()


class TraitementComplet(EnModeAzure):
    """traiter_antivirus : sans verdict, le résultat n'est jamais écrit en base et rien n'est copié en zone saine."""

    def lancer(self, verdicts, contenu=PDF):
        chemin = "p/k/doc/r/rev-0/x.pdf"
        s = FauxStockage(verdicts, {chemin: contenu})
        pt._stockage = s
        conn = FausseConnexion((7, "offre.pdf", MIME_PDF, chemin, "EN_ATTENTE", sha(contenu)))
        try:
            return pt.traiter_antivirus(conn, {"fichier_id": 7}), conn, s
        finally:
            pt._stockage = None

    def test_sans_verdict_rien_n_est_ecrit_ni_copie(self):
        (reussi, message), conn, s = self.lancer([])
        self.assertFalse(reussi, "échec : la base relance le travail (3 essais), puis EN_ERREUR")
        self.assertIn("quarantaine", message)
        self.assertFalse(any("resultat_antivirus" in q for q in conn.requetes))
        self.assertEqual(s.sain, {})

    def test_sain_copie_en_zone_saine_puis_resultat(self):
        (reussi, message), conn, s = self.lancer([pt.DEFENDER_AUCUNE_MENACE])
        self.assertTrue(reussi, message)
        self.assertIn("p/k/doc/r/rev-0/x.pdf", s.sain)
        self.assertTrue(any("resultat_antivirus" in q for q in conn.requetes))

    def test_rejete_jamais_copie_en_zone_saine(self):
        (reussi, _), conn, s = self.lancer([pt.DEFENDER_MALVEILLANT])
        self.assertTrue(reussi)
        self.assertEqual(s.sain, {})
        self.assertTrue(any("resultat_antivirus" in q for q in conn.requetes))


class AdaptateurAzure(unittest.TestCase):
    """StockageAzure sur un faux client Blob : conteneurs, absence, non-écrasement, étiquette Defender."""

    class Blob:
        def __init__(self, magasin, cle):
            self.magasin, self.cle = magasin, cle

        def download_blob(self):
            if self.cle not in self.magasin["contenus"]:
                raise ResourceNotFoundError("absent")
            contenu = self.magasin["contenus"][self.cle]
            return type("D", (), {"readall": lambda _self: contenu})()

        def upload_blob(self, contenu, overwrite):
            self.magasin["overwrite"].append(overwrite)
            if self.cle in self.magasin["contenus"]:
                raise ResourceExistsError("existe")
            self.magasin["contenus"][self.cle] = contenu

        def get_blob_tags(self):
            return self.magasin["etiquettes"].get(self.cle, {})

    class Service:
        def __init__(self, magasin):
            self.magasin = magasin

        def get_blob_client(self, container, blob):
            return AdaptateurAzure.Blob(self.magasin, (container, blob))

    def setUp(self):
        self.m = {"contenus": {("quarantaine", "a.pdf"): PDF}, "etiquettes": {}, "overwrite": []}
        self.az = pt.StockageAzure(self.Service(self.m))

    def test_lecture_par_conteneur_et_absence(self):
        self.assertEqual(self.az.lire("quarantaine", "a.pdf"), PDF)
        self.assertIsNone(self.az.lire("sain", "a.pdf"))

    def test_ecriture_saine_sans_ecrasement(self):
        self.az.ecrire_sain("a.pdf", PDF)
        self.az.ecrire_sain("a.pdf", b"autre contenu")  # déjà présent : ignoré, pas d'erreur, pas d'écrasement
        self.assertEqual(self.m["contenus"][("sain", "a.pdf")], PDF)
        self.assertEqual(self.m["overwrite"], [False, False])

    def test_verdict_lu_dans_l_etiquette_de_la_quarantaine(self):
        self.assertIsNone(self.az.verdict_defender("a.pdf"))
        self.m["etiquettes"][("quarantaine", "a.pdf")] = {pt.DEFENDER_ETIQUETTE: pt.DEFENDER_MALVEILLANT}
        self.assertEqual(self.az.verdict_defender("a.pdf"), pt.DEFENDER_MALVEILLANT)


class AucuneSimulationEnProduction(unittest.TestCase):
    def test_sans_defender_ni_clamav_la_production_refuse(self):
        sauvegarde = (pt.STORAGE_MODE, pt.CLAMAV_HOST, pt.PRODUCTION)
        pt.STORAGE_MODE, pt.CLAMAV_HOST, pt.PRODUCTION = "local", "", True
        try:
            with self.assertRaises(RuntimeError):
                pt.moteur_actif()
        finally:
            pt.STORAGE_MODE, pt.CLAMAV_HOST, pt.PRODUCTION = sauvegarde


class ClamavAzureDemo(unittest.TestCase):
    def setUp(self):
        self.ancien = (pt.MODE_AV, pt.STORAGE_MODE, pt.PRODUCTION, pt.CLAMAV_HOST)
        self.environ = mock.patch.dict(os.environ, {"PHOENIX_MODE": "demo-azure", "DEMO_DONNEES": "fictives-uniquement"})
        self.environ.start()
        pt.MODE_AV, pt.STORAGE_MODE, pt.PRODUCTION, pt.CLAMAV_HOST = (
            "clamav-azure-demo", "azure", True, "127.0.0.1"
        )

    def tearDown(self):
        pt.MODE_AV, pt.STORAGE_MODE, pt.PRODUCTION, pt.CLAMAV_HOST = self.ancien
        self.environ.stop()

    def test_mode_explicite_refuse_un_moteur_distant(self):
        pt.CLAMAV_HOST = "antivirus.exemple.invalid"
        with self.assertRaisesRegex(RuntimeError, "localhost"):
            pt.moteur_actif()

    def test_mode_explicite_refuse_l_absence_de_donnees_fictives(self):
        os.environ["DEMO_DONNEES"] = ""
        with self.assertRaisesRegex(RuntimeError, "configuration explicite"):
            pt.moteur_actif()

    def test_clamav_sain_ne_depend_pas_d_un_verdict_defender(self):
        stockage = FauxStockage([])
        with mock.patch.object(pt, "analyse_clamav", return_value=(True, None, "ClamAV test")) as scanner:
            resultat = pt.analyser(stockage, "offre.pdf", PDF, "offre.pdf", MIME_PDF, sha(PDF))
        self.assertEqual(resultat, ("SAIN", None, "ClamAV test"))
        self.assertEqual(stockage.lectures, 0)
        scanner.assert_called_once_with(PDF)

    def test_clamav_detecte_eicar_et_garde_le_fichier_en_quarantaine(self):
        contenu = PDF + pt.EICAR
        stockage = FauxStockage([])
        with mock.patch.object(pt, "analyse_clamav", return_value=(False, "Eicar-Signature", "ClamAV test")):
            etat, motif, _ = pt.analyser(stockage, "offre.pdf", contenu, "offre.pdf", MIME_PDF, sha(contenu))
        self.assertEqual(etat, "REJETE")
        self.assertIn("Eicar", motif)
        self.assertEqual(stockage.lectures, 0)

    def test_signatures_non_datees_ou_perimees_refusees(self):
        with self.assertRaisesRegex(RuntimeError, "signatures"):
            pt.verifier_signatures_clamav("ClamAV sans date")
        with self.assertRaisesRegex(RuntimeError, "signatures"):
            pt.verifier_signatures_clamav("ClamAV 1.4.3/27000/Mon Jan 01 00:00:00 2024")
        recente = datetime.now(timezone.utc).strftime("%a %b %d %H:%M:%S %Y")
        pt.verifier_signatures_clamav(f"ClamAV 1.4.3/27000/{recente}")


if __name__ == "__main__":
    unittest.main()
