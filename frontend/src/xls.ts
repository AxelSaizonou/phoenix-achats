// Aperçu d'un ancien classeur Excel 97-2003 (.xls) dans le portail, en lecture seule, sans bibliothèque tierce.
// Deux couches, lues dans le navigateur :
//  1. le conteneur OLE (Compound File Binary, [MS-CFB]) : secteurs, table d'allocation (FAT), mini-flux, répertoire ;
//  2. le flux « Workbook » en BIFF8 ([MS-XLS]) : feuilles (BOUNDSHEET), chaînes partagées (SST et CONTINUE), cellules
//     (LABELSST, LABEL, NUMBER, RK, MULRK, BOOLERR, FORMULA avec sa valeur en cache, STRING), formats (FORMAT, XF).
// Comme pour le .xlsx : valeurs calculées au dernier enregistrement, jamais les formules ; mêmes limites (LIMITES).
// Refusés avec un message : classeur protégé par mot de passe (FILEPASS, ou classeur Office chiffré), BIFF5 et plus ancien.
// Chaque lecture est bornée (secteurs hors du fichier, chaînes en boucle, enregistrements tronqués) : un fichier piégé
// produit un message, jamais une boucle infinie.
import { ApercuImpossible, type Classeur, type Feuille, formaterValeur, LIMITES, nouvelleGrille, type Style, styleDeFormat } from './xlsx';

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const FIN_CHAINE = 0xfffffffe, LIBRE = 0xffffffff;

// ------------------------------------------------------------------ Conteneur OLE

