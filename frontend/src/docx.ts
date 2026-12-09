// Aperçu d'un document Word (.docx) dans le portail, en lecture seule, sans bibliothèque tierce (comme xlsx.ts).
// Un .docx est une archive zip : le texte du corps est dans word/document.xml. On en tire une structure simple
// (paragraphes, titres, gras / italique / souligné, sauts de ligne, listes, tableaux), rendue en React par apercu.tsx :
// jamais de HTML injecté. Ne sont pas affichés : images, en-têtes et pieds de page, notes, commentaires, champs calculés
// (seul leur dernier résultat est lu), texte supprimé en mode révision.
// Garde-fous : ceux de l'archive (xlsx.ts : 50 Mo, 30 Mo décompressés comptés), plus 5 000 blocs affichés au plus.
import { ApercuImpossible, decoder, ouvrirArchive } from './xlsx';

export const LIMITE_BLOCS = 5000;

export type Morceau = { t: string; gras?: boolean; italique?: boolean; souligne?: boolean };
export type Paragraphe = { k: 'p'; titre: number; liste: boolean; morceaux: Morceau[] };
export type Tableau = { k: 'table'; lignes: Bloc[][][] };
export type Bloc = Paragraphe | Tableau;
export type DocumentWord = { blocs: Bloc[]; tronque: boolean; images: number };

/** Niveau de titre d'après le style du paragraphe : Heading1 / Titre1 / Title → 1 à 6 ; 0 pour un paragraphe ordinaire. */
export function niveauTitre(style: string | undefined): number {
  if (!style) return 0;
  const s = style.toLowerCase().replace(/[\s_-]/g, '');
  if (s === 'title' || s === 'titre') return 1;
  const m = /^(heading|titre|berschrift|kop)(\d)$/.exec(s);
  return m ? Math.min(6, Math.max(1, Number(m[2]))) : 0;
}

/** Valeur booléenne d'une propriété Word (<w:b/>, <w:b w:val="0"/>, <w:u w:val="none"/>). */
function actif(attributs: string, nonSi: string[] = ['0', 'false', 'off', 'none']): boolean {
  const m = /\bw:val="([^"]*)"/.exec(attributs);
  return !m || !nonSi.includes(m[1].toLowerCase());
}

/** Lecture de word/document.xml par un passage unique sur les balises (structure fixe, imbrication des tableaux gérée par une pile). */
export function lireCorps(xml: string): DocumentWord {
  const corps = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? '';
  const racine: Bloc[] = [];
  // Pile des conteneurs : la racine, puis les cellules de tableau ouvertes (une cellule reçoit des blocs).
  const conteneurs: Bloc[][] = [racine];
  const tableaux: Tableau[] = [];
  let ligne: Bloc[][] | null = null;
  const lignes: (Bloc[][] | null)[] = [];
  let p: Paragraphe | null = null;
  let run: Omit<Morceau, 't'> | null = null;
  let dansPPr = false, dansRPr = false, dansTexte = false, ignorer = 0;
  let nbBlocs = 0, tronque = false, images = 0;
  const ajouter = (b: Bloc) => {
    if (nbBlocs >= LIMITE_BLOCS) { tronque = true; return; }
    nbBlocs++;
    conteneurs[conteneurs.length - 1].push(b);
  };
  const ajouterTexte = (t: string) => {
    if (!p || !t) return;
    const r: Omit<Morceau, 't'> = run ?? {};
    const dernier = p.morceaux[p.morceaux.length - 1];
    if (dernier && dernier.gras === r.gras && dernier.italique === r.italique && dernier.souligne === r.souligne) dernier.t += t;
    else p.morceaux.push({ t, gras: r.gras, italique: r.italique, souligne: r.souligne });
  };

  for (const m of corps.matchAll(/<(\/?)([\w]+:)?([\w]+)\b([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, fermeture, , nom, attributs = '', autoFermee, texte] = m;
    if (texte !== undefined) {
      if (dansTexte && !ignorer) ajouterTexte(decoder(texte));
      continue;
    }
    const ouvre = !fermeture, seule = !!autoFermee;
    // Parties jamais affichées : texte supprimé, codes de champ, contenu de dessin (les zones de texte y sont aussi).
    if (['delText', 'instrText', 'drawing', 'pict', 'object', 'footnoteReference', 'commentReference'].includes(nom)) {
      if (nom === 'drawing' || nom === 'pict') { if (ouvre && !seule) images++; }
      if (!seule) ignorer += ouvre ? 1 : -1;
      continue;
    }
    if (ignorer) continue;
    switch (nom) {
      case 'tbl':
        if (ouvre) { const t: Tableau = { k: 'table', lignes: [] }; ajouter(t); tableaux.push(t); lignes.push(ligne); ligne = null; }
        else { tableaux.pop(); ligne = lignes.pop() ?? null; }
        break;
      case 'tr':
        if (ouvre && tableaux.length) { ligne = []; tableaux[tableaux.length - 1].lignes.push(ligne); }
        break;
      case 'tc':
        if (ouvre && ligne) { const cellule: Bloc[] = []; ligne.push(cellule); conteneurs.push(cellule); }
        else if (!ouvre && conteneurs.length > 1) conteneurs.pop();
        break;
      case 'p':
        if (ouvre && !seule) p = { k: 'p', titre: 0, liste: false, morceaux: [] };
        else if (seule) ajouter({ k: 'p', titre: 0, liste: false, morceaux: [] });
        else if (p) { ajouter(p); p = null; }
        break;
      case 'pPr': dansPPr = ouvre && !seule; break;
      case 'pStyle': if (dansPPr && p) p.titre = niveauTitre(/\bw:val="([^"]*)"/.exec(attributs)?.[1]); break;
      case 'numPr': if (dansPPr && p) p.liste = true; break;
      case 'r': run = ouvre && !seule ? {} : null; break;
      case 'rPr': dansRPr = ouvre && !seule; break;
      case 'b': if (dansRPr && run) run.gras = actif(attributs); break;
      case 'i': if (dansRPr && run) run.italique = actif(attributs); break;
      case 'u': if (dansRPr && run) run.souligne = actif(attributs); break;
      case 't': dansTexte = ouvre && !seule; break;
      case 'tab': if (!dansPPr && ouvre) ajouterTexte('\t'); break;
      case 'br': case 'cr': if (ouvre) ajouterTexte('\n'); break;
      case 'noBreakHyphen': if (ouvre) ajouterTexte('‑'); break;
    }
  }
  return { blocs: racine, tronque, images };
}

export async function lireDocumentWord(tampon: ArrayBuffer): Promise<DocumentWord> {
  const { lire } = ouvrirArchive(tampon);
  const xml = await lire('word/document.xml');
  if (!xml) throw new ApercuImpossible('Ce fichier n’est pas un document Word (.docx).');
  return lireCorps(xml);
}
