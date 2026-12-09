// Aperçu d'un classeur Excel (.xlsx) dans le portail, en lecture seule, sans bibliothèque tierce.
// Pourquoi sans bibliothèque : la version npm de SheetJS (0.18.5) n'est plus corrigée (failles connues à la lecture
// d'un fichier piégé) ; un .xlsx n'est qu'une archive zip de fichiers XML, que le navigateur sait décompresser seul
// (DecompressionStream « deflate-raw »).
// Ce qui est lu : les valeurs calculées au dernier enregistrement dans Excel (comme le service Python, US-03),
// jamais les formules ; les dates et les pourcentages sont mis en forme, le reste est affiché tel quel.
// Garde-fous : archive de 50 Mo au plus (limite du dépôt), 30 Mo décompressés par fichier interne, 100 feuilles,
// 500 lignes et 60 colonnes affichées par feuille (le reste est signalé « tronqué »).
// Le fichier a déjà passé l'antivirus : le bouton n'est actif que sur un fichier SAIN, comme le téléchargement.

export const LIMITES = { archive: 50 * 1024 * 1024, decompresse: 30 * 1024 * 1024, feuilles: 100, lignes: 500, colonnes: 60 };

export type Feuille = { nom: string; lignes: string[][]; nbLignes: number; nbColonnes: number; tronquee: boolean };
export type Classeur = { feuilles: Feuille[] };

export class ApercuImpossible extends Error {}

// ------------------------------------------------------------------ Archive zip (répertoire central)
// Exporté (22/11) : le .docx (docx.ts) est aussi une archive zip de fichiers XML, lue avec les mêmes garde-fous.

export type Entree = { nom: string; methode: number; tailleCompressee: number; tailleReelle: number; decalage: number };

export function lireRepertoire(octets: Uint8Array<ArrayBuffer>): Map<string, Entree> {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  // Fin du répertoire central : dans les 22 + 65 535 derniers octets (commentaire de l'archive compris).
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new ApercuImpossible('Ce fichier n’est pas lisible par l’aperçu (il est peut-être protégé par un mot de passe).');
  const nombre = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  if (nombre === 0xffff || p === 0xffffffff) throw new ApercuImpossible('Fichier trop volumineux pour l’aperçu (format zip64) : téléchargez-le.');
  const entrees = new Map<string, Entree>();
  const texte = new TextDecoder();
  for (let n = 0; n < nombre; n++) {
    if (p + 46 > octets.length || v.getUint32(p, true) !== 0x02014b50) throw new ApercuImpossible('Archive du fichier abîmée.');
    const lgNom = v.getUint16(p + 28, true), lgExtra = v.getUint16(p + 30, true), lgCom = v.getUint16(p + 32, true);
    const nom = texte.decode(octets.subarray(p + 46, p + 46 + lgNom));
    entrees.set(nom, {
      nom, methode: v.getUint16(p + 10, true), tailleCompressee: v.getUint32(p + 20, true),
      tailleReelle: v.getUint32(p + 24, true), decalage: v.getUint32(p + 42, true),
    });
    p += 46 + lgNom + lgExtra + lgCom;
  }
  return entrees;
}

export async function extraire(octets: Uint8Array<ArrayBuffer>, e: Entree): Promise<string> {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (e.decalage + 30 > octets.length || v.getUint32(e.decalage, true) !== 0x04034b50) throw new ApercuImpossible('Archive du fichier abîmée.');
  if (e.tailleReelle > LIMITES.decompresse) throw new ApercuImpossible('Partie du fichier trop volumineuse pour l’aperçu : téléchargez-le.');
  const debut = e.decalage + 30 + v.getUint16(e.decalage + 26, true) + v.getUint16(e.decalage + 28, true);
  const donnees = octets.subarray(debut, debut + e.tailleCompressee);
  if (e.methode === 0) return new TextDecoder().decode(donnees);
  if (e.methode !== 8) throw new ApercuImpossible('Méthode de compression non prise en charge par l’aperçu : téléchargez le classeur.');
  // Taille annoncée non fiable (archive piégée) : on compte ce qui sort et on arrête au-delà de la limite.
  const lecteur = new Blob([donnees]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > LIMITES.decompresse) { await lecteur.cancel(); throw new ApercuImpossible('Partie du fichier trop volumineuse pour l’aperçu : téléchargez-le.'); }
    morceaux.push(value);
  }
  const tout = new Uint8Array(total);
  let o = 0;
  for (const m of morceaux) { tout.set(m, o); o += m.length; }
  return new TextDecoder().decode(tout);
}

