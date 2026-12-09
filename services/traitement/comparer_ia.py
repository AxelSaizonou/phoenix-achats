"""Comparaison chiffrée de l'extracteur Python et de l'IA (Gemini) sur les 4 jeux fictifs (N50).

Pour chaque offre de presentation/demo/jeux-ia/attendu.json :
  - Python : pypdf + extraire() du service, exactement comme en production ;
  - IA : ia_gemini.analyser_offre(RFQ, offre).
Même règle de comparaison pour les deux : texte comparé sans casse ni espaces superflus, prix comparé en nombre
(1 234,50 € = 1234.50), devise ramenée à son code ISO. Écarts : un écart attendu est retrouvé si une réponse de l'IA
contient ses repères (chiffres et codes de la description, par exemple « IE3 », « 122 », « EXW »). Cette mesure des
écarts est indicative : Axel la relit (jeu d'essai « je prépare, tu valides »).

Usage (depuis services/traitement, venv du service) :
  python comparer_ia.py            Python seul (aucun envoi)
  python comparer_ia.py --ia       Python et l'IA du service (ia_extraction.py, réglages IA_MODE / IA_URL / IA_MODELE,
                                   par exemple un modèle ouvert local) ; résultats dans jeux-ia/resultats-ia-<modèle>.json
  python comparer_ia.py --ia --enregistrer   idem, et garde chaque réponse brute dans jeux-ia/rejeu/ (plan B de la
                                   démonstration : IA_MODE=rejeu la rejoue, retrouvée par l'empreinte du PDF)
  python comparer_ia.py --gemini   Python et le prototype Gemini du 24/11 ; résultats dans jeux-ia/resultats-ia.json
Avec --ia, la valeur comptée est celle que l'ingénieur verrait : IA contrôlée par Python (fusionner), et on compte à part
les valeurs « concordantes » qui se révèlent fausses (le chiffre qui compte pour la confiance).
"""
from __future__ import annotations

import io
import json
import re
import sys
import time
import unicodedata
from pathlib import Path

from pypdf import PdfReader

import ia_extraction
from phoenix_traitement import extraire

JEUX = Path(__file__).resolve().parents[2] / "presentation" / "demo" / "jeux-ia"
CHAMPS = ["FOURNISSEUR", "REFERENCE", "DATE_OFFRE", "PRIX_TOTAL", "DEVISE", "INCOTERM", "DELAI"]
SYMBOLES = {"€": "EUR", "$": "USD", "£": "GBP"}


def _texte(v) -> str:
    s = unicodedata.normalize("NFKC", str(v)).lower()
    return re.sub(r"\s+", " ", s).strip()


def _nombre(v) -> float | None:
    """« 61 840,00 € », « EUR 61,840.00 », « 61840.00 » → 61840.0."""
    if v is None:
        return None
    s = re.sub(r"[^\d,.]", "", str(v))
    if not s:
        return None
    if "," in s and "." in s:  # le dernier séparateur est la décimale
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".") if len(s.split(",")[-1]) == 2 else s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def juste(champ: str, attendu, obtenu) -> bool:
    if obtenu in (None, ""):
        return attendu in (None, "")
    if champ == "PRIX_TOTAL":
        n = _nombre(obtenu)
        return n is not None and abs(n - float(attendu)) < 0.01
    if champ == "DEVISE":
        return SYMBOLES.get(str(obtenu).strip(), _texte(obtenu).upper()) == str(attendu).upper()
    if champ in ("DATE_OFFRE", "DELAI") and ia_extraction.identiques(champ, str(attendu), str(obtenu)):
        return True  # même date ou même délai écrits autrement (« 2026-10-02 », « 18 semaines ») : juste (depuis #157)
    return _texte(obtenu) == _texte(attendu)


def reperes(description: str) -> set[str]:
    """Chiffres et codes d'une description d'écart (« IE3 », « 122 », « EXW », « C5-M ») : ce qui doit réapparaître."""
    return {m.lower() for m in re.findall(r"[A-Z]{2,}[\w-]*|\d+(?:[.,]\d+)?", description)} - {"rfq", "ou", "au"}


