"""Fait d'une offre imprimée en PDF un « scan » : chaque page devient une image, sans aucun texte lisible (jeu JEU-04).

Pourquoi : une offre reçue scannée est courante ; l'extracteur Python n'y lit rien, une IA avec lecture d'image le peut.
Le scan imite un vrai passage au scanner : niveaux de gris, page très légèrement de travers, léger grain, compression
JPEG. Mêmes bibliothèques que le service de traitement (pypdfium2, Pillow).

Usage (depuis la racine du dépôt, venv du service) :
  python presentation/demo/jeux-ia/simuler_scan.py <dossier source affiché par generer.mjs>
Chaque PDF du dossier source (JEU-0N/<fichier>.pdf) est écrit, en images, dans presentation/demo/jeux-ia/JEU-0N/.
"""
from __future__ import annotations

import random
import sys
from pathlib import Path

import pypdfium2 as pdfium
from PIL import Image, ImageFilter

ICI = Path(__file__).resolve().parent
DPI = 150


def scanner(source: Path, cible: Path, graine: int) -> int:
    hasard = random.Random(graine)  # même graine, même scan : le fichier ne change pas d'une génération à l'autre
    pages = []
    document = pdfium.PdfDocument(str(source))
    for i in range(len(document)):
        image = document[i].render(scale=DPI / 72).to_pil().convert("L")
        angle = hasard.uniform(-0.6, 0.6)
        image = image.rotate(angle, resample=Image.BICUBIC, expand=False, fillcolor=255)
        image = image.filter(ImageFilter.GaussianBlur(0.45))
        grain = Image.effect_noise(image.size, 9).point(lambda v: (v - 128) // 6 + 128)
        image = Image.blend(image, grain, 0.06).point(lambda v: min(255, int(v * 1.02) + 2))
        pages.append(image)
    document.close()
    pages[0].save(cible, "PDF", save_all=True, append_images=pages[1:], resolution=DPI, quality=72)
    return len(pages)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1])
    for i, pdf in enumerate(sorted(source.glob("JEU-*/*.pdf"))):
        cible = ICI / pdf.parent.name / pdf.name
        print(f"{cible.relative_to(ICI)} : {scanner(pdf, cible, 1000 + i)} page(s) en images")


if __name__ == "__main__":
    main()