/** Ouvre une archive zip (taille bornée) ; `lire(nom)` rend le texte d'un fichier interne, '' s'il est absent. */
export function ouvrirArchive(tampon: ArrayBuffer): { entrees: Map<string, Entree>; lire: (nom: string) => Promise<string> } {
  if (tampon.byteLength > LIMITES.archive) throw new ApercuImpossible('Fichier trop volumineux pour l’aperçu : téléchargez-le.');
  const octets = new Uint8Array(tampon);
  const entrees = lireRepertoire(octets);
  return { entrees, lire: async (nom: string) => { const e = entrees.get(nom); return e ? extraire(octets, e) : ''; } };
}

// ------------------------------------------------------------------ XML d'Excel (structure fixe, lue par motifs simples)

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decoder(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (tout, c: string) => {
    if (c[0] === '#') {
      const n = c[1] === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : tout;
    }
    return ENTITES[c] ?? tout;
  });
}

export function attribut(balise: string, nom: string): string | undefined {
  const m = new RegExp(`\\s${nom}="([^"]*)"`).exec(balise);
  return m ? decoder(m[1]) : undefined;
}

/** Texte d'un <si> ou d'un <is> : concatène les <t>, en ignorant les annotations phonétiques <rPh>. */
function texteRiche(xml: string): string {
  const sansPhonetique = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let r = '';
  for (const m of sansPhonetique.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)) r += m[1];
  return decoder(r);
}

export function chainesPartagees(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map((m) => (m[1] ? texteRiche(m[1]) : ''));
}

/** Formats de date d'Excel : identifiants intégrés 14 à 22 et 45 à 47, ou format personnalisé avec j/m/a (hors texte entre guillemets). */
const DATES_INTEGREES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const POURCENTS_INTEGRES = new Set([9, 10]);
export type Style = 'date' | 'pourcent' | 'nombre';

export function styles(xml: string): Style[] {
  const perso = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(attribut(m[0], 'numFmtId')), code = attribut(m[0], 'formatCode') ?? '';
    perso.set(id, code);
  }
  const bloc = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  return [...bloc.matchAll(/<xf\b[^>]*>/g)].map((m) => {
    const id = Number(attribut(m[0], 'numFmtId') ?? 0);
    return styleDeFormat(id, perso.get(id));
  });
}

