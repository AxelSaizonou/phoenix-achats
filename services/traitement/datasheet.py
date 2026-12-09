"""Lecture d'une datasheet Excel remplie par le fournisseur (US-03, travail IMPORT_DATASHEET).

Principe : rien n'est inventé. Pour chaque exigence du package, on cherche dans le classeur une ligne dont une cellule
porte le nom de la caractéristique (son libellé ou son code, sans tenir compte des accents, de la casse ni d'une unité
entre parenthèses) ; la valeur est la première cellule non vide à sa droite. Le format Orvaine n'étant pas fourni, cette
règle couvre les deux mises en page courantes :
  - une feuille par composant (nom de feuille = tag ou référence), lignes « caractéristique | valeur » ;
  - un tableau unique où chaque ligne porte aussi le tag ou la référence du composant.
Avec un seul composant dans le package, le tag n'est pas exigé.
Une valeur introuvable, ambiguë (deux lignes différentes) ou dans une autre unité est signalée « non trouvée » avec la
raison : l'ingénieur la saisit ou la corrige sur l'écran Conformité.
"""
from __future__ import annotations

import io
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

MAX_FEUILLES, MAX_LIGNES, MAX_COLONNES = 30, 2000, 60
UNITES_CONNUES = {"kw", "w", "v", "kv", "a", "hz", "rpm", "°c", "hp", "kva", "mm", "m", "kg", "bar", "t", "nm", "db"}


@dataclass
class Exigence:
    exigence_id: int
    composant_cles: tuple[str, ...]   # tag et référence du composant
    caracteristique: str              # code
    libelle: str
    numerique: bool
    unite: str | None


@dataclass
class Valeur:
    exigence_id: int
    trouve: bool
    valeur_texte: str | None
    valeur_num: Decimal | None
    unite: str | None
    source: str


def norm(s: object) -> str:
    t = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", t)


def cles_libelle(texte: object) -> set[str]:
    brut = str(texte)
    return {k for k in (norm(brut), norm(re.sub(r"\(.*?\)", "", brut))) if k}


def nombre(valeur: object) -> tuple[Decimal | None, str]:
    """Nombre et reste du texte (« 75 kW » → 75, « kw ») ; virgule décimale et espaces de milliers acceptés."""
    if isinstance(valeur, bool):
        return None, str(valeur)
    if isinstance(valeur, (int, float)):
        return Decimal(str(valeur)), ""
    texte = str(valeur).strip()
    m = re.search(r"-?\d{1,3}(?:[   .]\d{3})+(?:,\d+)?|-?\d+(?:[.,]\d+)?", texte)
    if not m:
        return None, texte
    chiffre = m.group(0).replace(" ", "").replace(" ", "").replace(" ", "")
    if "," in chiffre:
        chiffre = chiffre.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"-?\d{1,3}(?:\.\d{3})+", chiffre):
        chiffre = chiffre.replace(".", "")
    try:
        return Decimal(chiffre), (texte[: m.start()] + texte[m.end():]).strip()
    except InvalidOperation:
        return None, texte


class ClasseurIllisible(Exception):
    """Fichier .xlsx qu'openpyxl ne sait pas lire (abîmé, vide, produit par un outil non conforme) :
    ce n'est pas une panne du service, l'ingénieur saisit alors les valeurs à la main."""


def lire_cellules(contenu: bytes) -> list[tuple[str, int, list[object]]]:
    """(feuille, numéro de ligne, cellules) ; valeurs calculées, jamais les formules."""
    from openpyxl import load_workbook

    try:
        classeur = load_workbook(io.BytesIO(contenu), read_only=True, data_only=True)
    except Exception as e:  # openpyxl lève OSError, KeyError, ValueError… selon le défaut du fichier
        raise ClasseurIllisible(f"{type(e).__name__} : {e}"[:200]) from e
    lignes = []
    try:
        for feuille in classeur.worksheets[:MAX_FEUILLES]:
            for n, ligne in enumerate(feuille.iter_rows(max_row=MAX_LIGNES, max_col=MAX_COLONNES, values_only=True), start=1):
                if any(c not in (None, "") for c in ligne):
                    lignes.append((feuille.title, n, list(ligne)))
    except Exception as e:
        raise ClasseurIllisible(f"{type(e).__name__} : {e}"[:200]) from e
    finally:
        classeur.close()
    return lignes


