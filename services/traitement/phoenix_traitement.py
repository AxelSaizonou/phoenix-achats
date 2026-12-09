"""Service de traitement Phoenix (R-DEV-09, R-DEV-10) : antivirus et extraction des offres.

Se connecte avec un compte membre de phoenix_traitement (jamais l'API, jamais postgres) et
prend les travaux créés par la base (table travail) avec prendre_travail() — FOR UPDATE SKIP
LOCKED : plusieurs instances ne prennent jamais le même travail. Aucun utilisateur n'est posé
dans la transaction : la base reconnaît le traitement automatique.

Travaux traités :
  ANTIVIRUS         analyse du fichier en quarantaine ; sain → copie en zone saine puis
                    resultat_antivirus(SAIN) ; sinon resultat_antivirus(REJETE, motif).
                    Empreinte SHA-256 relue et comparée à celle du dépôt (fichier modifié = rejeté).
                    Production Azure (STORAGE_MODE=azure, réponse Cyber 15) : verdict de Defender for
                    Storage lu sur le fichier (étiquette d'index), attendu DEFENDER_ATTENTE_SECONDES ;
                    sans verdict ou verdict inexploitable : nouvel essai, jamais « sain ».
                    Repli hors Azure : ClamAV (clamd, CLAMAV_HOST). Sans les deux, et en développement
                    seulement (ANTIVIRUS_MODE=dev-controles-locaux) : contrôles locaux (type réel,
                    fichier de test EICAR, PDF chiffré, macros Office). CE N'EST PAS UN ANTIVIRUS :
                    le moteur enregistré en base le dit (« DEV-CONTROLES-LOCAUX (pas un antivirus) »).
  EXTRACTION_OFFRE  lecture du texte du PDF (pypdf) et recherche des 7 informations d'en-tête ;
                    « non trouvé » si absent. v1.34 : si IA_MODE ≠ off, l'IA lit aussi l'offre et Python
                    contrôle chaque valeur de l'IA (ia_extraction.py, E-124) ; écarts et résumé proposés
                    rangés à part. L'ingénieur valide ou corrige ensuite, dans tous les cas.
  IMPORT_DATASHEET  datasheet Excel remplie par le fournisseur (openpyxl, valeurs calculées) : une valeur
                    offerte par exigence, avec sa cellule ; introuvable, ambiguë ou autre unité → « non
                    trouvée » avec la raison. Règle de lecture dans datasheet.py. L'ingénieur valide ensuite.
                    v1.41 : datasheet d’Orvaine (exigences) en PDF lue par l'IA si IA_MODE ≠ off (usage 2) ;
                    chaque exigence proposée porte sa phrase et sa page, vérifiées par Python, et reste
                    « à vérifier » par l'ING ou le PM : la base refuse la publication de la RFQ avant.
Non traité (laissé en attente, visible dans la supervision) :
  VERROUILLAGE_ARCHIVE verrouillage du stockage objet (Azure immutabilité) : pôle Cloud.

Tâches planifiées : relancer_travaux_bloques() toutes les 5 minutes, archiver_projets() chaque jour.

Usage : .venv/Scripts/python phoenix_traitement.py [--une-fois]
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import socket
import struct
import sys
import time
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

import psycopg

import ia_extraction
import ia_rfq

RACINE = Path(__file__).resolve().parents[2]
log = logging.getLogger("phoenix-traitement")


def charger_env() -> None:
    fichier = RACINE / ".env"
    if not fichier.exists():
        return
    for ligne in fichier.read_text(encoding="utf-8").splitlines():
        ligne = ligne.strip()
        if not ligne or ligne.startswith("#") or "=" not in ligne:
            continue
        cle, valeur = ligne.split("=", 1)
        os.environ.setdefault(cle.strip(), valeur.strip())


charger_env()
DSN = os.environ.get("TRAITEMENT_DATABASE_URL", "")
ENV = os.environ.get("PHOENIX_ENV", "")
PRODUCTION = os.environ.get("NODE_ENV") == "production" or ENV == "PROD"
MODE_AV = os.environ.get("ANTIVIRUS_MODE", "")
CLAMAV_HOST = os.environ.get("CLAMAV_HOST", "")
CLAMAV_PORT = int(os.environ.get("CLAMAV_PORT", "3310"))
STOCKAGE = (RACINE / os.environ.get("STORAGE_DIR", "stockage-dev")).resolve()
EXECUTANT = os.environ.get("TRAITEMENT_EXECUTANT", f"python-{socket.gethostname()}-{os.getpid()}")
TAILLE_MAX = int(float(os.environ.get("FICHIER_TAILLE_MAX_MO", "50")) * 1024 * 1024)
MOTEUR_DEV = "DEV-CONTROLES-LOCAUX (pas un antivirus)"

# Stockage : local (développement) ou azure (production, identité managée, sans accès public)
STORAGE_MODE = os.environ.get("STORAGE_MODE", "local")
AZURE_COMPTE = os.environ.get("AZURE_STORAGE_ACCOUNT", "")
CONTENEURS = {
    "quarantaine": os.environ.get("AZURE_STORAGE_CONTAINER_QUARANTAINE", "quarantaine"),
    "sain": os.environ.get("AZURE_STORAGE_CONTAINER_SAIN", "sain"),
}
# Defender for Storage (réponse Cyber 15) : analyse à l'arrivée du fichier en quarantaine ; verdict inscrit
# en étiquette d'index sur le fichier. [H] Nom et valeurs de l'étiquette à confirmer sur le compte du pôle Cloud.
MOTEUR_DEFENDER = "Microsoft Defender for Storage"
DEFENDER_ETIQUETTE = os.environ.get("DEFENDER_ETIQUETTE", "Malware Scanning scan result")
DEFENDER_AUCUNE_MENACE = "No threats found"
DEFENDER_MALVEILLANT = "Malicious"
DEFENDER_ATTENTE_S = float(os.environ.get("DEFENDER_ATTENTE_SECONDES", "120"))
DEFENDER_INTERVALLE_S = float(os.environ.get("DEFENDER_INTERVALLE_SECONDES", "5"))
EICAR = rb"X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"


def clamav_azure_demo_autorise() -> bool:
    """Exception explicite pour la DEMO fictive ; le moteur reste sur localhost."""
    return (
        MODE_AV == "clamav-azure-demo"
        and STORAGE_MODE == "azure"
        and PRODUCTION
        and os.environ.get("PHOENIX_MODE") == "demo-azure"
        and os.environ.get("DEMO_DONNEES") == "fictives-uniquement"
        and CLAMAV_HOST == "127.0.0.1"
    )


def verifier_signatures_clamav(version: str) -> None:
    """Refuser les scans si la base ClamAV date de plus de 48 heures."""
    try:
        nom, numero, horodatage = version.split("/", 2)
        if not nom.startswith("ClamAV ") or not numero.isdigit():
            raise ValueError("version ou base absente")
        instant = datetime.strptime(horodatage.strip(), "%a %b %d %H:%M:%S %Y").replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - instant).total_seconds()
        if age < -300 or age > 48 * 3600:
            raise ValueError("signatures trop anciennes ou date future")
    except ValueError:
        raise RuntimeError("ClamAV : signatures non datées, invalides ou âgées de plus de 48 heures ; fichier conservé en quarantaine") from None


def chemin_local(zone: str, chemin: str) -> Path:
    base = (STOCKAGE / zone).resolve()
    cible = (base / Path(*chemin.split("/"))).resolve()
    if base not in cible.parents:
        raise ValueError("chemin hors zone")
    # Windows : au-delà de 260 caractères, préfixe des chemins longs (dossiers OneDrive profonds)
    prefixe = "\\\\?\\"
    if os.name == "nt" and not str(cible).startswith(prefixe):
        return Path(prefixe + str(cible))
    return cible


class StockageLocal:
    """Développement : dossiers quarantaine/ et sain/ sous STORAGE_DIR. Pas de verdict Defender."""

    def lire(self, zone: str, chemin: str) -> bytes | None:
        source = chemin_local(zone, chemin)
        return source.read_bytes() if source.exists() else None

    def ecrire_sain(self, chemin: str, contenu: bytes) -> None:
        cible = chemin_local("sain", chemin)
        cible.parent.mkdir(parents=True, exist_ok=True)
        try:
            with open(cible, "xb") as f:  # jamais d'écrasement : le nom est l'empreinte du contenu
                f.write(contenu)
        except FileExistsError:
            pass

    def verdict_defender(self, chemin: str) -> str | None:
        return None


class StockageAzure:
    """Production : Azure Blob par identité managée (aucun secret). Lecture de l'étiquette Defender."""

    def __init__(self, service=None) -> None:
        if service is None:
            from azure.identity import DefaultAzureCredential
            from azure.storage.blob import BlobServiceClient

            if not AZURE_COMPTE:
                raise RuntimeError("STORAGE_MODE=azure : AZURE_STORAGE_ACCOUNT manquant")
            service = BlobServiceClient(f"https://{AZURE_COMPTE}.blob.core.windows.net", credential=DefaultAzureCredential())
        self.service = service

    def _blob(self, zone: str, chemin: str):
        return self.service.get_blob_client(container=CONTENEURS[zone], blob=chemin)

    def lire(self, zone: str, chemin: str) -> bytes | None:
        from azure.core.exceptions import ResourceNotFoundError

        try:
            return self._blob(zone, chemin).download_blob().readall()
        except ResourceNotFoundError:
            return None

    def ecrire_sain(self, chemin: str, contenu: bytes) -> None:
        from azure.core.exceptions import ResourceExistsError

        try:
            self._blob("sain", chemin).upload_blob(contenu, overwrite=False)  # jamais d'écrasement
        except ResourceExistsError:
            pass

    def verdict_defender(self, chemin: str) -> str | None:
        return (self._blob("quarantaine", chemin).get_blob_tags() or {}).get(DEFENDER_ETIQUETTE)


