// Aperçu d'un dessin AutoCAD (.dwg) : la VIGNETTE que le logiciel de CAO enregistre dans le fichier, pas le dessin complet.
// Pourquoi : dessiner un DWG demande une bibliothèque lourde (LibreDWG, sous licence GPL, ou le SDK payant de l'ODA) ;
// la vignette suffit à reconnaître le plan avant de le télécharger, et se lit sans rien installer.
// Format (spécification ouverte de l'ODA, « Open Design Specification for .dwg files ») :
//  - octets 0 à 5 : version (AC1015 = AutoCAD 2000 ... AC1032 = 2018 et suivants) ;
//  - octet 0x0D : adresse de la zone d'image (en clair, même dans les versions 2004+ dont la suite de l'en-tête est chiffrée) ;
//  - zone d'image : sentinelle de 16 octets, taille, nombre d'entrées, puis pour chaque entrée : code (1 en-tête,
//    2 BMP sans en-tête de fichier, 3 WMF, 6 PNG), adresse et taille.
// Le BMP est un « DIB » : on lui reconstruit l'en-tête de fichier de 14 octets pour que le navigateur l'affiche.
import { ApercuImpossible } from './xlsx';

const SENTINELLE = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];
const VERSIONS: Record<string, string> = {
  AC1012: 'AutoCAD R13', AC1014: 'AutoCAD R14', AC1015: 'AutoCAD 2000 à 2002', AC1018: 'AutoCAD 2004 à 2006',
  AC1021: 'AutoCAD 2007 à 2009', AC1024: 'AutoCAD 2010 à 2012', AC1027: 'AutoCAD 2013 à 2017', AC1032: 'AutoCAD 2018 et suivants',
};
export const LIMITE_DWG = 50 * 1024 * 1024;

export type Vignette = { type: 'png' | 'bmp'; octets: Uint8Array<ArrayBuffer> };
export type Dessin = { version: string; libelle: string; vignette: Vignette | null };

/** En-tête de fichier BMP (14 octets) devant un DIB : taille totale et début des pixels (après en-tête et palette). */
export function bmpDepuisDib(dib: Uint8Array): Uint8Array<ArrayBuffer> {
  if (dib.length < 40) throw new ApercuImpossible('Vignette du dessin abîmée.');
  const v = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
  const tailleEntete = v.getUint32(0, true);
  const bits = v.getUint16(14, true);
  const couleurs = tailleEntete >= 36 ? v.getUint32(32, true) : 0;
  const palette = (couleurs || (bits <= 8 ? 1 << bits : 0)) * 4;
  const r = new Uint8Array(14 + dib.length);
  const w = new DataView(r.buffer);
  r[0] = 0x42; r[1] = 0x4d; // « BM »
  w.setUint32(2, r.length, true);
  w.setUint32(10, 14 + tailleEntete + palette, true);
  r.set(dib, 14);
  return r;
}

export function lireDessin(tampon: ArrayBuffer): Dessin {
  if (tampon.byteLength > LIMITE_DWG) throw new ApercuImpossible('Dessin trop volumineux pour l’aperçu : téléchargez-le.');
  const o = new Uint8Array(tampon);
  if (o.length < 0x11) throw new ApercuImpossible('Ce fichier n’est pas un dessin DWG lisible.');
  const version = String.fromCharCode(...o.subarray(0, 6));
  if (!/^AC10\d\d$/.test(version)) throw new ApercuImpossible('Ce fichier n’est pas un dessin DWG lisible.');
  const libelle = VERSIONS[version] ?? `version ${version} (ancienne ou inconnue)`;
  const v = new DataView(tampon);
  const adresse = v.getUint32(0x0d, true);
  if (!adresse || adresse + 16 + 5 > o.length || SENTINELLE.some((b, i) => o[adresse + i] !== b)) return { version, libelle, vignette: null };
  let p = adresse + 16 + 4; // sentinelle, puis taille globale
  const nb = o[p++];
  let bmp: Vignette | null = null, png: Vignette | null = null;
  for (let i = 0; i < nb && p + 9 <= o.length; i++, p += 9) {
    const code = o[p], debut = v.getUint32(p + 1, true), taille = v.getUint32(p + 5, true);
    if (!taille || debut + taille > o.length) continue;
    const morceau = o.slice(debut, debut + taille);
    if (code === 6 && morceau[0] === 0x89 && morceau[1] === 0x50) png = { type: 'png', octets: morceau };
    else if (code === 2) { try { bmp = { type: 'bmp', octets: bmpDepuisDib(morceau) }; } catch { /* vignette BMP abîmée : on essaie le PNG */ } }
  }
  return { version, libelle, vignette: png ?? bmp };
}
