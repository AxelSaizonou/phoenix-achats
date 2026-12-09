// Où se trouve, sur une page de PDF, la valeur lue par le service Python (table valeur_extraite) ?
// Fonctions pures, sans PDF.js, testées en node (tests/surlignage.unit.test.mjs).
// Le texte d'une page arrive en morceaux (getTextContent de PDF.js) : une valeur peut être coupée entre plusieurs
// morceaux, et ses espaces diffèrent souvent de ceux lus par Python (pypdf). On compare donc sans aucun espace et
// sans casse, en gardant pour chaque caractère le morceau et la position d'où il vient.

export type MorceauTexte = { str: string; transform: number[]; width: number; height: number; fontName?: string };
/** Largeur relative d'un texte dans la police du morceau (mesurée par le navigateur) ; absente : lettres de même largeur. */
export type Mesure = (texte: string, morceau: MorceauTexte) => number;
/** Rectangle dans l'espace de la page PDF : x1, y1 (bas gauche), x2, y2 (haut droit). */
export type Rect = [number, number, number, number];

const ESPACE = /[\s    ]/;
const sans = (s: string) => [...s].filter((c) => !ESPACE.test(c)).join('').toLowerCase();

/** Textes à chercher pour un champ : la valeur, plus le symbole pour une devise (Python écrit « EUR » pour « € »). */
export function variantes(champ: string, valeur: string): string[] {
  const v = valeur.trim();
  const symbole: Record<string, string> = { EUR: '€', USD: '$', GBP: '£' };
  return champ === 'DEVISE' && symbole[v.toUpperCase()] ? [v, symbole[v.toUpperCase()]] : [v];
}

/** Rectangles de la première occurrence de `recherche` dans les morceaux d'une page ; null si absente. */
export function trouverPassage(morceaux: MorceauTexte[], recherche: string, mesure?: Mesure): Rect[] | null {
  const aiguille = sans(recherche);
  if (!aiguille) return null;
  let texte = '';
  const origine: { m: number; k: number }[] = [];
  morceaux.forEach((mo, m) => {
    [...mo.str].forEach((c, k) => {
      if (ESPACE.test(c)) return;
      const bas = c.toLowerCase();
      // Une majuscule peut donner plusieurs caractères en minuscule : chacun garde la même origine
      for (const b of bas) { texte += b; origine.push({ m, k }); }
    });
  });
  const debut = texte.indexOf(aiguille);
  if (debut < 0) return null;
  const parMorceau = new Map<number, { min: number; max: number }>();
  for (let i = debut; i < debut + aiguille.length; i++) {
    const { m, k } = origine[i];
    const p = parMorceau.get(m);
    parMorceau.set(m, p ? { min: Math.min(p.min, k), max: Math.max(p.max, k) } : { min: k, max: k });
  }
  const rects: Rect[] = [];
  for (const [m, { min, max }] of [...parMorceau].sort((a, b) => a[0] - b[0])) {
    const mo = morceaux[m];
    const lettresMo = [...mo.str];
    const n = lettresMo.length || 1;
    const [, , c, d, x, y] = mo.transform;
    const h = mo.height || Math.hypot(c, d) || 10;
    // Position des lettres : mesurée dans la police du morceau quand on peut (police proportionnelle),
    // sinon largeur répartie à parts égales ; dans les deux cas ramenée à la largeur réelle du morceau.
    let x1: number, x2: number;
    const total = mesure ? mesure(mo.str, mo) : 0;
    if (mesure && total > 0) {
      x1 = x + (mo.width * mesure(lettresMo.slice(0, min).join(''), mo)) / total;
      x2 = x + (mo.width * mesure(lettresMo.slice(0, max + 1).join(''), mo)) / total;
    } else {
      x1 = x + (mo.width * min) / n;
      x2 = x + (mo.width * (max + 1)) / n;
    }
    rects.push([x1, y - h * 0.25, x2, y + h * 0.95]);
  }
  return fusionnerLignes(rects);
}

/** Réunit les rectangles d'une même ligne (valeur coupée en plusieurs morceaux) : un cadre par ligne. */
export function fusionnerLignes(rects: Rect[]): Rect[] {
  const lignes: Rect[] = [];
  for (const r of rects) {
    const meme = lignes.find((l) => Math.abs(l[1] - r[1]) < (r[3] - r[1]) * 0.5);
    if (meme) { meme[0] = Math.min(meme[0], r[0]); meme[1] = Math.min(meme[1], r[1]); meme[2] = Math.max(meme[2], r[2]); meme[3] = Math.max(meme[3], r[3]); }
    else lignes.push([...r]);
  }
  return lignes;
}

/** Cherche chaque variante dans l'ordre ; rend les rectangles de la première trouvée. */
export function localiser(morceaux: MorceauTexte[], champ: string, valeur: string, mesure?: Mesure): Rect[] | null {
  for (const v of variantes(champ, valeur)) {
    const r = trouverPassage(morceaux, v, mesure);
    if (r) return r;
  }
  return null;
}
