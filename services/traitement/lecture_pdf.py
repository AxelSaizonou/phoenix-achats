"""Lecture du texte d'un PDF déposé par un fournisseur, isolée et plafonnée (MS-34, risque R17).

Pourquoi (analyse de risques v1.4, R17 et ER12) : un PDF construit pour ça, ou simplement mal formé, peut faire
tourner la lecture sans fin ou remplir la mémoire. Le service traite les travaux un par un : une seule offre
de ce genre arrêtait toute la file, antivirus des autres offres compris.

Parade : la lecture se fait dans un processus enfant, avec une limite de temps (60 s) et de mémoire (512 Mo).
Au-delà, l'enfant est arrêté et la lecture échoue avec PdfIllisible ; le service enregistre alors « non trouvé »
et l'ingénieur saisit les valeurs, comme pour un scan. La file continue.

L'enfant reçoit les octets du PDF sur son entrée standard et rend le texte de chaque page en JSON sur sa sortie
standard : il ne lit ni n'écrit aucun fichier, et ne voit ni la base ni le stockage.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

DELAI_S = float(os.environ.get("PDF_DELAI_S", "60"))
MEMOIRE_MO = int(os.environ.get("PDF_MEMOIRE_MO", "512"))
PAGES_MAX = 60


class PdfIllisible(Exception):
    """Le PDF n'a pas pu être lu dans les limites : délai dépassé, mémoire dépassée ou fichier invalide."""


def _plafonner_memoire(memoire_mo: int):
    def appliquer() -> None:  # exécuté dans l'enfant, juste avant le programme (Linux, conteneur du service)
        import resource

        octets = memoire_mo * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (octets, octets))

    return appliquer


def lire_textes_pdf(contenu: bytes, delai_s: float = DELAI_S, memoire_mo: int = MEMOIRE_MO,
                    _commande: list[str] | None = None) -> list[str]:
    """Texte de chaque page (60 pages au plus), lu dans un processus enfant plafonné.

    _commande : réservé aux tests (remplace l'enfant par un programme qui boucle ou consomme de la mémoire).
    """
    commande = _commande or [sys.executable, "-I", str(Path(__file__).resolve()), "--enfant", str(PAGES_MAX)]
    return _executer(commande, contenu, delai_s, memoire_mo)


def rendre_images_pdf(contenu: bytes, nb_pages: int, dpi: int = 110, delai_s: float = DELAI_S,
                      memoire_mo: int = MEMOIRE_MO, _commande: list[str] | None = None) -> list[str]:
    """Premières pages d'un scan en PNG base64 (largeur plafonnée à 1 400 px), rendues dans le même processus
    enfant plafonné que la lecture du texte (MS-34, R17) : un scan piégé ne bloque pas plus la file qu'un PDF piégé.
    Lève PdfIllisible au-delà des limites ; l'appelant décide quoi faire (l'IA renonce, l'ingénieur saisit)."""
    commande = _commande or [sys.executable, "-I", str(Path(__file__).resolve()), "--images", str(int(nb_pages)),
                             str(int(dpi))]
    return _executer(commande, contenu, delai_s, memoire_mo)


def _executer(commande: list[str], contenu: bytes, delai_s: float, memoire_mo: int) -> list[str]:
    """Lance l'enfant, lui passe les octets du PDF, rend la liste de chaînes qu'il écrit en JSON."""
    plafond = _plafonner_memoire(memoire_mo) if os.name == "posix" else None  # Windows : délai seulement
    try:
        fini = subprocess.run(commande, input=contenu, capture_output=True, timeout=delai_s, preexec_fn=plafond,
                              check=False)
    except subprocess.TimeoutExpired:  # subprocess.run tue l'enfant avant de lever l'exception
        raise PdfIllisible(f"délai de lecture dépassé ({delai_s:.0f} s)") from None
    if fini.returncode != 0:
        derniere = (fini.stderr.decode("utf-8", "replace").strip().splitlines() or ["arrêt sans message"])[-1]
        if "MemoryError" in derniere or fini.returncode < 0:
            raise PdfIllisible(f"mémoire de lecture dépassée ({memoire_mo} Mo) ou lecture interrompue")
        raise PdfIllisible(f"PDF illisible : {derniere[:200]}")
    try:
        textes = json.loads(fini.stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise PdfIllisible("réponse de lecture invalide") from None
    if not isinstance(textes, list) or not all(isinstance(t, str) for t in textes):
        raise PdfIllisible("réponse de lecture invalide")
    return textes


def _enfant(pages_max: int) -> None:
    import io

    from pypdf import PdfReader

    lecteur = PdfReader(io.BytesIO(sys.stdin.buffer.read()))
    textes = [(page.extract_text() or "") for page in lecteur.pages[:pages_max]]
    sys.stdout.write(json.dumps(textes, ensure_ascii=False))


def _enfant_images(nb_pages: int, dpi: int) -> None:
    import base64
    import io

    import pypdfium2 as pdfium

    pdf = pdfium.PdfDocument(sys.stdin.buffer.read())
    images = []
    try:
        for i in range(min(nb_pages, len(pdf), 10)):
            page = pdf[i]
            echelle = min(dpi / 72, 1400 / max(page.get_width(), 1))
            image = page.render(scale=echelle, grayscale=True).to_pil()
            tampon = io.BytesIO()
            image.save(tampon, format="PNG", optimize=True)
            images.append(base64.b64encode(tampon.getvalue()).decode())
    finally:
        pdf.close()
    sys.stdout.write(json.dumps(images))


if __name__ == "__main__" and len(sys.argv) >= 2 and sys.argv[1] in ("--enfant", "--images"):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if sys.argv[1] == "--images":
        _enfant_images(int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 110)
    else:
        _enfant(int(sys.argv[2]) if len(sys.argv) > 2 else PAGES_MAX)
