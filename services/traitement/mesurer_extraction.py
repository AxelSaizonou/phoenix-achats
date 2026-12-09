"""Mesure de l'extraction des offres sur le lot fictif (TACHES C28, décision E-126).

Lit chaque PDF de tests/lot_fictif comme le fait le service (pypdf dans un processus plafonné, lecture_pdf.py), applique extraire()
et compare chaque champ à la valeur attendue (attendu.json). Un champ est juste si la valeur extraite est
exactement celle attendue, ou si rien n'est extrait là où rien n'est attendu.
Usage : python mesurer_extraction.py   (depuis services/traitement ; dans le conteneur « traitement » sur ce poste)
"""
from __future__ import annotations

import json
from pathlib import Path

from lecture_pdf import lire_textes_pdf
from phoenix_traitement import MOTIFS, extraire

LOT = Path(__file__).resolve().parent / "tests" / "lot_fictif"


def mesurer() -> dict:
    attendus = json.loads((LOT / "attendu.json").read_text(encoding="utf-8"))
    par_champ = {c: 0 for c in MOTIFS}
    detail = []
    for offre in attendus:
        trouve = extraire(lire_textes_pdf((LOT / offre["fichier"]).read_bytes()))
        for champ in MOTIFS:
            obtenu = trouve[champ][0] if trouve[champ] else None
            juste = obtenu == offre["attendu"][champ]
            par_champ[champ] += juste
            if not juste:
                detail.append((offre["fichier"], champ, offre["attendu"][champ], obtenu))
    return {"nb_offres": len(attendus), "par_champ": par_champ, "erreurs": detail}


if __name__ == "__main__":
    r = mesurer()
    n = r["nb_offres"]
    total = sum(r["par_champ"].values())
    print(f"Lot fictif : {n} offres, {len(MOTIFS)} champs\n")
    print(f"{'Champ':<12} {'Justes':>7} {'Taux':>6}")
    for champ, ok in r["par_champ"].items():
        print(f"{champ:<12} {ok:>4}/{n} {100 * ok / n:>5.0f} %")
    print(f"{'Total':<12} {total:>4}/{n * len(MOTIFS)} {100 * total / (n * len(MOTIFS)):>5.0f} %\n")
    for fichier, champ, attendu, obtenu in r["erreurs"]:
        print(f"Écart · {fichier} · {champ} : attendu {attendu!r}, obtenu {obtenu!r}")