def colonne(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def apparier(lignes: list[tuple[str, int, list[object]]], exigences: list[Exigence]) -> list[Valeur]:
    composants = {e.composant_cles for e in exigences}
    seul = len(composants) == 1
    sortie = []
    for e in exigences:
        cles_carac = cles_libelle(e.libelle) | {norm(e.caracteristique)}
        cles_k = {norm(k) for k in e.composant_cles if k}
        trouvees: list[tuple[object, str]] = []
        for feuille, n, cellules in lignes:
            textes = [norm(c) if c is not None else "" for c in cellules]
            if not seul and norm(feuille) not in cles_k and not (cles_k & set(textes)):
                continue
            for i, c in enumerate(cellules):
                if c is None or not isinstance(c, str) or not (cles_libelle(c) & cles_carac):
                    continue
                suite = [(j, v) for j, v in enumerate(cellules[i + 1:], start=i + 1) if v not in (None, "")]
                if suite:
                    j, v = suite[0]
                    trouvees.append((v, f"{feuille}!{colonne(j)}{n}"))
                break
        sortie.append(convertir(e, trouvees))
    return sortie


def convertir(e: Exigence, trouvees: list[tuple[object, str]]) -> Valeur:
    absent = lambda raison: Valeur(e.exigence_id, False, None, None, None, raison[:200])  # noqa: E731
    if not trouvees:
        return absent("non trouvée dans la datasheet")
    distinctes = {str(v).strip() for v, _ in trouvees}
    if len(distinctes) > 1:
        return absent("ambiguë : " + ", ".join(s for _, s in trouvees[:4]))
    v, source = trouvees[0]
    if not e.numerique:
        return Valeur(e.exigence_id, True, str(v).strip()[:200], None, None, source)
    num, reste = nombre(v)
    if num is None:
        return absent(f"valeur non chiffrée « {str(v)[:40]} » en {source}")
    unite_lue = norm(reste) if reste else ""
    if unite_lue and unite_lue in UNITES_CONNUES and (e.unite is None or unite_lue != norm(e.unite)):
        return absent(f"unité différente « {str(v)[:40]} » en {source}")
    return Valeur(e.exigence_id, True, None, num, e.unite, source)


def lire_datasheet(contenu: bytes, exigences: list[Exigence]) -> list[Valeur]:
    return apparier(lire_cellules(contenu), exigences)


def lire_datasheet_orvaine(contenu: bytes, exigences: list[Exigence]) -> list[Valeur]:
    """Datasheet d’Orvaine liée à plusieurs composants (une série d'équipements identiques) : si le fichier ne cite
    aucun tag ni aucune référence de ces composants, ses valeurs valent pour chacun d'eux ; s'il en cite, la règle
    générale s'applique (feuille ou ligne marquée par composant). Réservé aux exigences d’Orvaine : une datasheet
    remplie par un fournisseur garde la règle stricte, pour ne jamais attribuer une valeur au mauvais équipement."""
    lignes = lire_cellules(contenu)
    cles = {norm(k) for e in exigences for k in e.composant_cles if k}
    marquee = any(norm(f) in cles or any(isinstance(c, str) and norm(c) in cles for c in cellules) for f, _, cellules in lignes)
    if marquee:
        return apparier(lignes, exigences)
    groupes: dict[tuple[str, ...], list[Exigence]] = {}
    for e in exigences:
        groupes.setdefault(e.composant_cles, []).append(e)
    return [v for groupe in groupes.values() for v in apparier(lignes, groupe)]


def est_xlsx(contenu: bytes) -> bool:
    import zipfile

    try:
        with zipfile.ZipFile(io.BytesIO(contenu)) as z:
            return "xl/workbook.xml" in z.namelist()
    except zipfile.BadZipFile:
        return False


# ----------------------------------------------------------------------------- Liste de composants (base v1.25)
ENTETES = {
    "tag": {"tag", "tagclient", "repere", "reperage"},
    "designation": {"designation", "description", "libelle", "denomination"},
    "type": {"type", "typecomposant", "typedecomposant"},
}
MAX_LIGNES_LISTE = 500


@dataclass
class LigneListe:
    numero: int
    source: str
    tag: str | None
    designation: str | None
    type_composant: str | None
    erreur: str | None


def lire_liste(contenu: bytes, types: dict[str, str], tags_existants: set[str]) -> tuple[list[LigneListe], str]:
    """Aperçu d'une liste de composants. `types` : forme normalisée du code ou du libellé → code admis pour le package ;
    `tags_existants` : tags du projet, normalisés. Rien n'est créé ici : chaque ligne porte son erreur ou rien."""
    lignes = lire_cellules(contenu)
    entete = None
    for feuille, n, cellules in lignes:
        cols = {}
        for i, c in enumerate(cellules):
            k = norm(c) if isinstance(c, str) else ""
            for champ, noms in ENTETES.items():
                if k in noms and champ not in cols:
                    cols[champ] = i
        if "designation" in cols and "tag" in cols:
            entete = (feuille, n, cols)
            break
    if entete is None:
        return [], "en-tête introuvable : une ligne doit porter les colonnes « Tag » et « Désignation » (et « Type »)"
    feuille_e, n_e, cols = entete
    sortie: list[LigneListe] = []
    vus: set[str] = set()
    for feuille, n, cellules in lignes:
        if feuille != feuille_e or n <= n_e:
            continue
        if len(sortie) >= MAX_LIGNES_LISTE:
            break
        val = lambda champ: (str(cellules[cols[champ]]).strip() or None) if champ in cols and cols[champ] < len(cellules) and cellules[cols[champ]] is not None else None  # noqa: E731
        tag, designation, type_lu = val("tag"), val("designation"), val("type")
        erreur = None
        code = types.get(norm(type_lu)) if type_lu else None
        if not designation or len(designation) < 2:
            erreur = "désignation vide ou trop courte"
        elif not type_lu:
            erreur = "type de composant manquant (« Autre » si inconnu)"
        elif code is None:
            erreur = f"type « {type_lu[:40]} » inconnu ou non admis pour ce package"
        elif tag and norm(tag) in tags_existants:
            erreur = f"tag {tag} déjà utilisé dans le projet"
        elif tag and norm(tag) in vus:
            erreur = f"tag {tag} en double dans le fichier"
        if tag:
            vus.add(norm(tag))
        sortie.append(LigneListe(len(sortie) + 1, f"{feuille}!{n}", tag[:80] if tag else None,
                                 designation[:300] if designation else None, code, erreur))
    if not sortie:
        return [], "aucune ligne sous l'en-tête"
    ok = sum(1 for l in sortie if l.erreur is None)
    return sortie, f"{ok} ligne(s) à créer, {len(sortie) - ok} refusée(s), à relire avant création"
