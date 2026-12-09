// Modifier Word et Excel dans Phoenix (R-07, E-182), étape 2 : l'API des sessions d'édition en mode simulation,
// de bout en bout sur la base réelle. Chaque règle est décidée par la base ; ce test prouve que l'API la relaie :
//  1. un PDF ne se modifie pas en ligne ; un document Confidentiel s'ouvre dans l'éditeur intégré (choisi par la base) ;
//  2. une seule session par document ; pas de dépôt à côté pendant la session ;
//  3. figer : fichier modifié exigé en simulation, même format, contenu changé ; la révision créée devient la
//     révision en vigueur et passe l'antivirus comme tout dépôt ; on peut alors repartir d'elle ;
//  4. un document Secret s'ouvre aussi dans l'éditeur intégré ; abandonner la session d'une autre personne exige un motif.
// Les fichiers passent par le vrai service de traitement (antivirus de développement), sur le stockage de ce test :
// aucun travail ne reste dans la file pour les tests suivants (le service s'arrête au premier travail en échec).
// Prérequis : code compilé, base de test amorcée, DATABASE_URL et TRAITEMENT_DATABASE_URL, Python avec
// services/traitement/requirements.txt (PHOENIX_PYTHON, sinon services/traitement/.venv, sinon python3).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { docx, pdf, xlsx } from './outils.mjs';

const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const RACINE = resolve(BACKEND, '..');
const PORT = 3312;
const API = `http://127.0.0.1:${PORT}/api`;
const STOCKAGE = mkdtempSync(join(tmpdir(), 'phoenix-edition-'));
const commun = { STORAGE_MODE: 'local', STORAGE_DIR: STOCKAGE };
let serveur;
const jetons = {};
const comptes = {};
let projet;
const docs = {};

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

function formulaire(champs, fichier) {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) f.append(k, String(v));
  if (fichier) f.append('fichier', new Blob([fichier.contenu]), fichier.nom);
  return f;
}

/** Un passage du service de traitement Python sur le stockage de ce test (antivirus de développement). */
function lancerTraitement() {
  const venv = resolve(RACINE, 'services/traitement/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const python = process.env.PHOENIX_PYTHON ?? (existsSync(venv) ? venv : 'python3');
  const r = spawnSync(python, [resolve(RACINE, 'services/traitement/phoenix_traitement.py'), '--une-fois'], {
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, ...commun, PHOENIX_ENV: 'DEV', ANTIVIRUS_MODE: 'dev-controles-locaux', CLAMAV_HOST: '', NODE_ENV: 'test', PYTHONIOENCODING: 'utf-8' },
  });
  assert.equal(r.status, 0, `service de traitement en échec : ${r.stderr}`);
}

// Fichiers Word et Excel fictifs, sans macros ; contenu unique à chaque appel
const word = (texte) => ({ nom: 'specification.docx', contenu: docx(texte) });
const excel = (texte) => ({ nom: 'note.xlsx', contenu: xlsx(texte) });

const fiche = async (cle) => (await appel('GET', `/interne/documents/${docs[cle].document_id}`, jetons.ing)).corps;