_stockage = None


def stockage_actif():
    global _stockage
    if _stockage is None:
        _stockage = StockageAzure() if STORAGE_MODE == "azure" else StockageLocal()
    return _stockage


def attendre_verdict(stockage, chemin: str, attente_s: float = DEFENDER_ATTENTE_S, intervalle_s: float = DEFENDER_INTERVALLE_S,
                     dormir=time.sleep, horloge=time.monotonic) -> str | None:
    """Relit l'étiquette Defender jusqu'à un verdict ou la fin du délai. None = pas de verdict."""
    fin = horloge() + attente_s
    while True:
        verdict = stockage.verdict_defender(chemin)
        if verdict:
            return verdict
        if horloge() >= fin:
            return None
        dormir(intervalle_s)


# ----------------------------------------------------------------------------- Antivirus
def analyse_clamav(contenu: bytes) -> tuple[bool, str | None, str]:
    """Protocole clamd INSTREAM. Renvoie (sain, motif, moteur)."""
    with socket.create_connection((CLAMAV_HOST, CLAMAV_PORT), timeout=60) as s:
        s.sendall(b"zVERSION\0")
        version = s.recv(1024).strip(b"\0").decode(errors="replace")
    if clamav_azure_demo_autorise():
        verifier_signatures_clamav(version)
    with socket.create_connection((CLAMAV_HOST, CLAMAV_PORT), timeout=120) as s:
        s.sendall(b"zINSTREAM\0")
        for i in range(0, len(contenu), 65536):
            bloc = contenu[i : i + 65536]
            s.sendall(struct.pack("!L", len(bloc)) + bloc)
        s.sendall(struct.pack("!L", 0))
        reponse = s.recv(4096).strip(b"\0").decode(errors="replace")
    # clamd répond déjà « ClamAV 1.4.3/base/date » : ne pas répéter le nom du moteur
    moteur = (version if version.startswith("ClamAV") else f"ClamAV {version}")[:200]
    if reponse.strip() == "stream: OK":
        return True, None, moteur
    if reponse.startswith("stream: ") and reponse.rstrip().endswith(" FOUND"):
        return False, "virus détecté : " + reponse.split(":", 1)[-1].replace("FOUND", "").strip(), moteur
    raise RuntimeError("réponse ClamAV inattendue : " + reponse)


def type_reel(contenu: bytes, nom: str) -> str | None:
    ext = nom.rsplit(".", 1)[-1].lower() if "." in nom else ""
    if contenu.startswith(b"%PDF-"):
        return "application/pdf" if ext == "pdf" else None
    if contenu.startswith(b"PK\x03\x04"):
        return {
            "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }.get(ext)
    if contenu.startswith(bytes.fromhex("d0cf11e0a1b11ae1")):
        return "application/vnd.ms-excel" if ext == "xls" else None
    if contenu.startswith(b"AC10"):
        return "image/vnd.dwg" if ext == "dwg" else None
    return None


def controles_locaux(contenu: bytes, nom: str, type_declare: str) -> tuple[bool, str | None]:
    """Contrôles de forme (R-DEV-10) : ils complètent un antivirus, ils ne le remplacent pas."""
    if len(contenu) > TAILLE_MAX:
        return False, "taille supérieure à la limite"
    if EICAR in contenu:
        return False, "fichier de test EICAR détecté"
    reel = type_reel(contenu, nom)
    if reel is None or reel != type_declare:
        return False, "type réel du fichier non admis ou différent de l'extension"
    if reel == "application/pdf" and re.search(rb"/Encrypt\b", contenu):
        return False, "PDF chiffré"
    if contenu.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(contenu)) as z:
                noms = [n.lower() for n in z.namelist()]
        except zipfile.BadZipFile:
            return False, "fichier Office corrompu"
        if any(n.endswith("vbaproject.bin") for n in noms):
            return False, "macros Office"
    if reel == "application/vnd.ms-excel" and b"_VBA_PROJECT" in contenu:
        return False, "macros Office"
    return True, None


def moteur_actif() -> str:
    if MODE_AV == "clamav-azure-demo":
        if not clamav_azure_demo_autorise():
            raise RuntimeError("ClamAV Azure démo : configuration explicite requise et moteur sur localhost uniquement")
        return "ClamAV"
    if STORAGE_MODE == "azure":
        return MOTEUR_DEFENDER
    if CLAMAV_HOST:
        return "ClamAV"
    if MODE_AV == "dev-controles-locaux" and ENV == "DEV" and not PRODUCTION:
        return MOTEUR_DEV
    raise RuntimeError("aucun antivirus configuré (Defender en STORAGE_MODE=azure, ou CLAMAV_HOST) : fichier laissé en quarantaine")


