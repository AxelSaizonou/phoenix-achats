// Outils des tests de bout en bout : appels HTTP à l'API réelle, fichiers d'essai fictifs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const ici = dirname(fileURLToPath(import.meta.url));
export const RACINE = resolve(ici, '../..');
export const API = process.env.PHOENIX_API_URL ?? 'http://127.0.0.1:3000/api';
// E-127 : avec PHOENIX_API_FOURNISSEUR_URL, les appels /fournisseur/ passent par l'API fournisseur, connectée avec
// son propre rôle de base (phoenix_api_fournisseur) : le parcours prouve alors qu'elle suffit au portail fournisseur.
export const API_FOURNISSEUR = process.env.PHOENIX_API_FOURNISSEUR_URL ?? API;

export class Echec extends Error {
  constructor(statut, corps) {
    super(`${statut} ${corps?.message ?? ''}`);
    this.statut = statut;
    this.corps = corps;
  }
}

export async function appel(methode, chemin, jeton, corps, autres = {}) {
  const enTetes = { ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...autres };
  let body;
  if (corps instanceof FormData) body = corps;
  else if (corps !== undefined) {
    enTetes['Content-Type'] = 'application/json';
    body = JSON.stringify(corps);
  }
  const base = chemin.startsWith('/fournisseur/') ? API_FOURNISSEUR : API;
  const envoyer = () => fetch(base + chemin, { method: methode, headers: enTetes, body });
  // Connexion fermée par l'API pendant une attente du service de traitement : la requête n'est pas partie.
  const r = await envoyer().catch((e) => {
    if (['UND_ERR_SOCKET', 'ECONNRESET'].includes(e?.cause?.code)) return envoyer();
    throw e;
  });
  const texte = await r.text();
  let json = null;
  try { json = JSON.parse(texte); } catch { json = texte; }
  if (!r.ok) throw new Echec(r.status, json);
  return json;
}

/** Statut HTTP d'un appel qui doit échouer (renvoie le statut et le message). */
export async function refus(methode, chemin, jeton, corps) {
  try {
    await appel(methode, chemin, jeton, corps);
  } catch (e) {
    if (e instanceof Echec) return { statut: e.statut, message: e.corps?.message ?? '' };
    throw e;
  }
  return { statut: 200, message: 'accepté' };
}

export async function connexion(email) {
  const comptes = await appel('GET', '/dev/comptes');
  const c = comptes.find((x) => x.email === email) ?? comptes.find((x) => `${x.prenom ?? ''} ${x.nom}`.trim() === email);
  if (!c) throw new Error('compte introuvable : ' + email);
  return (await appel('POST', '/dev/connexion', null, { utilisateur_id: c.utilisateur_id })).jeton;
}

export function formulaire(champs, fichier) {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) if (v !== undefined) f.append(k, String(v));
  if (fichier) f.append('fichier', new Blob([fichier.contenu]), fichier.nom);
  return f;
}

/** PDF minimal valide dont le texte est lisible par pypdf (une page par élément). */
export function pdf(pages) {
  const objets = [];
  const kids = pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ');
  objets.push('<< /Type /Catalog /Pages 2 0 R >>');
  objets.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((lignes, i) => {
    const flux = 'BT /F1 11 Tf 50 780 Td 14 TL ' + lignes.map((l) => `(${l.replace(/[\\()]/g, (c) => '\\' + c)}) '`).join(' ') + ' ET';
    objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R >> >> >>`);
    objets.push(`<< /Length ${Buffer.byteLength(flux, 'latin1')} >>\nstream\n${flux}\nendstream`);
  });
  objets.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  let sortie = '%PDF-1.4\n';
  const positions = [];
  objets.forEach((o, i) => {
    positions.push(Buffer.byteLength(sortie, 'latin1'));
    sortie += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(sortie, 'latin1');
  sortie += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` + positions.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('');
  sortie += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(sortie, 'latin1');
}

/** Archive ZIP « stockée » valide (structure d'un .xlsx minimal). */
export function xlsx(texte = 'Datasheet') {
  return archiveOffice({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook><!-- ${texte} ${Date.now()} --></workbook>`,
  });
}

/** Archive ZIP « stockée » valide (structure d'un .docx minimal, sans macros). */
export function docx(texte = 'Document') {
  return archiveOffice({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document><!-- ${texte} ${Date.now()} --></w:document>`,
  });
}

function archiveOffice(fichiers) {
  const locaux = [];
  const central = [];
  let offset = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const donnees = Buffer.from(contenu, 'utf8');
    const n = Buffer.from(nom, 'utf8');
    const crc = crc32(donnees) >>> 0;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(donnees.length, 18); l.writeUInt32LE(donnees.length, 22); l.writeUInt16LE(n.length, 26);
    locaux.push(l, n, donnees);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(donnees.length, 20); c.writeUInt32LE(donnees.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + donnees.length;
  }
  const taille = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10);
  fin.writeUInt32LE(taille, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locaux, ...central, fin]);
}

/** Fichier de test antivirus standard EICAR (inoffensif), enveloppé dans un PDF pour passer le contrôle de type de l'API. */
export function pdfEicar() {
  return Buffer.concat([pdf([['Essai EICAR']]), Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*', 'latin1')]);
}

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** Un passage du service de traitement Python (antivirus puis extraction). */
// Sans Python sur le poste : le service Docker « traitement » vide la file, on attend qu'il ait fini.
function attendreServiceDocker() {
  for (let i = 0; i < 120; i++) {
    const r = spawnSync('docker', ['compose', 'exec', '-T', 'database', 'psql', '-U', 'postgres', '-d', 'phoenix', '-Atc',
      "SELECT count(*) FROM phoenix.travail WHERE statut IN ('EN_ATTENTE','EN_COURS') AND type_travail IN ('ANTIVIRUS','EXTRACTION_OFFRE')"], { cwd: RACINE, encoding: 'utf8' });
    if (r.status !== 0) throw new Error('lecture de la file de travaux impossible : ' + r.stderr);
    if (r.stdout.trim() === '0') return 'file de travaux vide';
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  }
  throw new Error('service de traitement Docker : la file ne se vide pas (docker compose logs traitement)');
}

export function traitement() {
  if (process.env.PHOENIX_TRAITEMENT === 'docker') return attendreServiceDocker();
  const py = resolve(RACINE, 'services/traitement/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!existsSync(py)) throw new Error('environnement Python absent : voir services/traitement/README.md');
  const r = spawnSync(py, [resolve(RACINE, 'services/traitement/phoenix_traitement.py'), '--une-fois'], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, timeout: 120000 });
  if (r.status !== 0) throw new Error('service de traitement en échec : ' + r.stderr);
  return r.stdout + r.stderr;
}