export function lireConteneurOle(tampon: ArrayBuffer): Map<string, Uint8Array> {
  const o = new Uint8Array(tampon);
  if (o.length < 512 || SIGNATURE.some((b, i) => o[i] !== b)) throw new ApercuImpossible('Ce fichier n’est pas un classeur Excel 97-2003 (.xls).');
  const v = new DataView(tampon);
  const tailleSecteur = 1 << v.getUint16(0x1e, true);
  const tailleMini = 1 << v.getUint16(0x20, true);
  if (tailleSecteur !== 512 && tailleSecteur !== 4096) throw new ApercuImpossible('Conteneur du classeur abîmé.');
  const nbSecteurs = Math.floor((o.length - tailleSecteur) / tailleSecteur);
  const secteur = (n: number) => {
    if (n >= nbSecteurs) throw new ApercuImpossible('Classeur tronqué ou abîmé.');
    const d = (n + 1) * tailleSecteur;
    return o.subarray(d, d + tailleSecteur);
  };
  const u32 = (b: Uint8Array, i: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(i, true);

  // Secteurs de la FAT : 109 dans l'en-tête, puis la chaîne DIFAT (bornée).
  const secteursFat: number[] = [];
  for (let i = 0; i < 109; i++) { const s = v.getUint32(0x4c + i * 4, true); if (s < nbSecteurs) secteursFat.push(s); }
  let difat = v.getUint32(0x44, true);
  for (let n = 0; difat < nbSecteurs && n < nbSecteurs; n++) {
    const b = secteur(difat);
    for (let i = 0; i < tailleSecteur / 4 - 1; i++) { const s = u32(b, i * 4); if (s < nbSecteurs) secteursFat.push(s); }
    difat = u32(b, tailleSecteur - 4);
  }
  const fat: number[] = [];
  for (const s of secteursFat) { const b = secteur(s); for (let i = 0; i < tailleSecteur / 4; i++) fat.push(u32(b, i * 4)); }

  const chaine = (debut: number, table: number[], max: number): number[] => {
    const r: number[] = [];
    for (let s = debut; s !== FIN_CHAINE && s !== LIBRE; s = table[s]) {
      if (s >= table.length || r.length > max) throw new ApercuImpossible('Conteneur du classeur abîmé (chaîne de secteurs).');
      r.push(s);
    }
    return r;
  };
  const lireFlux = (debut: number, taille?: number) => {
    const secteurs = chaine(debut, fat, nbSecteurs);
    const r = new Uint8Array(secteurs.length * tailleSecteur);
    secteurs.forEach((s, i) => r.set(secteur(s), i * tailleSecteur));
    return taille === undefined ? r : r.subarray(0, Math.min(taille, r.length));
  };

  // Répertoire : entrées de 128 octets (nom UTF-16, type, premier secteur, taille).
  const rep = lireFlux(v.getUint32(0x30, true));
  const rv = new DataView(rep.buffer, rep.byteOffset, rep.byteLength);
  type Entree = { nom: string; type: number; debut: number; taille: number };
  const entrees: Entree[] = [];
  for (let d = 0; d + 128 <= rep.length; d += 128) {
    const lg = Math.min(64, rv.getUint16(d + 0x40, true));
    const nom = new TextDecoder('utf-16le').decode(rep.subarray(d, d + Math.max(0, lg - 2)));
    entrees.push({ nom, type: rep[d + 0x42], debut: rv.getUint32(d + 0x74, true), taille: rv.getUint32(d + 0x78, true) });
  }
  const racine = entrees.find((e) => e.type === 5);
  if (!racine) throw new ApercuImpossible('Conteneur du classeur abîmé (pas de racine).');
  const coupure = v.getUint32(0x38, true) || 4096;

  // Mini-flux : petits flux rangés par blocs de 64 octets dans le flux de la racine, chaînés par la mini-FAT.
  let miniFlux: Uint8Array | null = null, miniFat: number[] | null = null;
  const lireMini = (debut: number, taille: number) => {
    miniFlux ??= lireFlux(racine.debut, racine.taille);
    if (!miniFat) {
      miniFat = [];
      const debutMiniFat = v.getUint32(0x3c, true);
      if (debutMiniFat < nbSecteurs) { const b = lireFlux(debutMiniFat); for (let i = 0; i + 4 <= b.length; i += 4) miniFat.push(u32(b, i)); }
    }
    const blocs = chaine(debut, miniFat, miniFat.length);
    const r = new Uint8Array(blocs.length * tailleMini);
    blocs.forEach((s, i) => {
      if ((s + 1) * tailleMini > miniFlux!.length) throw new ApercuImpossible('Conteneur du classeur abîmé (mini-flux).');
      r.set(miniFlux!.subarray(s * tailleMini, (s + 1) * tailleMini), i * tailleMini);
    });
    return r.subarray(0, Math.min(taille, r.length));
  };

  const flux = new Map<string, Uint8Array>();
  for (const e of entrees) {
    if (e.type !== 2) continue;
    if (e.taille > LIMITES.archive) throw new ApercuImpossible('Classeur trop volumineux pour l’aperçu : téléchargez-le.');
    flux.set(e.nom, e.taille < coupure ? lireMini(e.debut, e.taille) : lireFlux(e.debut, e.taille));
  }
  return flux;
}

// ------------------------------------------------------------------ BIFF8

const ERREURS: Record<number, string> = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A' };

/** Nombre RK (30 bits utiles) : entier signé ou haut d'un double, éventuellement divisé par 100. */
export function rk(n: number): number {
  let r: number;
  if (n & 2) r = n >> 2;
  else { const d = new DataView(new ArrayBuffer(8)); d.setUint32(4, n & 0xfffffffc, true); r = d.getFloat64(0, true); }
  return n & 1 ? r / 100 : r;
}

type Enregistrement = { type: number; donnees: Uint8Array; position: number };

function enregistrements(w: Uint8Array): Enregistrement[] {
  const r: Enregistrement[] = [];
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength);
  for (let p = 0; p + 4 <= w.length;) {
    const type = v.getUint16(p, true), lg = v.getUint16(p + 2, true);
    if (p + 4 + lg > w.length) break; // fin du flux remplie de zéros, ou tronqué : on garde ce qui a été lu
    r.push({ type, donnees: w.subarray(p + 4, p + 4 + lg), position: p });
    p += 4 + lg;
  }
  return r;
}

/** Lecteur de chaînes Unicode d'Excel sur une suite de morceaux (SST + CONTINUE) : à chaque changement de morceau
 *  au milieu des caractères, un nouvel octet d'options dit si la suite est en 1 ou 2 octets par caractère. */