def analyser(stockage, chemin: str, contenu: bytes, nom: str, mime: str, empreinte: str) -> tuple[str, str | None, str]:
    """Décision antivirus. Renvoie (etat, motif, moteur), etat = SAIN, REJETE ou INDETERMINE.
    INDETERMINE = pas de verdict exploitable : nouvel essai, le fichier reste en quarantaine (jamais sain)."""
    moteur = moteur_actif()
    # Intégrité (R6) : le fichier relu doit être celui déposé ; sinon il a été modifié dans le stockage
    if hashlib.sha256(contenu).hexdigest() != empreinte:
        return "REJETE", "empreinte SHA-256 différente de celle du dépôt (fichier modifié dans le stockage)", moteur
    if STORAGE_MODE == "azure" and not clamav_azure_demo_autorise():
        verdict = attendre_verdict(stockage, chemin)
        if verdict is None:
            return "INDETERMINE", f"verdict Defender non reçu après {DEFENDER_ATTENTE_S:.0f} s", moteur
        if verdict == DEFENDER_MALVEILLANT:
            return "REJETE", "menace détectée par Defender for Storage", moteur
        if verdict != DEFENDER_AUCUNE_MENACE:
            return "INDETERMINE", f"verdict Defender inexploitable : « {verdict} »", moteur
    elif CLAMAV_HOST:
        sain, motif, moteur = analyse_clamav(contenu)
        if not sain:
            return "REJETE", motif, moteur
    # Contrôles de forme, après l'antivirus : macros, PDF chiffré, type réel (politique Phoenix, R-DEV-10)
    sain, motif = controles_locaux(contenu, nom, mime)
    return ("SAIN" if sain else "REJETE"), motif, moteur