before(async () => {
  assert.ok(process.env.TRAITEMENT_DATABASE_URL, 'TRAITEMENT_DATABASE_URL (compte du service de traitement)');
  serveur = spawn(process.execPath, ['dist/main.js'], {
    cwd: BACKEND,
    stdio: 'ignore',
    env: {
      ...process.env, ...commun, NODE_ENV: 'test', ESPACE: 'interne', PORT: String(PORT), AUTH_MODE: 'dev', DEV_JWT_SECRET: 'f'.repeat(40),
      LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(40), LIEN_MODE: 'api',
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
  for (const cle of ['pm', 'ing']) {
    const h = await appel('PUT', `/interne/admin/utilisateurs/${comptes[cle]}/habilitation`, jetons.adm, { niveau: 'SECRET', motif: 'Test de l’édition en ligne (E-182)' });
    assert.equal(h.statut, 200, JSON.stringify(h.corps));
  }
  const p = await appel('POST', '/interne/projets', jetons.pm, { code_projet: `EDI-${Date.now()}`, nom: 'Projet de test de l’édition en ligne', classification: 'SECRET' });
  assert.equal(p.statut, 201, JSON.stringify(p.corps));
  projet = p.corps.projet_id;
  const a = await appel('POST', `/interne/admin/projets/${projet}/affectations`, jetons.adm, { utilisateur_id: comptes.ing, role_code: 'ING' });
  assert.equal(a.statut, 201, JSON.stringify(a.corps));

  const essais = {
    word: [{ classification: 'CONFIDENTIAL' }, word('Spécification A')],
    secret: [{ classification: 'SECRET' }, excel('Note Secret A')],
    pdf: [{ classification: 'CONFIDENTIAL' }, { nom: 'plan.pdf', contenu: pdf([['Plan fictif']]) }],
  };
  for (const [cle, [champs, fichier]] of Object.entries(essais)) {
    const r = await appel('POST', `/interne/projets/${projet}/documents`, jetons.ing,
      formulaire({ titre: `Essai ${cle}`, famille: 'AUTRE', indice_revision: 'A', ...champs }, fichier));
    assert.equal(r.statut, 201, `${cle} : ${JSON.stringify(r.corps)}`);
    docs[cle] = { ...r.corps, contenu: fichier.contenu };
  }
  lancerTraitement();
  for (const cle of Object.keys(essais)) assert.equal((await fiche(cle)).revisions[0].statut_antivirus, 'SAIN', `${cle} déclaré sain par l’antivirus`);
});

// Un test en échec ne doit pas laisser de travail dans la file : le service s'arrêterait dessus dans les tests suivants
after(() => {
  try { lancerTraitement(); } finally { serveur?.kill(); }
});

test('1. un PDF ne se modifie pas en ligne ; un document Confidentiel s’ouvre dans l’éditeur intégré, choisi par la base', async () => {
  const refus = await appel('POST', `/interne/documents/${docs.pdf.document_id}/sessions-edition`, jetons.ing);
  assert.equal(refus.statut, 409);
  assert.match(refus.corps.message, /PDF/);

  const r = await appel('POST', `/interne/documents/${docs.word.document_id}/sessions-edition`, jetons.ing);
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  assert.equal(r.corps.editeur, 'INTEGRE');
  assert.equal(r.corps.mode, 'simulation');
  assert.equal(r.corps.fichier_joint_au_figement, true);
  assert.equal(r.corps.statut, 'OUVERTE');
  assert.equal(r.corps.reference_externe, `simulation:integre:session-${r.corps.session_id}`);
  assert.equal(r.corps.url_edition, null);
  assert.equal(Number(r.corps.ouverte_par), Number(comptes.ing));
  assert.equal(r.corps.indice_source, 'A');
  docs.word.session = r.corps.session_id;

  const f = await fiche('word');
  assert.equal(f.session_edition?.session_id, docs.word.session, 'la fiche du document montre la session ouverte');
  assert.ok(f.session_edition.ouverte_par_nom, 'nom de la personne pour le bandeau « en cours de modification par… »');
});

test('2. une seule session par document ; pas de révision déposée à côté pendant la session', async () => {
  const deux = await appel('POST', `/interne/documents/${docs.word.document_id}/sessions-edition`, jetons.pm);
  assert.equal(deux.statut, 409);
  const depot = await appel('POST', `/interne/documents/${docs.word.document_id}/revisions`, jetons.ing, formulaire({ indice_revision: 'X' }, word('à côté')));
  assert.equal(depot.statut, 409);
  assert.match(depot.corps.message, /en cours de modification en ligne/);
});

test('3. figer : fichier modifié exigé, même format, contenu changé ; la révision créée est en vigueur et passe l’antivirus', async () => {
  const chemin = `/interne/sessions-edition/${docs.word.session}/figer`;
  assert.equal((await appel('POST', chemin, jetons.ing, formulaire({ indice_revision: 'B' }))).statut, 400, 'sans fichier en simulation');
  const autreFormat = await appel('POST', chemin, jetons.ing, formulaire({ indice_revision: 'B' }, { nom: 'plan.pdf', contenu: pdf([['Autre']]) }));
  assert.equal(autreFormat.statut, 415);
  const pareil = await appel('POST', chemin, jetons.ing, formulaire({ indice_revision: 'B' }, { nom: 'specification.docx', contenu: docs.word.contenu }));
  assert.equal(pareil.statut, 409, `contenu identique : ${JSON.stringify(pareil.corps)}`);
  assert.match(pareil.corps.message, /Aucune modification/);

  const r = await appel('POST', chemin, jetons.ing, formulaire({ indice_revision: 'B', commentaire: 'tableau 3 corrigé' }, word('Spécification B')));
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  assert.equal(r.corps.session.statut, 'FIGEE');
  assert.equal(r.corps.session.indice_cree, 'B');
  assert.equal(r.corps.revision.statut_antivirus, 'EN_ATTENTE', 'la révision suit le dépôt habituel (quarantaine, antivirus)');

  let f = await fiche('word');
  const enVigueur = f.revisions.find((x) => x.en_vigueur);
  assert.equal(enVigueur.indice_revision, 'B');
  assert.match(enVigueur.commentaire, /Modifiée en ligne \(session n° \d+\) : tableau 3 corrigé/);
  assert.equal(f.session_edition, null, 'plus de bandeau après le figement');
  assert.equal((await appel('POST', chemin, jetons.ing, formulaire({ indice_revision: 'C' }, word('Spécification C')))).statut, 409, 'session close');

  // La révision B passe l'antivirus comme tout dépôt, puis devient à son tour le point de départ d'une modification
  lancerTraitement();
  f = await fiche('word');
  assert.equal(f.revisions.find((x) => x.en_vigueur).statut_antivirus, 'SAIN');
  const nouvelle = await appel('POST', `/interne/documents/${docs.word.document_id}/sessions-edition`, jetons.ing);
  assert.equal(nouvelle.statut, 201, JSON.stringify(nouvelle.corps));
  assert.equal(nouvelle.corps.indice_source, 'B');
  // Abandonner sa propre session : motif facultatif
  const abandon = await appel('POST', `/interne/sessions-edition/${nouvelle.corps.session_id}/abandon`, jetons.ing, {});
  assert.equal(abandon.statut, 201, JSON.stringify(abandon.corps));
  assert.equal(abandon.corps.statut, 'ABANDONNEE');
  assert.equal(abandon.corps.motif_abandon, null);
});

test('4. Secret : éditeur intégré ; abandonner la session d’une autre personne exige un motif', async () => {
  const r = await appel('POST', `/interne/documents/${docs.secret.document_id}/sessions-edition`, jetons.ing);
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  assert.equal(r.corps.editeur, 'INTEGRE');
  assert.match(r.corps.reference_externe, /^simulation:integre:/);
  const chemin = `/interne/sessions-edition/${r.corps.session_id}/abandon`;

  const sansMotif = await appel('POST', chemin, jetons.pm, {});
  assert.equal(sansMotif.statut, 409);
  assert.match(sansMotif.corps.message, /motif/i);
  const ok = await appel('POST', chemin, jetons.pm, { motif: 'Session restée ouverte pendant le congé de l’ingénieur' });
  assert.equal(ok.statut, 201, JSON.stringify(ok.corps));
  assert.equal(ok.corps.statut, 'ABANDONNEE');
  assert.equal(Number(ok.corps.fermee_par), Number(comptes.pm));
  assert.match(ok.corps.motif_abandon, /congé/);
  assert.equal((await appel('POST', chemin, jetons.ing, {})).statut, 409, 'session close : plus d’abandon');

  const l = await appel('GET', `/interne/documents/${docs.secret.document_id}/sessions-edition`, jetons.ing);
  assert.equal(l.statut, 200);
  assert.deepEqual(l.corps.sessions.map((s) => s.statut), ['ABANDONNEE']);
  assert.equal((await fiche('secret')).revisions.length, 1, 'rien n’est déposé à l’abandon');
});
