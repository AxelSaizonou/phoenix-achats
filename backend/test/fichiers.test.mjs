// Étape 2 de la MVP V1 : la chaîne complète d'un fichier, sur la base v1.6 réelle (R-DEV-10, 11, 17, 18 ; Cyber 3, 15).
// dépôt → quarantaine (« en analyse ») → service de traitement Python → verdict → téléchargement ou blocage.
//  1. un fichier en analyse ne se télécharge pas (409) ;
//  2. EICAR, PDF chiffré, Word et Excel avec macros sont rejetés, avec leur motif, et jamais téléchargeables ;
//  3. un PDF propre devient sain ; le fichier reçu a l'empreinte SHA-256 enregistrée ; le lien est en pièce jointe ;
//  4. un lien falsifié ou expiré est refusé ; chaque téléchargement est journalisé ;
//  5. un fichier trop gros (413) ou dont le contenu ne correspond pas au format (415) est refusé dès le dépôt.
// LIMITE : le service tourne en mode développement (ANTIVIRUS_MODE=dev-controles-locaux). Ce sont des contrôles
// de forme, PAS un antivirus ; la base enregistre le moteur « DEV-CONTROLES-LOCAUX (pas un antivirus) ».
// Ce test prouve la chaîne (rien ne s'ouvre avant un verdict favorable), pas la qualité du moteur.
// Prérequis : code compilé, base de test amorcée, DATABASE_URL et TRAITEMENT_DATABASE_URL, Python avec
// services/traitement/requirements.txt (PHOENIX_PYTHON, sinon services/traitement/.venv, sinon python3).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { pdf, pdfEicar } from './outils.mjs';

const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const RACINE = resolve(BACKEND, '..');
const PORT = 3311;
const API = `http://127.0.0.1:${PORT}/api`;
const STOCKAGE = mkdtempSync(join(tmpdir(), 'phoenix-fichiers-'));
const LIEN_SECONDES = 6;
const commun = { STORAGE_MODE: 'local', STORAGE_DIR: STOCKAGE, FICHIER_TAILLE_MAX_MO: '1' };
let serveur;
const jetons = {};
const comptes = {};
let projet;
const depots = {};

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** Archive ZIP « stockée » avec les entrées données (structure d'un .docx ou .xlsx). */
function zip(entrees) {
  const locaux = [], central = [];
  let offset = 0;
  for (const [nom, contenu] of Object.entries(entrees)) {
    const d = Buffer.from(contenu), n = Buffer.from(nom), crc = crc32(d) >>> 0;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(d.length, 18); l.writeUInt32LE(d.length, 22); l.writeUInt16LE(n.length, 26);
    locaux.push(l, n, d);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + d.length;
  }
  const taille = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10);
  fin.writeUInt32LE(taille, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locaux, ...central, fin]);
}

// Fichiers d'essai, tous fictifs et inoffensifs
const ESSAIS = {
  propre: { nom: 'offre-propre.pdf', contenu: pdf([['Offre fictive', 'Prix total : 1000 EUR']]) },
  eicar: { nom: 'eicar.pdf', contenu: pdfEicar(), motif: /EICAR/ },
  chiffre: { nom: 'chiffre.pdf', contenu: Buffer.concat([pdf([['Document protege']]), Buffer.from('trailer\n<< /Encrypt 9 0 R >>\n')]), motif: /chiffr/i },
  wordMacros: { nom: 'macros.docx', contenu: zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>', 'word/vbaProject.bin': 'Attribute VB_Name' }), motif: /macros/i },
  excelMacros: { nom: 'macros.xls', contenu: Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(504), Buffer.from('_VBA_PROJECT')]), motif: /macros/i },
};