def traiter_antivirus(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    f = conn.execute(
        "SELECT fichier_id, nom_origine, type_mime, chemin_stockage, statut_antivirus, empreinte_sha256 FROM fichier WHERE fichier_id = %s",
        (travail["fichier_id"],),
    ).fetchone()
    if f is None:
        return False, "fichier inconnu"
    fichier_id, nom, mime, chemin, statut, empreinte = f
    if statut != "EN_ATTENTE":
        return True, f"déjà analysé ({statut})"
    stockage = stockage_actif()
    contenu = stockage.lire("quarantaine", chemin)
    if contenu is None:
        return False, "fichier absent de la quarantaine"

    etat, motif, moteur = analyser(stockage, chemin, contenu, nom, mime, empreinte.strip())
    if etat == "INDETERMINE":
        return False, f"{motif} : nouvel essai, fichier laissé en quarantaine"
    sain = etat == "SAIN"
    if sain:
        stockage.ecrire_sain(chemin, contenu)
    with conn.transaction():
        conn.execute("SELECT resultat_antivirus(%s, %s, %s, %s)", (fichier_id, sain, moteur, motif))
    return True, ("sain" if sain else "rejeté : " + str(motif)) + " · " + moteur


# ----------------------------------------------------------------------------- Extraction
MOTIFS = {
    "FOURNISSEUR": re.compile(
        r"\b([A-Z][A-Za-z0-9&.'\- ]{1,60}?\s(?:AG|GmbH|S\.?A\.?S?|SARL|Ltda\.?|Ltd\.?|Limited|Inc\.?|LLC|B\.?V\.?|N\.?V\.?|S\.p\.A\.?|Oy|AB|SE))\b"
    ),
    # 24/11 (N48, F7) : « Offer ref. : X » et « Proposal ref. X » forment une seule étiquette (avant, « ref. » était pris
    # pour la référence) ; une référence peut contenir une espace (« BAT 2026/FAN/0047 ») et doit contenir un chiffre (VALIDE)
    "REFERENCE": re.compile(
        r"\b(?:(?:offer|quotation|proposal|offre|devis)\s+(?:ref(?:erence)?\b\.?|r[ée]f[ée]rence|n[o°º](?![a-z])\.?|number|num[ée]ro|#)"
        r"|offer|quotation|proposal|offre|devis|ref(?:erence\b|\b\.?)|r[ée]f[ée]rence)"
        r"\s*(?:n[o°º](?![a-z])\.?|number|num[ée]ro|#)?\s*[:\-]?[ \t]*([A-Z0-9][A-Z0-9/\-_.]{2,40}(?:[ \t][A-Z0-9/\-_.]*\d[A-Z0-9/\-_.]*){0,2})",
        re.I,
    ),
    # 24/11 : date anglaise « October 3, 2026 » ajoutée
    "DATE_OFFRE": re.compile(
        r"\b(?:date(?:d)?|du|le)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{1,2}\s+[A-Za-zéû]+\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},\s*\d{4})",
        re.I,
    ),
    # 24/11 (F8) : espace fine (U+2009) admise entre les milliers ; « Sous-total », « Subtotal » et « Total weight / poids »
    # ne sont plus pris pour le prix
    "PRIX_TOTAL": re.compile(
        r"(?<!sous-)(?<!sous )(?<!sub-)(?<!sub)\b(?:total|grand\s+total|net\s+total|prix\s+total(?:\s+net)?|montant\s+total|total\s+price|total\s+amount)\b"
        r"(?!\s*(?:weight|poids|mass|masse|qty|quantit))[^\d\n]{0,30}?(?:EUR|USD|GBP|AZN|€|\$|£)?\s*(\d{1,3}(?:[  .,  ]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)",
        re.I,
    ),
    "DEVISE": re.compile(r"(\bEUR\b|\bUSD\b|\bGBP\b|\bAZN\b|€|\$|£)"),
    "INCOTERM": re.compile(r"\b((?:EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)(?:[ \t]+[A-Z][A-Za-zÀ-ÿ\-]+){0,2})"),
    "DELAI": re.compile(
        r"\b(?:lead\s*time|delivery\s*(?:time|period)|d[ée]lai(?:\s+de\s+livraison)?)\b\s*[:\-]?\s*((?:\d+\s*(?:-|à|to)\s*)?\d+\s*(?:weeks?|semaines?|days?|jours?|months?|mois)(?:\s+ARO)?)",
        re.I,
    ),
}
SYMBOLES = {"€": "EUR", "$": "USD", "£": "GBP"}
# Une valeur trouvée n'est retenue que si elle passe ce contrôle ; sinon on cherche l'occurrence suivante
VALIDE = {"REFERENCE": lambda v: any(c.isdigit() for c in v)}


def extraire(textes: list[str]) -> dict[str, tuple[str, int] | None]:
    trouve: dict[str, tuple[str, int] | None] = {c: None for c in MOTIFS}
    for numero, texte in enumerate(textes, start=1):
        for champ, motif in MOTIFS.items():
            if trouve[champ] is None:
                for m in motif.finditer(texte):
                    valeur = " ".join(m.group(1).split())[:200].rstrip(".")
                    if VALIDE.get(champ, bool)(valeur):
                        trouve[champ] = (SYMBOLES.get(valeur, valeur), numero)
                        break
    return trouve


# v1.34 · Extraction par l'IA, contrôlée par Python (ia_extraction.py) ; IA_MODE=off par défaut : Python seul
try:
    IA = ia_extraction.lire_reglages()
except ia_extraction.ErreurIA as e:  # réglage contraire aux garde-fous : le service refuse de démarrer (main)
    IA, IA_REFUS = None, str(e)
else:
    IA_REFUS = ""

EXIGENCES_RFQ = """
SELECT coalesce(c.tag, c.designation) || ' · ' || k.libelle || ' : ' ||
       CASE e.operateur WHEN 'EGAL' THEN coalesce(e.valeur_texte, e.valeur_min::text)
                        WHEN 'MIN' THEN '≥ ' || e.valeur_min WHEN 'MAX' THEN '≤ ' || e.valeur_max
                        ELSE e.valeur_min || ' à ' || e.valeur_max END
       || coalesce(' ' || e.unite, '') || CASE WHEN e.critique THEN ' (non négociable)' ELSE '' END
  FROM rfq r JOIN composant c ON c.package_id = r.package_id
  JOIN exigence e ON e.composant_id = c.composant_id JOIN caracteristique k ON k.code = e.caracteristique
 WHERE r.rfq_id = rfq_de_version(%s) AND e.actif AND e.visible_fournisseur   -- exigences internes : jamais à l'IA (P1-6)
 ORDER BY c.composant_id, e.exigence_id LIMIT 300"""


def analyser_par_ia(conn: psycopg.Connection, version_id: int, textes: list[str], contenu: bytes = b"") -> tuple[ia_extraction.Analyse | None, str]:
    """Analyse de l'IA, ou (None, raison) : désactivée, projet SECRET, scan sans lecture d'images, panne.
    Ne lève jamais d'exception."""
    if IA is None or IA.mode == "off":
        return None, ""
    scan = not any(textes)
    if scan and not IA.vision_pages:
        return None, ""
    secret = conn.execute(
        "SELECT p.classification = 'SECRET' FROM projet p WHERE p.projet_id = projet_de_rfq(rfq_de_version(%s))", (version_id,),
    ).fetchone()[0]
    if secret:
        return None, "IA non utilisée (projet SECRET)"
    exigences = "\n".join(r[0] for r in conn.execute(EXIGENCES_RFQ, (version_id,)).fetchall() if r[0])
    devises = {r[0] for r in conn.execute("SELECT code FROM devise WHERE actif").fetchall()}
    images = ia_extraction.rendre_images(contenu, IA.vision_pages) if scan and IA.mode != "rejeu" else None
    if scan and not images and IA.mode != "rejeu":
        return None, "IA : scan, pages impossibles à rendre en images"
    debut = time.monotonic()
    modele = IA.modele
    try:
        if IA.mode == "rejeu":  # développement seulement : réponse d'une vraie mesure, retrouvée par l'empreinte du PDF
            modele, brut = ia_extraction.rejouer(IA, contenu)
        else:
            brut = ia_extraction.appeler(IA, exigences, textes, images=images)
        analyse = ia_extraction.valider(brut, textes, devises, exigences=ia_extraction.lignes_exigences(exigences))
        analyse.modele = modele
    except ia_extraction.ErreurIA as e:
        log.warning("IA : version %s, %s : Python seul", version_id, e)  # jamais le contenu (R-DEV-04)
        return None, f"IA indisponible ({e}) : Python seul"
    analyse.duree_ms = int((time.monotonic() - debut) * 1000)
    analyse.lecture = "IMAGES" if scan else "TEXTE"
    log.info("IA : version %s lue en %.1f s (%s, %d champs, %d écarts proposés)", version_id, analyse.duree_ms / 1000,
             analyse.lecture.lower(), len(analyse.champs), len(analyse.ecarts))
    return analyse, ""


def traiter_extraction(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    from lecture_pdf import PdfIllisible, lire_textes_pdf

    v = conn.execute(
        """SELECT v.version_id, f.chemin_stockage, f.statut_antivirus FROM version_offre v JOIN fichier f USING (fichier_id)
            WHERE v.fichier_id = %s""",
        (travail["fichier_id"],),
    ).fetchone()
    if v is None:
        return False, "version d'offre introuvable pour ce fichier"
    version_id, chemin, statut = v
    if statut != "SAIN":
        return False, "fichier non sain"
    contenu = stockage_actif().lire("sain", chemin)  # disque local ou Azure Blob (zone saine)
    if contenu is None:
        return False, "fichier absent de la zone saine"
    # MS-34 (R17) : lecture dans un processus enfant limité à 60 s et 512 Mo. Un PDF piégé ou mal formé
    # ne bloque plus la file : rien n'est trouvé, l'ingénieur saisit les valeurs, le travail suivant passe.
    try:
        textes = lire_textes_pdf(contenu)
        illisible = None
    except PdfIllisible as e:
        textes, illisible = [], str(e)
    resultats = extraire(textes)
    # Un PDF illisible n'est jamais rouvert pour l'IA (rendu en images compris) : MS-34, R17
    analyse, note_ia = (None, "") if illisible else analyser_par_ia(conn, version_id, textes, contenu)
    lignes = ia_extraction.fusionner(resultats, analyse)
    if analyse is not None:
        ia_extraction.completer_par_python(analyse, lignes, textes)  # Incoterm, délai, devise, garantie : Python tranche
    with conn.transaction():
        for l in lignes:
            # ON CONFLICT : l'ingénieur a pu saisir la valeur à la main avant l'extraction
            conn.execute(
                """INSERT INTO valeur_extraite (version_id, champ, trouve, valeur_brute, page_source, source, controle, valeur_python, citation)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (version_id, champ) DO NOTHING""",
                (version_id, l.champ, l.trouve, l.valeur_brute, l.page_source, l.source, l.controle, l.valeur_python, l.citation),
            )
        nouvelle = analyse is not None and analyse.resume and conn.execute(
            """INSERT INTO analyse_ia (version_id, modele, hebergement, resume, lecture, duree_ms) VALUES (%s, %s, %s, %s, %s, %s)
               ON CONFLICT (version_id) DO NOTHING RETURNING version_id""",
            (version_id, analyse.modele[:100], IA.hebergement, analyse.resume, analyse.lecture, analyse.duree_ms),
        ).fetchone()
        if nouvelle:  # une analyse déjà rangée n'est jamais complétée après coup
            for numero, e in enumerate(analyse.ecarts, start=1):
                conn.execute(
                    """INSERT INTO ecart_ia (version_id, numero, gravite, description, exigence_rfq, page_offre)
                       VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING""",
                    (version_id, numero, e["gravite"], e["description"], e["exigence_rfq"], e["page_offre"]),
                )
    if illisible:  # MS-34 : PDF piégé ou mal formé, jamais relu ni envoyé à l'IA
        log.warning("Extraction impossible, fichier %s : %s", travail["fichier_id"], illisible)
        return True, f"extraction impossible ({illisible}) : 0 / 7 trouvé, saisie par l'ingénieur"
    if not any(textes) and analyse is None:
        return True, "PDF sans texte lisible (scan ?) : 0 / 7 trouvé, saisie par l'ingénieur" + (f" ; {note_ia}" if note_ia else "")
    nb = sum(1 for l in lignes if l.trouve)
    message = f"{nb} / 7 informations trouvées ({len(textes)} pages lues)"
    if analyse is not None:
        nb_ia = sum(1 for l in lignes if l.source == "IA")
        nb_ok = sum(1 for l in lignes if l.controle == "CONCORDANTE")
        message += f" ; IA {IA.hebergement.lower()} : {nb_ia} lues dont {nb_ok} concordantes avec Python, {len(analyse.ecarts)} écarts proposés"
        if analyse.ecarts_retires:
            message += f" ({analyse.ecarts_retires} retirés par Python : caractéristiques différentes ou valeur au moins aussi bonne)"
    elif note_ia:
        message += f" ; {note_ia}"
    return True, message[:500]


# ----------------------------------------------------------------------------- Import de la datasheet remplie
def traiter_import_datasheet(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    """US-03 : valeurs offertes lues dans la datasheet Excel du fournisseur, à valider par l'ING (écran Conformité)."""
    from datasheet import ClasseurIllisible, Exigence, est_xlsx, lire_datasheet

    p = conn.execute(
        """SELECT po.version_id, f.chemin_stockage, f.statut_antivirus, o.rfq_id
             FROM piece_offre po JOIN fichier f USING (fichier_id)
             JOIN version_offre v USING (version_id) JOIN offre o USING (offre_id)
            WHERE po.fichier_id = %s AND po.type_piece = 'DATASHEET_REMPLIE'""",
        (travail["fichier_id"],),
    ).fetchone()
    if p is None:
        return traiter_exigences_orvaine(conn, travail)  # v1.25 : datasheet d’Orvaine, import demandé par l'ING ou le PM
    version_id, chemin, statut, rfq_id = p
    if statut != "SAIN":
        return False, "fichier non sain"
    contenu = stockage_actif().lire("sain", chemin)
    if contenu is None:
        return False, "fichier absent de la zone saine"
    if not est_xlsx(contenu):
        return True, "datasheet non Excel (.xlsx) : valeurs à saisir par l'ingénieur"
    lignes = conn.execute(
        """SELECT e.exigence_id, k.tag, k.reference, e.caracteristique, ca.libelle, ca.type_valeur = 'NUMERIQUE', e.unite
             FROM exigence e JOIN composant k USING (composant_id) JOIN caracteristique ca ON ca.code = e.caracteristique
             JOIN rfq r ON r.package_id = k.package_id
            WHERE r.rfq_id = %s AND e.actif
              AND e.visible_fournisseur  -- v1.32 · ticket #109 : aucune valeur attendue du fournisseur sur une exigence interne
            ORDER BY e.exigence_id""",
        (rfq_id,),
    ).fetchall()
    if not lignes:
        return True, "aucune exigence sur ce package : rien à importer"
    exigences = [Exigence(l[0], tuple(x for x in (l[1], l[2]) if x), l[3], l[4], l[5], l[6]) for l in lignes]
    try:
        valeurs = lire_datasheet(contenu, exigences)
    except ClasseurIllisible as e:
        return True, f"classeur Excel illisible ({e}) : valeurs à saisir par l'ingénieur"
    with conn.transaction():
        for v in valeurs:
            # ON CONFLICT : l'ingénieur a pu saisir la valeur à la main avant l'import
            conn.execute(
                """INSERT INTO valeur_offre (version_id, exigence_id, trouve, valeur_texte, valeur_num, unite, source, methode)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, 'IMPORT_EXCEL') ON CONFLICT (version_id, exigence_id) DO NOTHING""",
                (version_id, v.exigence_id, v.trouve, v.valeur_texte, v.valeur_num, v.unite, v.source),
            )
    nb = sum(1 for v in valeurs if v.trouve)
    return True, f"{nb} / {len(valeurs)} valeurs lues dans la datasheet, à valider par l'ingénieur"


def traiter_exigences_orvaine(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    """v1.25 · US-03 : exigences lues dans une datasheet Excel d’Orvaine, pour les composants liés à ce document.
    Caractéristiques cherchées : celles du type de chaque composant (toutes, si le type n'en propose aucune).
    Une exigence déjà saisie n'est jamais écrasée ; l'ING contrôle ensuite le tableau des exigences."""
    from datasheet import ClasseurIllisible, Exigence, est_xlsx, lire_datasheet_orvaine

    r = conn.execute(
        """SELECT rv.revision_id, f.chemin_stockage, f.statut_antivirus, d.document_id
             FROM revision_document rv JOIN document d USING (document_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
            WHERE rv.fichier_id = %s AND d.famille = 'DS'""",
        (travail["fichier_id"],),
    ).fetchone()
    if r is None:
        return False, "datasheet introuvable pour ce fichier"
    revision_id, chemin, statut, document_id = r
    if statut != "SAIN":
        return False, "fichier non sain"
    contenu = stockage_actif().lire("sain", chemin)
    if contenu is None:
        return False, "fichier absent de la zone saine"
    xlsx = est_xlsx(contenu)
    if not xlsx and not contenu.startswith(b"%PDF"):
        return True, "datasheet ni Excel (.xlsx) ni PDF : exigences à saisir à la main"
    lignes = conn.execute(
        """SELECT k.composant_id, k.projet_id, k.tag, k.reference, ca.code, ca.libelle, ca.type_valeur = 'NUMERIQUE', ca.unite
             FROM document_composant dc JOIN composant k USING (composant_id)
             JOIN caracteristique ca ON ca.actif AND (
                  ca.code IN (SELECT tcc.caracteristique FROM type_composant_caracteristique tcc WHERE tcc.type_composant = k.type_composant)
                  OR NOT EXISTS (SELECT 1 FROM type_composant_caracteristique tcc WHERE tcc.type_composant = k.type_composant))
            WHERE dc.document_id = %s ORDER BY k.composant_id, ca.code""",
        (document_id,),
    ).fetchall()
    if not lignes:
        return True, "datasheet liée à aucun composant : rien à importer"
    if not xlsx:
        return exigences_par_ia(conn, contenu, lignes, revision_id)
    cible = {i: l for i, l in enumerate(lignes)}
    exigences = [Exigence(i, tuple(x for x in (l[2], l[3]) if x), l[4], l[5], l[6], l[7]) for i, l in cible.items()]
    ecrites = 0
    try:
        valeurs = lire_datasheet_orvaine(contenu, exigences)
    except ClasseurIllisible as e:
        return True, f"classeur Excel illisible ({e}) : exigences à saisir à la main"
    trouvees = sum(1 for v in valeurs if v.trouve)
    with conn.transaction():
        for v in valeurs:
            if not v.trouve:
                continue
            composant_id, projet_id, *_ , code, _lib, _num, unite = cible[v.exigence_id]
            # ON CONFLICT : une exigence active déjà saisie par l'ING ou le PM est gardée telle quelle
            res = conn.execute(
                """INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte, valeur_min, unite,
                                         source_revision_id, methode)
                   VALUES (%s, %s, %s, 'EGAL', %s, %s, %s, %s, 'IMPORT_EXCEL')
                   ON CONFLICT (composant_id, caracteristique) WHERE actif DO NOTHING""",
                (composant_id, projet_id, code, v.valeur_texte, v.valeur_num, unite, revision_id),
            )
            ecrites += res.rowcount
    return True, f"{ecrites} exigence(s) importée(s) ; {trouvees - ecrites} déjà saisie(s), gardée(s) ; {len(exigences) - trouvees} non trouvée(s) sur {len(exigences)} cherchées"


def exigences_par_ia(conn: psycopg.Connection, contenu: bytes, lignes: list, revision_id: int) -> tuple[bool, str]:
    """v1.41 · E-172, usage 2 : datasheet PDF d’Orvaine lue par l'IA ; chaque exigence gardée porte sa phrase recopiée,
    vérifiée sur sa page par Python, et reste « à vérifier » par l'ING ou le PM (la base refuse la publication avant)."""
    from lecture_pdf import PdfIllisible, lire_textes_pdf

    refus = ia_refusee_pour_projet(conn, lignes[0][1])
    if refus:
        return True, f"datasheet PDF : {refus} ; exigences à saisir à la main"
    cibles = {n: {"composant": l[2] or l[3], "code": l[4], "libelle": l[5], "numerique": l[6], "unite": l[7], "ligne": l}
              for n, l in enumerate(lignes, start=1)}
    try:
        textes = lire_textes_pdf(contenu)
        modele, brut = ia_rfq.demander(IA, ia_rfq.CONSIGNE_EXIGENCES, ia_rfq.contenu_exigences(cibles, textes, IA.max_caracteres),
                                       "exigences_datasheet", ia_rfq.SCHEMA_EXIGENCES)
        trouvees = ia_rfq.valider_exigences(brut, cibles, textes)
    except (PdfIllisible, ia_extraction.ErreurIA) as e:
        log.warning("IA, exigences : révision %s, %s", revision_id, e)  # jamais le contenu (R-DEV-04)
        return True, f"datasheet PDF non lue par l'IA ({e}) : exigences à saisir à la main"[:500]
    ecrites = 0
    with conn.transaction():
        for t in trouvees:
            composant_id, projet_id, *_, code, _lib, _num, unite = cibles[t["cible"]]["ligne"]
            # ON CONFLICT : une exigence active déjà saisie par l'ING ou le PM est gardée telle quelle
            res = conn.execute(
                """INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte, valeur_min, valeur_max,
                                         unite, source_revision_id, methode, ia_hebergement, ia_page, ia_citation)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'IMPORT_IA', %s, %s, %s)
                   ON CONFLICT (composant_id, caracteristique) WHERE actif DO NOTHING""",
                (composant_id, projet_id, code, t["operateur"], t["valeur_texte"], t["valeur_min"], t["valeur_max"], unite,
                 revision_id, IA.hebergement, t["page"], t["citation"]),
            )
            ecrites += res.rowcount
    return True, (f"IA ({modele}) : {ecrites} exigence(s) proposée(s), à vérifier une à une avant la publication ; "
                  f"{len(trouvees) - ecrites} déjà saisie(s), gardée(s) ; {len(cibles) - len(trouvees)} non trouvée(s) "
                  f"ou sans phrase vérifiable sur {len(cibles)} cherchées")[:500]


def traiter_import_liste(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    """v1.25 · US-03 : aperçu d'une liste de composants en Excel. Rien n'est créé ici : l'ING ou le PM relit l'aperçu
    puis crée les composants sous son identité (appliquer_import_liste)."""
    from datasheet import ClasseurIllisible, est_xlsx, lire_liste, norm

    i = conn.execute(
        """SELECT i.import_id, i.statut, i.projet_id, f.chemin_stockage, f.statut_antivirus, pk.type_package
             FROM import_liste i JOIN fichier f USING (fichier_id) JOIN package pk USING (package_id)
            WHERE i.fichier_id = %s""",
        (travail["fichier_id"],),
    ).fetchone()
    if i is None:
        return False, "import de liste introuvable pour ce fichier"
    import_id, statut_import, projet_id, chemin, statut, type_package = i
    if statut_import != "EN_ATTENTE":
        return True, f"import déjà traité ({statut_import})"
    if statut != "SAIN":
        return False, "fichier non sain"
    contenu = stockage_actif().lire("sain", chemin)
    if contenu is None:
        return False, "fichier absent de la zone saine"
    if not est_xlsx(contenu):
        with conn.transaction():
            conn.execute("UPDATE import_liste SET statut = 'ERREUR', message = %s WHERE import_id = %s",
                         ("fichier non Excel (.xlsx)", import_id))
        return True, "fichier non Excel (.xlsx)"
    types: dict[str, str] = {}
    for code, libelle in conn.execute(
        """SELECT tc.code, tc.libelle FROM type_composant tc
            WHERE tc.actif AND (%s::text IS NULL
                   OR tc.code IN (SELECT x.type_composant FROM type_package_composant x WHERE x.type_package = %s))""",
        (type_package, type_package),  # même règle que la base (E-111) : types admis par le type du package
    ).fetchall():
        types[norm(code)] = code
        types[norm(libelle)] = code
    tags = {norm(t) for (t,) in conn.execute("SELECT tag FROM composant WHERE projet_id = %s AND tag IS NOT NULL", (projet_id,)).fetchall()}
    try:
        lignes, message = lire_liste(contenu, types, tags)
    except ClasseurIllisible as e:
        lignes, message = [], f"classeur Excel illisible ({e})"
    with conn.transaction():
        for l in lignes:
            conn.execute(
                """INSERT INTO import_liste_ligne (import_id, numero, source, tag, designation, type_composant, erreur)
                   VALUES (%s, %s, %s, %s, %s, %s, %s)""",
                (import_id, l.numero, l.source, l.tag, l.designation, l.type_composant, l.erreur),
            )
        conn.execute("UPDATE import_liste SET statut = %s, message = %s WHERE import_id = %s",
                     ("LU" if lignes else "ERREUR", message[:500], import_id))
    return True, message


# ----------------------------------------------------------------------------- Demandes à l'IA sur une RFQ (v1.36, E-172)
OFFRES_EN_LICE = """
SELECT DISTINCT ON (o.offre_id) v.version_id, org.nom, f.chemin_stockage, f.statut_antivirus
  FROM offre o JOIN version_offre v ON v.offre_id = o.offre_id JOIN fichier f ON f.fichier_id = v.fichier_id
  JOIN organisation org ON org.organisation_id = o.fournisseur_id
 WHERE o.rfq_id = %s AND o.statut <> 'NON_RETENUE'
 ORDER BY o.offre_id, v.numero DESC"""


# 01/12 (issue #139) : les pièces jointes PDF de la version (datasheet, annexes) sont lues avec l'offre ; sans elles,
# l'IA disait trop souvent « l'offre ne fournit aucune information ». Seulement les fichiers SAINS, 5 au plus.
PIECES_PDF_DE_VERSION = """
SELECT tp.libelle, f.nom_origine, f.chemin_stockage
  FROM piece_offre p JOIN fichier f ON f.fichier_id = p.fichier_id JOIN type_piece tp ON tp.type_piece = p.type_piece
 WHERE p.version_id = %s AND f.statut_antivirus = 'SAIN' AND f.type_mime = 'application/pdf'
 ORDER BY p.deposee_le, f.fichier_id LIMIT 5"""


def pieces_jointes_pdf(conn: psycopg.Connection, version_id: int, lire_textes_pdf, PdfIllisible) -> list[tuple[str, list[str]]]:
    """[(« type : nom du fichier », textes des pages)] ; une pièce illisible est ignorée, jamais bloquante."""
    pieces = []
    for libelle, nom, chemin in conn.execute(PIECES_PDF_DE_VERSION, (version_id,)).fetchall():
        contenu = stockage_actif().lire("sain", chemin)
        if contenu is None:
            continue
        try:
            pieces.append((f"{libelle} : {nom}"[:120], lire_textes_pdf(contenu)))
        except PdfIllisible:
            log.warning("IA, notes proposées : pièce jointe illisible (version %s)", version_id)
    return pieces


def ia_refusee_pour_rfq(conn: psycopg.Connection, rfq_id: int) -> str:
    return ia_refusee_pour_projet(conn, conn.execute("SELECT projet_de_rfq(%s)", (rfq_id,)).fetchone()[0])


def ia_refusee_pour_projet(conn: psycopg.Connection, projet_id: int) -> str:
    """Raison de ne rien envoyer, ou "" : IA désactivée, SECRET (toujours). CONFIDENTIAL permis vers Azure UE (E-184)."""
    if IA is None or IA.mode == "off":
        return "IA désactivée (IA_MODE=off) : rien de proposé"
    classe = conn.execute("SELECT classification FROM projet WHERE projet_id = %s", (projet_id,)).fetchone()[0]
    if classe == "SECRET":
        return "IA non utilisée (projet SECRET)"
    return ""


def traiter_suggestions_notes(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    """Usage 3 : une note proposée par critère noté à la main et par offre en lice ; jamais dans la table note."""
    from lecture_pdf import PdfIllisible, lire_textes_pdf

    rfq_id = travail["rfq_id"]
    refus = ia_refusee_pour_rfq(conn, rfq_id)
    if refus:
        return True, refus
    criteres = {r[0]: r[1] for r in conn.execute(
        "SELECT critere_id, libelle FROM critere WHERE rfq_id = %s AND mode_notation = 'MANUELLE' ORDER BY ordre", (rfq_id,))}
    if not criteres:
        return True, "aucun critère noté à la main"
    offres = conn.execute(OFFRES_EN_LICE, (rfq_id,)).fetchall()
    faites, proposees, echecs = 0, 0, []
    for version_id, fournisseur, chemin, statut in offres:
        deja = {r[0] for r in conn.execute("SELECT critere_id FROM suggestion_note_ia WHERE version_id = %s", (version_id,))}
        if set(criteres) <= deja:
            continue  # déjà proposées pour cette version : jamais refaites
        contenu = stockage_actif().lire("sain", chemin) if statut == "SAIN" else None
        if contenu is None:
            echecs.append("fichier non disponible")
            continue
        try:
            textes, documents = ia_rfq.assembler_documents(
                lire_textes_pdf(contenu), pieces_jointes_pdf(conn, version_id, lire_textes_pdf, PdfIllisible))
            exigences = "\n".join(r[0] for r in conn.execute(EXIGENCES_RFQ, (version_id,)).fetchall() if r[0])
            a_noter = {k: v for k, v in criteres.items() if k not in deja}
            modele, brut = ia_rfq.demander(IA, ia_rfq.CONSIGNE_NOTES,
                                           ia_rfq.contenu_notes(a_noter, exigences, textes, IA.max_caracteres, documents),
                                           "notes_proposees", ia_rfq.SCHEMA_NOTES)
            notes = ia_rfq.valider_notes(brut, a_noter, textes)
            for n in notes:  # page d'une pièce jointe : page_offre reste la page de l'offre, la source va dans le texte
                source, page = ia_rfq.source_de_page(n["page"], documents)
                if source != "offre":
                    n["page"] = None
                    n["justification"] = f"{n['justification']} (source : {source}, p. {page})"[:1000]
        except (PdfIllisible, ia_extraction.ErreurIA) as e:
            log.warning("IA, notes proposées : version %s, %s", version_id, e)  # jamais le contenu (R-DEV-04)
            echecs.append(str(e)[:120])
            continue
        with conn.transaction():
            for n in notes:
                conn.execute(
                    """INSERT INTO suggestion_note_ia (version_id, critere_id, note_suggeree, justification, citation, page_offre,
                                                      modele, hebergement) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                       ON CONFLICT DO NOTHING""",
                    (version_id, n["critere_id"], n["note"], n["justification"], n["citation"], n["page"], modele[:100], IA.hebergement))
        faites += 1
        proposees += len(notes)
    message = (f"{faites} offre(s) lue(s), {proposees} note(s) proposée(s) avec leur appui dans l'offre, à valider par "
               f"l'ingénieur ; un critère sans proposition : information absente de l'offre")
    if echecs:
        message += f" ; {len(echecs)} offre(s) sans proposition ({echecs[0]})"
    return True, message[:500]


def traiter_explication_classement(conn: psycopg.Connection, travail: dict) -> tuple[bool, str]:
    """Usage 4 : explication du classement calculé par la base ; le rang ne vient jamais de l'IA."""
    rfq_id = travail["rfq_id"]
    refus = ia_refusee_pour_rfq(conn, rfq_id)
    if refus:
        return True, refus
    empreinte = conn.execute("SELECT empreinte_classement(%s)", (rfq_id,)).fetchone()[0]
    classes = conn.execute(
        """SELECT version_id, fournisseur, score_sur_5, rang FROM v_classement
            WHERE rfq_id = %s AND rang IS NOT NULL ORDER BY rang, fournisseur LIMIT 10""", (rfq_id,)).fetchall()
    if not classes:
        return True, "aucune offre entièrement notée : rien à expliquer"
    offres = []
    for version_id, fournisseur, score, rang in classes:
        notes = [{"critere": r[0], "poids": float(r[1]), "note": float(r[2]), "justification": r[3]} for r in conn.execute(
            """SELECT c.libelle, c.poids, n.note, n.justification FROM note n JOIN critere c ON c.critere_id = n.critere_id
                WHERE n.version_id = %s ORDER BY c.ordre""", (version_id,))]
        prix = conn.execute("SELECT montant_eur FROM prix_normalise WHERE version_id = %s", (version_id,)).fetchone()
        ecarts = [f"{r[0]} : {r[1]}" for r in conn.execute(
            "SELECT gravite, description FROM ecart_ia WHERE version_id = %s ORDER BY numero LIMIT 10", (version_id,))]
        offres.append({"fournisseur": fournisseur, "rang": rang, "score_sur_5": float(score),
                       "prix_normalise_eur": float(prix[0]) if prix else None, "notes": notes, "ecarts_releves": ecarts})
    debut = time.monotonic()
    try:
        # le tableau avantages et inconvénients est calculé par Python sur les notes, avant l'IA (issue #139)
        contenu = ia_rfq.contenu_explication(offres, ia_rfq.tableau_depuis_notes(offres))
        modele, brut = ia_rfq.demander(IA, ia_rfq.CONSIGNE_EXPLICATION, contenu,
                                       "explication_classement", ia_rfq.SCHEMA_EXPLICATION)
        texte, tableau = ia_rfq.valider_explication(brut, offres)
    except ia_extraction.ErreurIA as e:
        log.warning("IA, explication : RFQ %s, %s", rfq_id, e)
        return True, f"IA indisponible ou réponse refusée ({e}) : pas d'explication"[:500]
    duree = int((time.monotonic() - debut) * 1000)
    with conn.transaction():
        conn.execute(
            """INSERT INTO explication_ia (rfq_id, empreinte_classement, texte, tableau, modele, hebergement, duree_ms)
               VALUES (%s, %s, %s, %s::jsonb, %s, %s, %s)""",
            (rfq_id, empreinte, texte, json.dumps(tableau, ensure_ascii=False), modele[:100], IA.hebergement, duree))
    return True, f"explication rédigée pour {len(tableau)} offre(s) en {duree / 1000:.0f} s, à relire"


TRAITEMENTS = {
    "ANTIVIRUS": traiter_antivirus,
    "EXTRACTION_OFFRE": traiter_extraction,
    "IMPORT_DATASHEET": traiter_import_datasheet,
    "IMPORT_LISTE_COMPOSANTS": traiter_import_liste,
    "SUGGESTION_NOTES_IA": traiter_suggestions_notes,
    "EXPLICATION_CLASSEMENT_IA": traiter_explication_classement,
}


def limites_par_tour() -> dict[str, int]:
    """Avec l'IA, une extraction peut durer jusqu'à IA_DELAI_S (300 s au plus) : une seule par tour, puis retour à
    l'antivirus, pour qu'un lot d'offres ne retarde pas l'analyse des autres dépôts (ER12, analyse de risques v1.5)."""
    if IA is None or IA.mode == "off":
        return {}
    # v1.41 : une datasheet PDF d’Orvaine est lue par l'IA (usage 2) : un import par tour aussi
    return {"EXTRACTION_OFFRE": 1, "IMPORT_DATASHEET": 1, "SUGGESTION_NOTES_IA": 1, "EXPLICATION_CLASSEMENT_IA": 1}


def un_tour(conn: psycopg.Connection, limiter: bool = True) -> int:
    """Un passage sur la file. limiter=False (--une-fois : tests, jeu de démonstration) : tout ce qui attend."""
    n = 0
    limites = limites_par_tour() if limiter else {}
    for type_travail, fonction in TRAITEMENTS.items():
        faits = 0
        while faits < limites.get(type_travail, 10**9):
            faits += 1
            with conn.transaction():
                ligne = conn.execute("SELECT travail_id, fichier_id, projet_id, rfq_id FROM prendre_travail(%s, %s)", (type_travail, EXECUTANT)).fetchone()
            if ligne is None:
                break
            travail = {"travail_id": ligne[0], "fichier_id": ligne[1], "projet_id": ligne[2], "rfq_id": ligne[3]}
            try:
                reussi, message = fonction(conn, travail)
            except psycopg.Error as e:  # refus de la base : message lisible, sans la pile PL/pgSQL
                primaire = e.diag.message_primary if e.diag and e.diag.message_primary else str(e).splitlines()[0]
                reussi, message = False, primaire.replace("PHOENIX : ", "refus de la base : ")[:500]
            except Exception as e:  # le travail repart en attente (3 essais au plus), puis « en erreur »
                reussi, message = False, f"{type(e).__name__} : {e}"[:500]
            with conn.transaction():
                nouveau = conn.execute("SELECT terminer_travail(%s, %s, %s)", (travail["travail_id"], reussi, message)).fetchone()[0]
            log.info("%s #%s fichier %s → %s (%s)", type_travail, travail["travail_id"], travail["fichier_id"], nouveau, message)
            n += 1
            if not reussi:
                break  # échec : on ne boucle pas sur le même travail, il sera repris au tour suivant
    return n


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if not DSN:
        sys.exit("TRAITEMENT_DATABASE_URL manquant (compte membre de phoenix_traitement)")
    if IA_REFUS:
        sys.exit(f"Réglages de l'IA refusés : {IA_REFUS}")
    log.info("Extraction des offres : %s", "Python seul (IA_MODE=off)" if IA.mode == "off" else f"IA {IA.mode} ({IA.modele}) contrôlée par Python")
    if PRODUCTION and STORAGE_MODE != "azure" and not CLAMAV_HOST:
        sys.exit("Production : Defender for Storage (STORAGE_MODE=azure) ou CLAMAV_HOST obligatoire (aucune simulation d'antivirus hors développement)")
    if STORAGE_MODE == "azure":
        if not AZURE_COMPTE:
            sys.exit("STORAGE_MODE=azure : AZURE_STORAGE_ACCOUNT obligatoire")
        moteur_actif()
        if clamav_azure_demo_autorise():
            log.info("Antivirus DEMO : ClamAV local, signatures de moins de 48 heures obligatoires")
        else:
            log.info("Antivirus : %s (étiquette « %s », attente %.0f s)", MOTEUR_DEFENDER, DEFENDER_ETIQUETTE, DEFENDER_ATTENTE_S)
    elif not CLAMAV_HOST:
        if MODE_AV == "dev-controles-locaux" and ENV == "DEV":
            log.warning("MODE DÉVELOPPEMENT : aucun antivirus réel. Contrôles locaux seulement (moteur « %s »).", MOTEUR_DEV)
        else:
            log.warning("Aucun antivirus configuré : les fichiers restent en quarantaine (statut « en analyse »).")
    une_fois = "--une-fois" in sys.argv
    dernier_relance = 0.0
    dernier_archivage: date | None = None
    # Délai maximum par requête (05/11) : 60 s, plus large que l'API (archivage planifié)
    with psycopg.connect(DSN, autocommit=True, connect_timeout=15, application_name="phoenix-traitement",
                         options="-c statement_timeout=60000") as conn:
        role = conn.execute("SELECT current_user, pg_has_role(current_user, 'phoenix_traitement', 'MEMBER')").fetchone()
        log.info("Connecté en tant que %s (membre de phoenix_traitement : %s) · stockage %s", role[0], role[1], STOCKAGE)
        while True:
            if time.time() - dernier_relance > 300:
                with conn.transaction():
                    n = conn.execute("SELECT relancer_travaux_bloques(15)").fetchone()[0]
                if n:
                    log.warning("%s travail(aux) bloqué(s) relancé(s)", n)
                dernier_relance = time.time()
            if dernier_archivage != date.today():
                with conn.transaction():
                    n = conn.execute("SELECT archiver_projets()").fetchone()[0]
                if n:
                    log.info("%s projet(s) archivé(s)", n)
                dernier_archivage = date.today()
            n = un_tour(conn, limiter=not une_fois)
            if une_fois:
                break
            time.sleep(2 if n else 5)


if __name__ == "__main__":
    main()
