"""Prototype d'extraction des offres par IA (Gemini, Google), en attendant le service Azure en Europe (E-76).

Décisions d'Axel du 24/11 : prototype avec Gemini, offre gratuite ; donc SEULEMENT les jeux fictifs
(presentation/demo/jeux-ia), jamais un document réel d’Orvaine. Ce module refuse tout fichier hors de ces jeux.

- Clé : lue dans le fichier indiqué par GEMINI_CLE_FICHIER (par défaut hors du dépôt, sur le poste d'Axel), envoyée
  dans l'en-tête x-goog-api-key, jamais affichée ni écrite dans un journal.
- Journal des envois : une ligne par appel (date, fichier, modèle, durée), hors du dépôt (IA_JOURNAL).
- Bibliothèque standard seulement (urllib) : aucune dépendance de plus pour le service.
- Sortie : les 7 informations d'en-tête (mêmes champs que l'extracteur Python), avec la page et la phrase lue, et les
  écarts de l'offre par rapport à la RFQ (gravité, description, page). L'IA ne note pas et ne classe pas (TR-26).
"""
from __future__ import annotations

import base64
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

JEUX = (Path(__file__).resolve().parents[2] / "presentation" / "demo" / "jeux-ia").resolve()
CLE_FICHIER = Path(os.environ.get("GEMINI_CLE_FICHIER", r"C:\Users\SHS Sandbox\Desktop\axel\documents\phoenix-secrets\GEMINI_API_KEY.txt"))
JOURNAL = Path(os.environ.get("IA_JOURNAL", r"C:\Users\SHS Sandbox\Desktop\axel\documents\phoenix-ia\journal-envois.csv"))
MODELE = os.environ.get("GEMINI_MODELE", "gemini-3.8-flash")  # le 24/11, Google refuse gemini-2.5-flash aux nouveaux comptes et recommande celui-ci
URL = "https://generativelanguage.googleapis.com/v1beta/models/{modele}:generateContent"

CHAMPS = ["FOURNISSEUR", "REFERENCE", "DATE_OFFRE", "PRIX_TOTAL", "DEVISE", "INCOTERM", "DELAI"]

SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "champs": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "champ": {"type": "STRING", "enum": CHAMPS},
                    "valeur": {"type": "STRING", "nullable": True},
                    "page": {"type": "INTEGER", "nullable": True},
                    "citation": {"type": "STRING", "nullable": True},
                },
                "required": ["champ", "valeur"],
            },
        },
        "ecarts": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "gravite": {"type": "STRING", "enum": ["BLOQUANT", "MAJEUR", "MINEUR"]},
                    "description": {"type": "STRING"},
                    "exigence_rfq": {"type": "STRING", "nullable": True},
                    "page_offre": {"type": "INTEGER", "nullable": True},
                },
                "required": ["gravite", "description"],
            },
        },
        "resume": {"type": "STRING"},
    },
    "required": ["champs", "ecarts", "resume"],
}

CONSIGNE = """Tu es l'assistant d'un ingénieur achats. Tu reçois une RFQ (premier document) et l'offre d'un fournisseur (second document).
1. Extrais de l'OFFRE ces 7 informations, telles qu'écrites dans le document (n'invente rien ; valeur null si absente) :
   FOURNISSEUR (raison sociale complète), REFERENCE (référence de l'offre), DATE_OFFRE, PRIX_TOTAL (montant total final, chiffres
   seulement, point décimal, sans séparateur de milliers ni devise), DEVISE (code ISO à 3 lettres), INCOTERM (avec le lieu), DELAI.
   Pour chacune, donne la page de l'offre et la courte phrase où tu l'as lue.
2. Compare l'offre aux exigences de la RFQ et liste chaque écart (exigence non respectée, absente ou non garantie), avec une gravité :
   BLOQUANT (rend l'offre non conforme), MAJEUR (à négocier), MINEUR (à préciser). Une offre conforme n'a aucun écart.
3. Résume l'offre en 2 ou 3 phrases factuelles, en français, sans recommander de fournisseur et sans donner de note.
Réponds en français, en JSON selon le schéma."""


class ErreurIA(Exception):
    pass


def _cle() -> str:
    try:
        cle = CLE_FICHIER.read_text(encoding="utf-8").strip()
    except OSError as e:
        raise ErreurIA(f"clé introuvable ({CLE_FICHIER.name})") from e
    if len(cle) < 20:
        raise ErreurIA("fichier de clé vide ou incomplet")
    return cle


def _verifier_fictif(chemin: Path) -> None:
    """Garde-fou : seuls les jeux fictifs partent vers ce service gratuit (décision d'Axel du 24/11)."""
    if JEUX not in chemin.resolve().parents:
        raise ErreurIA(f"refusé : {chemin.name} n'est pas un jeu fictif de presentation/demo/jeux-ia")


def _journaliser(fichier: str, duree: float, statut: str) -> None:
    JOURNAL.parent.mkdir(parents=True, exist_ok=True)
    nouveau = not JOURNAL.exists()
    with JOURNAL.open("a", encoding="utf-8") as j:
        if nouveau:
            j.write("date_utc;fichier;modele;duree_s;statut\n")
        j.write(f"{datetime.now(timezone.utc).isoformat(timespec='seconds')};{fichier};{MODELE};{duree:.1f};{statut}\n")


def analyser_offre(rfq: Path, offre: Path, essais: int = 2) -> dict:
    """Envoie la RFQ et l'offre (PDF) à Gemini ; rend {champs, ecarts, resume} ou lève ErreurIA."""
    for f in (rfq, offre):
        _verifier_fictif(f)
    corps = {
        "contents": [{"parts": [
            {"inline_data": {"mime_type": "application/pdf", "data": base64.b64encode(rfq.read_bytes()).decode()}},
            {"inline_data": {"mime_type": "application/pdf", "data": base64.b64encode(offre.read_bytes()).decode()}},
            {"text": CONSIGNE},
        ]}],
        "generationConfig": {"response_mime_type": "application/json", "response_schema": SCHEMA, "temperature": 0},
    }
    requete = urllib.request.Request(
        URL.format(modele=MODELE), data=json.dumps(corps).encode(), method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": _cle()},
    )
    attente = 60.0  # offre gratuite (24/11) : une seule nouvelle tentative, après une minute, pour ne pas épuiser le quota
    for essai in range(1, essais + 1):
        debut = time.monotonic()
        try:
            with urllib.request.urlopen(requete, timeout=180) as r:
                reponse = json.loads(r.read())
            _journaliser(offre.name, time.monotonic() - debut, "ok")
            texte = reponse["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(texte)
        except urllib.error.HTTPError as e:
            _journaliser(offre.name, time.monotonic() - debut, f"http {e.code}")
            if e.code in (429, 500, 503) and essai < essais:  # quota de l'offre gratuite ou service chargé : on patiente
                time.sleep(attente)
                pass
                continue
            detail = e.read().decode("utf-8", "ignore")[:300]
            raise ErreurIA(f"Gemini a répondu {e.code} : {detail}") from e
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as e:
            _journaliser(offre.name, time.monotonic() - debut, f"erreur {type(e).__name__}")
            if essai < essais:
                time.sleep(attente)
                continue
            raise ErreurIA(f"réponse inexploitable : {type(e).__name__}") from e
    raise ErreurIA("échec après plusieurs essais")