class Lecteur {
  private m = 0; private p = 0;
  private morceaux: Uint8Array[];
  // Pas de « constructor(private ...) » : Node lit ce fichier tel quel dans les tests, sans transformation.
  constructor(morceaux: Uint8Array[]) { this.morceaux = morceaux; }
  private courant() { while (this.m < this.morceaux.length && this.p >= this.morceaux[this.m].length) { this.m++; this.p = 0; } return this.morceaux[this.m]; }
  octet(): number { const b = this.courant(); if (!b) throw new ApercuImpossible('Chaînes du classeur tronquées.'); return b[this.p++]; }
  u16(): number { return this.octet() | (this.octet() << 8); }
  u32(): number { return (this.u16() | (this.u16() << 16)) >>> 0; }
  sauter(n: number) { for (let i = 0; i < n; i++) this.octet(); }
  chaine(lgSur16 = true): string {
    const cch = lgSur16 ? this.u16() : this.octet();
    const options = this.octet();
    const riche = options & 8 ? this.u16() : 0;
    const ext = options & 4 ? this.u32() : 0;
    let large = (options & 1) === 1;
    let s = '';
    for (let i = 0; i < cch; i++) {
      if (this.p >= (this.morceaux[this.m]?.length ?? 0) && this.m < this.morceaux.length - 1) { this.courant(); large = (this.octet() & 1) === 1; }
      s += String.fromCharCode(large ? this.u16() : this.octet());
    }
    this.sauter(riche * 4 + ext);
    return s;
  }
}

/** Chaîne courte d'un enregistrement (LABEL, STRING, FORMAT, BOUNDSHEET) : longueur sur 1 ou 2 octets, puis options. */
function chaineSimple(b: Uint8Array, debut: number, lgSur16: boolean): string {
  try { const l = new Lecteur([b.subarray(debut)]); return l.chaine(lgSur16); } catch { return ''; }
}