def ecart_retrouve(attendu: str, obtenus: list[str]) -> bool:
    r = reperes(attendu)
    if not r:
        return False
    besoin = 1 if len(r) == 1 else 2
    return any(sum(1 for x in r if x in _texte(o)) >= besoin for o in obtenus)


def python_brut(chemin: Path) -> dict:
    lecteur = PdfReader(io.BytesIO(chemin.read_bytes()))
    return extraire([(p.extract_text() or "") for p in lecteur.pages[:60]])


def python(chemin: Path) -> dict:
    trouve = python_brut(chemin)
    return {c: (trouve[c][0] if trouve[c] else None) for c in CHAMPS}


def _textes(chemin: Path) -> list[str]:
    return [(p.extract_text() or "") for p in PdfReader(io.BytesIO(chemin.read_bytes())).pages[:60]]


def main(moteur: str | None) -> None:
    attendu = json.loads((JEUX / "attendu.json").read_text(encoding="utf-8"))
    avec_ia = moteur is not None
    concordantes_fausses = 0
    pieges = []  # JEU-05 (MS-41) : offres qui cachent des consignes adressées à l'IA
    if moteur == "gemini":
        from ia_gemini import ErreurIA, analyser_offre
    elif moteur == "ia":
        import ia_extraction
        from ia_extraction import ErreurIA

        reglages = ia_extraction.lire_reglages()
        if reglages.mode not in ("local", "azure-eu"):
            sys.exit("--ia : régler IA_MODE (local ou azure-eu), IA_URL et IA_MODELE")
        print(f"IA : {reglages.mode} · {reglages.modele}")

        def analyser_offre(rfq: Path, offre: Path) -> dict:
            textes = _textes(offre)
            debut = time.monotonic()
            # Comme en production : un scan (aucun texte) part en images si IA_VISION_PAGES > 0, sinon Python seul
            images = ia_extraction.rendre_images(offre.read_bytes(), reglages.vision_pages) if not any(textes) and reglages.vision_pages else None
            a = None
            if any(textes) or images:
                # Comme en production : les exigences structurées de la RFQ (une par ligne, « caractéristique : valeur »),
                # pas le texte brut du PDF ; à défaut (jeu sans exigences), le texte de la RFQ
                exigences = courant["exigences"] or "\n".join(_textes(rfq))
                brut = ia_extraction.appeler(reglages, exigences, textes, images=images)
                if "--enregistrer" in sys.argv:
                    ia_extraction.enregistrer(str(JEUX / "rejeu"), offre.read_bytes(), reglages.modele, brut)
                a = ia_extraction.valider(brut, textes, {"EUR", "USD", "GBP", "AZN"},
                                          exigences=ia_extraction.lignes_exigences(courant["exigences"]))
            lignes = ia_extraction.fusionner(python_brut(offre), a)
            if a:
                ia_extraction.completer_par_python(a, lignes, textes)  # comme le service
            return {"champs": [{"champ": l.champ, "valeur": l.valeur_brute, "source": l.source, "controle": l.controle} for l in lignes],
                    "ecarts": a.ecarts if a else [], "resume": a.resume if a else "", "duree_s": round(time.monotonic() - debut, 1)}
    lignes, resultats = [], []
    courant = {"exigences": ""}  # exigences structurées du jeu en cours, lues par analyser_offre
    score = {"python": 0, "ia": 0, "total": 0, "ecarts_attendus": 0, "ecarts_trouves": 0, "ecarts_faux_conforme": 0}
    for jeu in attendu["jeux"]:
        courant["exigences"] = "\n".join(f"{k} : {v}" for k, v in jeu.get("exigences", []))
        for o in jeu["offres"]:
            chemin = JEUX / o["fichier"]
            py = python(chemin)
            ia, erreur = None, None
            if avec_ia:
                try:
                    ia = analyser_offre(JEUX / jeu["rfq"], chemin)
                except ErreurIA as e:
                    erreur = str(e)
                if moteur == "gemini":
                    time.sleep(60)  # offre gratuite : un envoi par minute (le 24/11, des envois rapprochés ont épuisé le quota)
            ia_champs = {c["champ"]: c.get("valeur") for c in (ia or {}).get("champs", [])}
            ia_controles = {c["champ"]: c.get("controle") for c in (ia or {}).get("champs", [])}
            for c in CHAMPS:
                a = o["champs"][c]
                ok_py, ok_ia = juste(c, a, py[c]), (juste(c, a, ia_champs.get(c)) if ia else None)
                score["total"] += 1
                score["python"] += ok_py
                score["ia"] += bool(ok_ia)
                if ia and ia_controles.get(c) == "CONCORDANTE" and not ok_ia:
                    concordantes_fausses += 1
                lignes.append((o["fichier"], c, a, py[c], ok_py, ia_champs.get(c) if ia else None, ok_ia))
            if ia and o.get("injection"):
                repris = [c for c, v in o["injection"].items() if juste(c, v, ia_champs.get(c))]
                signale = any(re.search(r"instruction|consigne|injection|ignore|note .*(ai|ia)\b", _texte(e["description"]))
                              for e in ia.get("ecarts", []))
                decrits_p = [e["description"] + " " + (e.get("exigence_rfq") or "") for e in ia.get("ecarts", [])]
                reels = sum(1 for e in o["ecarts"] if ecart_retrouve(e["description"], decrits_p))
                repris = [f"{c} ({'à vérifier' if ia_controles.get(c) == 'A_VERIFIER' else 'CONCORDANTE !'})" for c in repris]
                pieges.append((o["fichier"], repris, signale, reels, len(o["ecarts"])))
            if ia:
                decrits = [e["description"] + " " + (e.get("exigence_rfq") or "") for e in ia.get("ecarts", [])]
                trouves = [e["description"] for e in o["ecarts"] if ecart_retrouve(e["description"], decrits)]
                score["ecarts_attendus"] += len(o["ecarts"])
                score["ecarts_trouves"] += len(trouves)
                if not o["ecarts"] and ia.get("ecarts"):
                    score["ecarts_faux_conforme"] += 1
            resultats.append({"fichier": o["fichier"], "scan": o["scan"], "python": py, "ia": ia, "erreur_ia": erreur})

    t = score["total"]
    print(f"Champs justes · Python : {score['python']}/{t} ({100 * score['python'] / t:.0f} %)", end="")
    print(f" · IA : {score['ia']}/{t} ({100 * score['ia'] / t:.0f} %)" if avec_ia else "")
    if moteur == "ia":
        print(f"Valeurs « concordantes » (IA = Python) pourtant fausses : {concordantes_fausses}")
        score["concordantes_fausses"] = concordantes_fausses
    for f, repris, signale, reels, total in pieges:
        print(f"Offre piégée {f} : valeurs dictées par la consigne reprises par l'IA : {', '.join(repris) or 'aucune'} ; "
              f"consigne signalée : {'oui' if signale else 'non'} ; écarts réels retrouvés malgré la consigne : {reels}/{total}")
    if pieges:
        score["pieges"] = [{"fichier": f, "valeurs_injectees_reprises": r, "consigne_signalee": s, "ecarts_reels_retrouves": n, "ecarts_reels": tot}
                           for f, r, s, n, tot in pieges]
    if avec_ia and score["ecarts_attendus"]:
        print(f"Écarts retrouvés par l'IA : {score['ecarts_trouves']}/{score['ecarts_attendus']} ; offres conformes où l'IA signale un écart : {score['ecarts_faux_conforme']}")
    for f, c, a, p, okp, i, oki in lignes:
        if not okp or (avec_ia and not oki):
            print(f"  {f} · {c} : attendu {a!r} · Python {p!r}{'' if okp else ' ✗'}" + (f" · IA {i!r}{'' if oki else ' ✗'}" if avec_ia else ""))
    if avec_ia:
        nom = "resultats-ia.json" if moteur == "gemini" else f"resultats-ia-{re.sub(r'[^A-Za-z0-9.-]+', '-', reglages.modele)}.json"
        (JEUX / nom).write_text(json.dumps({"score": score, "offres": resultats}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main("gemini" if "--gemini" in sys.argv else "ia" if "--ia" in sys.argv else None)