async function appel(methode, chemin, jeton, corps) {
  const enTetes = jeton ? { Authorization: `Bearer ${jeton}` } : {};
  let body;
  if (corps instanceof FormData) body = corps;
  else if (corps) { enTetes['Content-Type'] = 'application/json'; body = JSON.stringify(corps); }
  const r = await fetch(API + chemin, { method: methode, headers: enTetes, body });
  const texte = await r.text();
  let json = texte;
  try { json = JSON.parse(texte); } catch {}
  return { statut: r.status, corps: json };
}

function formulaire(reference, { nom, contenu }) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ reference, titre: `Essai ${reference}`, famille: 'AUTRE', indice_revision: '0' })) f.append(k, v);
  f.append('fichier', new Blob([contenu]), nom);
  return f;
}

function lancerTraitement() {
  const venv = resolve(RACINE, 'services/traitement/.venv/bin/python');
  const python = process.env.PHOENIX_PYTHON ?? (existsSync(venv) ? venv : 'python3');
  const r = spawnSync(python, [resolve(RACINE, 'services/traitement/phoenix_traitement.py'), '--une-fois'], {
    encoding: 'utf8',
    timeout: 120000,
    env: {
      ...process.env,
      ...commun,
      PHOENIX_ENV: 'DEV',
      ANTIVIRUS_MODE: 'dev-controles-locaux',
      CLAMAV_HOST: '',
      NODE_ENV: 'test',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  assert.equal(r.status, 0, `service de traitement en échec : ${r.stderr}`);
  return r.stdout + r.stderr;
}

const revision = async (cle) => (await appel('GET', `/interne/documents/${depots[cle].document_id}`, jetons.ing)).corps.revisions[0];

before(async () => {
  assert.ok(process.env.TRAITEMENT_DATABASE_URL, 'TRAITEMENT_DATABASE_URL (compte phx_traitement_dev)');
  serveur = spawn(process.execPath, ['dist/main.js'], {
    cwd: BACKEND,
    stdio: 'ignore',
    env: {
      ...process.env,
      ...commun,
      NODE_ENV: 'test',
      ESPACE: 'interne',
      PORT: String(PORT),
      AUTH_MODE: 'dev',
      DEV_JWT_SECRET: 'f'.repeat(40),
      LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(40),
      LIEN_MODE: 'api',
      LIEN_DUREE_SECONDES: String(LIEN_SECONDES),
    },
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${API}/health`)).status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const liste = (await appel('GET', '/dev/comptes')).corps;
  for (const [cle, role] of [['pm', 'PM'], ['ing', 'ING'], ['adm', 'ADM']]) {
    const c = liste.find((x) => x.role === role);
    assert.ok(c, `compte ${role} (npm run amorcer -w backend)`);
    comptes[cle] = c.utilisateur_id;
    jetons[cle] = (await appel('POST', '/dev/connexion', null, { utilisateur_id: c.utilisateur_id })).corps.jeton;
  }
  const p = await appel('POST', '/interne/projets', jetons.pm, { code_projet: `FIC-${Date.now()}`, nom: 'Projet de test des fichiers' });
  assert.equal(p.statut, 201, JSON.stringify(p.corps));
  projet = p.corps.projet_id;
  const a = await appel('POST', `/interne/admin/projets/${projet}/affectations`, jetons.adm, { utilisateur_id: comptes.ing, role_code: 'ING' });
  assert.equal(a.statut, 201, JSON.stringify(a.corps));

  const S = Date.now();
  for (const [cle, f] of Object.entries(ESSAIS)) {
    const r = await appel('POST', `/interne/projets/${projet}/documents`, jetons.ing, formulaire(`BMI-FIC-${cle}-${S}`, f));
    assert.equal(r.statut, 201, `${cle} : ${JSON.stringify(r.corps)}`);
    depots[cle] = r.corps;
  }
});

after(() => serveur?.kill());

test('1. un fichier déposé reste en analyse et ne se télécharge pas (409)', async () => {
  for (const cle of Object.keys(ESSAIS)) {
    assert.equal((await revision(cle)).statut_antivirus, 'EN_ATTENTE', cle);
    const r = await appel('GET', `/interne/revisions/${depots[cle].revision_id}/fichier`, jetons.ing);
    assert.equal(r.statut, 409, cle);
    assert.match(r.corps.message, /analyse antivirus/);
  }
});

test('2. après le passage du service : fichiers piégés rejetés avec leur motif, jamais téléchargeables', async () => {
  const sortie = lancerTraitement();
  assert.match(sortie, /ANTIVIRUS/);
  for (const [cle, f] of Object.entries(ESSAIS)) {
    if (!f.motif) continue;
    const rv = await revision(cle);
    assert.equal(rv.statut_antivirus, 'REJETE', cle);
    const r = await appel('GET', `/interne/revisions/${depots[cle].revision_id}/fichier`, jetons.ing);
    assert.equal(r.statut, 409, cle);
    assert.match(r.corps.message, f.motif, `${cle} : motif dans le refus`);
  }
});

test('3. un PDF propre devient sain ; le fichier reçu a la même empreinte SHA-256, en pièce jointe', async () => {
  assert.equal((await revision('propre')).statut_antivirus, 'SAIN');
  const lien = await appel('GET', `/interne/revisions/${depots.propre.revision_id}/fichier`, jetons.ing);
  assert.equal(lien.statut, 200, JSON.stringify(lien.corps));
  assert.equal(lien.corps.empreinte_sha256, sha256(ESSAIS.propre.contenu));
  const r = await fetch(`http://127.0.0.1:${PORT}${lien.corps.url}`);
  assert.equal(r.status, 200);
  assert.equal(sha256(Buffer.from(await r.arrayBuffer())), sha256(ESSAIS.propre.contenu));
  assert.match(r.headers.get('content-disposition') ?? '', /^attachment/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  depots.lien = lien.corps.url;
});

test('4. un lien falsifié est refusé, un lien expiré aussi ; chaque téléchargement est journalisé', async () => {
  const [base, signature] = depots.lien.split('.');
  const faux = `${base}.${(signature[0] === 'A' ? 'B' : 'A') + signature.slice(1)}`;
  assert.equal((await fetch(`http://127.0.0.1:${PORT}${faux}`)).status, 404, 'signature modifiée');
  await new Promise((r) => setTimeout(r, (LIEN_SECONDES + 1) * 1000));
  assert.equal((await fetch(`http://127.0.0.1:${PORT}${depots.lien}`)).status, 404, 'lien expiré');
  const j = await appel('GET', `/interne/projets/${projet}/journal?jours=1&limite=1000`, jetons.pm);
  assert.equal(j.statut, 200, JSON.stringify(j.corps));
  assert.ok(
    j.corps.evenements.some((e) => e.action === 'TELECHARGEMENT' && String(e.objet_id) === String(depots.propre.revision_id) && Number(e.utilisateur_id) === comptes.ing),
    'ligne TELECHARGEMENT au nom de l’ING',
  );
});

test('5. refus dès le dépôt : fichier trop gros (413), contenu différent du format annoncé (415)', async () => {
  const gros = { nom: 'gros.pdf', contenu: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1024 * 1024 + 10)]) };
  assert.equal((await appel('POST', `/interne/projets/${projet}/documents`, jetons.ing, formulaire(`BMI-FIC-gros-${Date.now()}`, gros))).statut, 413);
  for (const f of [
    { nom: 'facture.pdf', contenu: Buffer.from('MZ\x90\x00 programme Windows') },
    { nom: 'offre.docx', contenu: pdf([['PDF deguise']]) },
    { nom: 'page.html', contenu: Buffer.from('<html><script>alert(1)</script></html>') },
  ]) {
    const r = await appel('POST', `/interne/projets/${projet}/documents`, jetons.ing, formulaire(`BMI-FIC-faux-${Date.now()}`, f));
    assert.equal(r.statut, 415, `${f.nom} → ${r.statut}`);
  }
});