export function lireBiff8(w: Uint8Array): Classeur {
  const recs = enregistrements(w);
  if (!recs.length || recs[0].type !== 0x0809) throw new ApercuImpossible('Flux du classeur illisible.');
  const version = new DataView(recs[0].donnees.buffer, recs[0].donnees.byteOffset, recs[0].donnees.byteLength).getUint16(0, true);
  if (version !== 0x0600) throw new ApercuImpossible('Classeur Excel 95 ou plus ancien : pas d’aperçu, téléchargez-le.');

  const formats = new Map<number, string>();
  const xf: number[] = [];
  let sst: string[] = [];
  let base1904 = false;
  const feuillesDecl: { nom: string; position: number; visible: boolean; type: number }[] = [];
  let i = 0;
  // Globaux du classeur, jusqu'au premier EOF
  for (; i < recs.length && recs[i].type !== 0x000a; i++) {
    const { type, donnees: d } = recs[i];
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (type === 0x002f) throw new ApercuImpossible('Classeur protégé par un mot de passe : pas d’aperçu, téléchargez-le.');
    if (type === 0x0022 && d.length >= 2) base1904 = v.getUint16(0, true) === 1;
    if (type === 0x041e && d.length >= 2) formats.set(v.getUint16(0, true), chaineSimple(d, 2, true));
    if (type === 0x00e0 && d.length >= 4) xf.push(v.getUint16(2, true));
    if (type === 0x0085 && d.length >= 8) feuillesDecl.push({ position: v.getUint32(0, true), visible: d[4] !== 2, type: d[5], nom: chaineSimple(d, 6, false) });
    if (type === 0x00fc) {
      const morceaux = [d.subarray(8)];
      for (let j = i + 1; j < recs.length && recs[j].type === 0x003c; j++) morceaux.push(recs[j].donnees);
      const l = new Lecteur(morceaux);
      const nb = d.length >= 8 ? v.getUint32(4, true) : 0;
      sst = [];
      try { for (let k = 0; k < nb; k++) sst.push(l.chaine()); } catch { /* SST tronquée : on garde ce qui a été lu */ }
    }
  }
  const style = (ixfe: number): Style => { const f = xf[ixfe]; return f === undefined ? 'nombre' : styleDeFormat(f, formats.get(f)); };
  const nombre = (n: number, ixfe: number) => { const s = style(ixfe); return formaterValeur(s === 'date' && base1904 ? n + 1462 : n, s); };

  const parPosition = new Map(feuillesDecl.map((f) => [f.position, f]));
  const feuilles: Feuille[] = [];
  let grille: ReturnType<typeof nouvelleGrille> | null = null;
  let formuleTexte: [number, number] | null = null;
  for (; i < recs.length; i++) {
    const { type, donnees: d, position } = recs[i];
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (type === 0x0809) {
      const f = parPosition.get(position);
      grille = f && f.visible && f.type === 0 && feuilles.length < LIMITES.feuilles ? nouvelleGrille(f.nom) : null;
      continue;
    }
    if (type === 0x000a) { if (grille) feuilles.push(grille.feuille()); grille = null; formuleTexte = null; continue; }
    if (!grille) continue;
    // Texte d'une formule : dans l'enregistrement STRING qui suit la FORMULA (un SHRFMLA ou ARRAY peut s'intercaler).
    if (type === 0x0207) { if (formuleTexte) grille.poser(formuleTexte[0], formuleTexte[1], chaineSimple(d, 0, true)); formuleTexte = null; continue; }
    if (type !== 0x04bc && type !== 0x0221) formuleTexte = null;
    if (d.length < 6) continue;
    const l = v.getUint16(0, true), c = v.getUint16(2, true), ixfe = v.getUint16(4, true);
    switch (type) {
      case 0x00fd: if (d.length >= 10) grille.poser(l, c, sst[v.getUint32(6, true)] ?? ''); break;
      case 0x0204: grille.poser(l, c, chaineSimple(d, 6, true)); break;
      case 0x0203: if (d.length >= 14) grille.poser(l, c, nombre(v.getFloat64(6, true), ixfe)); break;
      case 0x027e: if (d.length >= 10) grille.poser(l, c, nombre(rk(v.getUint32(6, true)), ixfe)); break;
      case 0x00bd: {
        const derniere = v.getUint16(d.length - 2, true);
        for (let col = c, p = 4; col <= derniere && p + 6 <= d.length - 2; col++, p += 6) grille.poser(l, col, nombre(rk(v.getUint32(p + 2, true)), v.getUint16(p, true)));
        break;
      }
      case 0x0205: if (d.length >= 8) grille.poser(l, c, d[7] ? (ERREURS[d[6]] ?? '#ERREUR') : d[6] ? 'VRAI' : 'FAUX'); break;
      case 0x0006: {
        if (d.length < 14) break;
        if (v.getUint16(12, true) !== 0xffff) { grille.poser(l, c, nombre(v.getFloat64(6, true), ixfe)); break; }
        const genre = d[6];
        if (genre === 0) formuleTexte = [l, c]; // le texte suit dans l'enregistrement STRING
        else if (genre === 1) grille.poser(l, c, d[8] ? 'VRAI' : 'FAUX');
        else if (genre === 2) grille.poser(l, c, ERREURS[d[8]] ?? '#ERREUR');
        break;
      }
    }
  }
  return { feuilles };
}

export async function lireClasseurXls(tampon: ArrayBuffer): Promise<Classeur> {
  if (tampon.byteLength > LIMITES.archive) throw new ApercuImpossible('Classeur trop volumineux pour l’aperçu : téléchargez-le.');
  const flux = lireConteneurOle(tampon);
  if (flux.has('EncryptedPackage')) throw new ApercuImpossible('Fichier Office protégé par un mot de passe : pas d’aperçu, téléchargez-le.');
  const w = flux.get('Workbook');
  if (!w) {
    if (flux.has('Book')) throw new ApercuImpossible('Classeur Excel 95 ou plus ancien : pas d’aperçu, téléchargez-le.');
    throw new ApercuImpossible('Ce fichier n’est pas un classeur Excel 97-2003 (.xls).');
  }
  const c = lireBiff8(w);
  if (!c.feuilles.length) throw new ApercuImpossible('Aucune feuille de données à afficher dans ce classeur.');
  return c;
}