/** Style d'affichage d'un format de nombre (identifiant intégré, ou code personnalisé) ; partagé avec xls.ts. */
export function styleDeFormat(id: number, codePerso?: string): Style {
  if (DATES_INTEGREES.has(id)) return 'date';
  if (POURCENTS_INTEGRES.has(id)) return 'pourcent';
  const code = (codePerso ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  if (/[dmyj]/i.test(code) && !/^[#0.,\s%]*$/.test(code)) return 'date';
  if (code.includes('%')) return 'pourcent';
  return 'nombre';
}

/** Numéro de série Excel (calendrier 1900) vers jj/mm/aaaa, avec l'heure si elle n'est pas minuit. */
export function dateExcel(serie: number): string {
  const ms = Math.round((serie - 25569) * 86400000);
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return String(serie);
  const z = (n: number) => String(n).padStart(2, '0');
  const jour = `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  const h = d.getUTCHours(), mi = d.getUTCMinutes();
  return h || mi ? `${jour} ${z(h)}:${z(mi)}` : jour;
}

const nombre = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 10 });

/** Nombre mis en forme selon son style (date, pourcentage, nombre) ; partagé avec xls.ts. */
export function formaterValeur(n: number, s: Style): string {
  return s === 'date' ? dateExcel(n) : s === 'pourcent' ? `${nombre.format(n * 100)} %` : nombre.format(n);
}

/** Grille d'une feuille, bornée par LIMITES : les cellules au-delà comptent dans les dimensions mais ne sont pas gardées. */
export function nouvelleGrille(nom: string) {
  const lignes: string[][] = [];
  let nbLignes = 0, nbColonnes = 0, tronquee = false;
  return {
    poser(l: number, c: number, val: string) {
      if (val === '' || l < 0 || c < 0) return;
      nbLignes = Math.max(nbLignes, l + 1);
      nbColonnes = Math.max(nbColonnes, c + 1);
      if (l >= LIMITES.lignes || c >= LIMITES.colonnes) { tronquee = true; return; }
      while (lignes.length <= l) lignes.push([]);
      lignes[l][c] = val;
    },
    feuille(): Feuille {
      const largeur = Math.min(nbColonnes, LIMITES.colonnes);
      return { nom, lignes: lignes.map((x) => Array.from({ length: largeur }, (_, i) => x[i] ?? '')), nbLignes, nbColonnes, tronquee };
    },
  };
}

/** « AB12 » → colonne 27 (base 0) ; -1 si la référence est absente. */
export function colonne(ref: string | undefined): number {
  const m = ref ? /^([A-Z]+)/.exec(ref) : null;
  if (!m) return -1;
  let c = 0;
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return c - 1;
}

export function feuille(nom: string, xml: string, partagees: string[], st: Style[]): Feuille {
  const grille = nouvelleGrille(nom);
  const donnees = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml)?.[1] ?? '';
  let numLigne = -1;
  for (const l of donnees.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attribut(l[0], 'r'));
    numLigne = Number.isFinite(r) && r > 0 ? r - 1 : numLigne + 1;
    if (!l[2]) continue;
    let numCol = -1;
    for (const c of l[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const balise = `<c${c[1]}>`;
      const col = colonne(attribut(balise, 'r'));
      numCol = col >= 0 ? col : numCol + 1;
      const contenu = c[2] ?? '';
      const t = attribut(balise, 't');
      const brut = /<v\b[^>]*>([^<]*)<\/v>/.exec(contenu)?.[1];
      let val: string;
      if (t === 'inlineStr') val = texteRiche(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(contenu)?.[1] ?? '');
      else if (brut === undefined) continue;
      else if (t === 's') val = partagees[Number(brut)] ?? '';
      else if (t === 'b') val = brut === '1' ? 'VRAI' : 'FAUX';
      else if (t === 'str' || t === 'e' || t === 'd') val = decoder(brut);
      else {
        const n = Number(brut);
        const s = st[Number(attribut(balise, 's') ?? 0)] ?? 'nombre';
        val = !Number.isFinite(n) ? decoder(brut) : formaterValeur(n, s);
      }
      grille.poser(numLigne, numCol, val);
    }
  }
  return grille.feuille();
}

/** Chemin d'une cible de relation, relatif à xl/ (ou absolu « /xl/... »). */
function cible(t: string): string {
  return t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`;
}

export async function lireClasseur(tampon: ArrayBuffer): Promise<Classeur> {
  const { entrees, lire } = ouvrirArchive(tampon);
  const classeur = await lire('xl/workbook.xml');
  if (!classeur) throw new ApercuImpossible('Ce fichier n’est pas un classeur Excel (.xlsx).');
  const rels = new Map<string, string>();
  for (const m of (await lire('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attribut(m[0], 'Id'), t = attribut(m[0], 'Target');
    if (id && t) rels.set(id, cible(t));
  }
  const partagees = chainesPartagees(await lire('xl/sharedStrings.xml'));
  const st = styles(await lire('xl/styles.xml'));
  const feuilles: Feuille[] = [];
  for (const m of classeur.matchAll(/<sheet\b[^>]*>/g)) {
    if (feuilles.length >= LIMITES.feuilles) break;
    const nom = attribut(m[0], 'name') ?? `Feuille ${feuilles.length + 1}`;
    const chemin = rels.get(attribut(m[0], 'r:id') ?? '');
    if (attribut(m[0], 'state') === 'veryHidden' || !chemin || !entrees.has(chemin)) continue; // feuille de graphique ou masquée par macro
    feuilles.push(feuille(nom, await lire(chemin), partagees, st));
  }
  if (!feuilles.length) throw new ApercuImpossible('Aucune feuille de données à afficher dans ce classeur.');
  return { feuilles };
}

/** Lettres de colonne : 0 → A, 26 → AA. */
export function lettres(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
