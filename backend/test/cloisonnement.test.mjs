// Étape 3 de la MVP V1 (parcours interne) : droits par projet et plafond de classification, sur la base réelle.
// docs/securite.md (partie « Étape 3 : parcours interne »). Le parcours de bout en bout couvre déjà l'affectation,
// l'ADM sans contenu, le budget et les montants masqués au SAV ; ce test couvre ce qui manquait : la classification.
//  1. un PM habilité CONFIDENTIAL ne voit, n'ouvre, ne télécharge ni n'exporte un document SECRET ; l'ING et le PM
//     sans habilitation plus basse (plafond du rôle SECRET pour les deux, E-181, base v1.38) oui ;
//  2. le PM habilité CONFIDENTIAL ne peut ni déclasser un document SECRET, ni classer un document au-delà de son habilitation ;
//  3. le SAV (plafond CONFIDENTIAL, documents validés seulement) n'ouvre pas un document SECRET ;
//  4. un compte non affecté au projet ne lit aucun de ses documents, quel que soit son rôle.
// Prérequis : code compilé, base de test amorcée (npm run amorcer -w backend), DATABASE_URL, TRAITEMENT_DATABASE_URL.
// Ce test dépose des documents : il laisse la file de travaux vide en sortant (voir after), sinon le service de
// traitement s'arrêterait sur ses fichiers et fichiers.test.mjs, lancé après lui (ordre alphabétique), échouerait.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formulaire, pdf } from './outils.mjs';

const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const RACINE = resolve(BACKEND, '..');
const STOCKAGE = mkdtempSync(join(tmpdir(), 'phoenix-cloisonnement-'));
const PORT = 3303;
const API = `http://127.0.0.1:${PORT}/api`;
const S = Date.now().toString(36);
const TITRE_SECRET = `Plan de reprise confidentiel MARSA ${S}`;
const FICHIER_SECRET = `annexe-secrete-${S}.pdf`;
let serveur;
const jetons = {};
const comptes = {};
const etat = {};

async function appel(methode, chemin, jeton, corps) {
  const enTetes = jeton ? { Authorization: `Bearer ${jeton}` } : {};
  let body;
  if (corps instanceof FormData) body = corps;
  else if (corps !== undefined) { enTetes['Content-Type'] = 'application/json'; body = JSON.stringify(corps); }
  const r = await fetch(API + chemin, { method: methode, headers: enTetes, body });
  const brut = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(brut.toString('utf8')); } catch {}
  return { statut: r.status, corps: json, brut };
}

async function ok(methode, chemin, jeton, corps) {
  const r = await appel(methode, chemin, jeton, corps);
  assert.ok(r.statut < 300, `${methode} ${chemin} : ${r.statut} ${JSON.stringify(r.corps)}`);
  return r.corps;
}

const deposer = (projet, jeton, titre, classification, nomFichier, packageId) =>
  ok('POST', `/interne/projets/${projet}/documents`, jeton,
    formulaire({ titre, famille: 'SPEC', classification, indice_revision: 'A', package_id: packageId }, { nom: nomFichier, contenu: pdf([[titre]]) }));

before(async () => {
  serveur = spawn(process.execPath, ['dist/main.js'], {
    cwd: BACKEND,
    stdio: 'ignore',
    env: {
      ...process.env, NODE_ENV: 'test', ESPACE: 'interne', PORT: String(PORT), AUTH_MODE: 'dev', STORAGE_MODE: 'local', STORAGE_DIR: STOCKAGE,
      DEV_JWT_SECRET: 'c'.repeat(40), LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(40),
    },
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${API}/health`)).status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const liste = (await appel('GET', '/dev/comptes')).corps;
  assert.ok(Array.isArray(liste), 'comptes de développement (npm run amorcer -w backend)');
  const parRole = (role) => liste.filter((c) => c.role === role);
  const choix = { pm: parRole('PM')[0], pm2: parRole('PM')[1], ing: parRole('ING')[0], ingHors: parRole('ING')[1], sav: parRole('SAV')[0], adm: parRole('ADM')[0] };
  for (const [cle, c] of Object.entries(choix)) {
    assert.ok(c, `compte ${cle} présent dans l'amorçage`);
    comptes[cle] = c.utilisateur_id;
    jetons[cle] = (await ok('POST', '/dev/connexion', null, { utilisateur_id: c.utilisateur_id })).jeton;
  }

  // Projet P (CONFIDENTIAL) : PM, ING et SAV affectés ; un package ; un document CONFIDENTIAL et un SECRET (déposé par l'ING).
  etat.p = (await ok('POST', '/interne/projets', jetons.pm, { nom: `Cloisonnement ${S}` })).projet_id;
  for (const [cle, role] of [['ing', 'ING'], ['sav', 'SAV']]) {
    await ok('POST', `/interne/admin/projets/${etat.p}/affectations`, jetons.adm, { utilisateur_id: comptes[cle], role_code: role });
  }
  etat.pk = (await ok('POST', `/interne/projets/${etat.p}/packages`, jetons.pm, { type_package: 'MOT', nom: 'Moteurs' })).package_id;
  etat.conf = await deposer(etat.p, jetons.ing, `Spécification moteurs ${S}`, 'CONFIDENTIAL', `spec-${S}.pdf`, etat.pk);
  // v1.38 · E-181 : le PM a le plafond de l'ING (SECRET) ; un second PM, habilité CONFIDENTIAL par l'ADM (E-146) et affecté
  // au projet P, sert de témoin : c'est son habilitation, et non son rôle, qui lui ferme le Secret.
  const pmConf = await ok('POST', '/interne/admin/utilisateurs', jetons.adm, { email: `pm-conf-${S}@essai.test`, nom: `PM habilité Confidentiel ${S}`, role_defaut: 'PM' });
  comptes.pmConf = pmConf.utilisateur_id;
  await ok('PUT', `/interne/admin/utilisateurs/${comptes.pmConf}/habilitation`, jetons.adm, { niveau: 'CONFIDENTIAL', motif: 'PM non habilité Secret pour l’essai' });
  await ok('POST', `/interne/admin/projets/${etat.p}/affectations`, jetons.adm, { utilisateur_id: comptes.pmConf, role_code: 'PM' });
  jetons.pmConf = (await ok('POST', '/dev/connexion', null, { utilisateur_id: comptes.pmConf })).jeton;
  etat.secret = await deposer(etat.p, jetons.ing, TITRE_SECRET, 'SECRET', FICHIER_SECRET, etat.pk);

  // Projet Q d'un autre PM, où personne d'autre n'est affecté.
  etat.q = (await ok('POST', '/interne/projets', jetons.pm2, { nom: `Autre projet ${S}` })).projet_id;
  etat.docQ = await deposer(etat.q, jetons.pm2, `Document du projet Q ${S}`, 'CONFIDENTIAL', `q-${S}.pdf`);
});

// Vide la file : le service de traitement analyse une fois les fichiers déposés ici (même dossier de stockage).
after(() => {
  serveur?.kill();
  assert.ok(process.env.TRAITEMENT_DATABASE_URL, 'TRAITEMENT_DATABASE_URL (compte phx_traitement_dev) pour vider la file de travaux');
  const venv = resolve(RACINE, 'services/traitement/.venv/bin/python');
  const python = process.env.PHOENIX_PYTHON ?? (existsSync(venv) ? venv : 'python3');
  const r = spawnSync(python, [resolve(RACINE, 'services/traitement/phoenix_traitement.py'), '--une-fois'], {
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, STORAGE_MODE: 'local', STORAGE_DIR: STOCKAGE, PHOENIX_ENV: 'DEV', ANTIVIRUS_MODE: 'dev-controles-locaux', CLAMAV_HOST: '', NODE_ENV: 'test', PYTHONIOENCODING: 'utf-8' },
  });
  assert.equal(r.status, 0, `service de traitement en échec : ${r.stderr}`);
  assert.ok(!/EN_ATTENTE|EN_ERREUR/.test(r.stderr), `file non vidée : ${r.stderr}`);
});

// v1.24 · R-DEV-06 : un document au-dessus du niveau d'une personne n'existe pas pour elle (sécurité au niveau des lignes
// de la base) : l'API répond 404, sans même révéler qu'il existe ; un projet où elle n'est pas affectée reste en 403.
describe('1. Habilitation CONFIDENTIAL face à un document SECRET (le rôle PM a le plafond SECRET, E-181)', () => {
  test('témoin : l’ING et le PM sans habilitation plus basse (plafond SECRET) voient les deux documents', async () => {
    for (const cle of ['ing', 'pm']) {
      const docs = await ok('GET', `/interne/projets/${etat.p}/documents`, jetons[cle]);
      const ids = docs.map((d) => d.document_id);
      assert.ok(ids.includes(etat.conf.document_id) && ids.includes(etat.secret.document_id), cle);
    }
    assert.equal((await appel('GET', `/interne/documents/${etat.secret.document_id}`, jetons.pm)).statut, 200, 'pm : fiche du document SECRET');
  });

  test('liste : le PM habilité Confidentiel voit le document CONFIDENTIAL, pas le SECRET', async () => {
    const docs = await ok('GET', `/interne/projets/${etat.p}/documents`, jetons.pmConf);
    const ids = docs.map((d) => d.document_id);
    assert.ok(ids.includes(etat.conf.document_id), 'témoin : document de son niveau visible');
    assert.ok(!ids.includes(etat.secret.document_id), 'document SECRET absent de la liste');
  });

  test('fiche, fichier par révision et par référence  : introuvables pour le PM habilité Confidentiel (404, la base les masque, R-DEV-06)', async () => {
    assert.equal((await appel('GET', `/interne/documents/${etat.secret.document_id}`, jetons.pmConf)).statut, 404);
    assert.equal((await appel('GET', `/interne/revisions/${etat.secret.revision_id}/fichier`, jetons.pmConf)).statut, 404);
    assert.equal((await appel('GET', `/interne/projets/${etat.p}/documents/${encodeURIComponent(etat.secret.reference)}/revisions/A/fichier`, jetons.pmConf)).statut, 404);
  });

  test('export du package : rien du document SECRET pour le PM habilité Confidentiel (ni titre, ni référence, ni nom de fichier)', async () => {
    const pm = await appel('GET', `/interne/packages/${etat.pk}/export.zip`, jetons.pmConf);
    assert.equal(pm.statut, 200);
    const zipPm = pm.brut.toString('utf8');
    assert.ok(zipPm.includes(etat.conf.reference), 'témoin : le document CONFIDENTIAL est à l’inventaire');
    for (const fuite of [TITRE_SECRET, etat.secret.reference, FICHIER_SECRET]) {
      assert.ok(!zipPm.includes(fuite), `l’export du PM ne doit pas contenir « ${fuite} »`);
    }
    const ing = await appel('GET', `/interne/packages/${etat.pk}/export.zip`, jetons.ing);
    assert.ok(ing.brut.toString('utf8').includes(TITRE_SECRET), 'témoin : l’ING voit le document SECRET à l’inventaire');
  });

  // N42 : les compteurs de documents (projet, package) ne trahissent pas l'existence du document SECRET
  test('compteurs de documents : 1 pour le PM habilité Confidentiel, 2 pour le PM et l’ING (liste des projets, fiche projet, package)', async () => {
    for (const [cle, attendu] of [['pmConf', 1], ['pm', 2], ['ing', 2]]) {
      const projets = await ok('GET', '/interne/projets', jetons[cle]);
      assert.equal(projets.find((p) => p.projet_id === etat.p)?.nb_documents, attendu, `${cle} · liste des projets`);
      const fiche = await ok('GET', `/interne/projets/${etat.p}`, jetons[cle]);
      assert.equal(fiche.chiffres.documents, attendu, `${cle} · chiffres du projet`);
      assert.equal(fiche.packages.find((x) => x.package_id === etat.pk)?.nb_documents, attendu, `${cle} · packages du projet`);
      assert.equal((await ok('GET', `/interne/packages/${etat.pk}`, jetons[cle])).nb_documents, attendu, `${cle} · fiche du package`);
    }
  });
});

describe('2. Classification modifiée : le PM habilité Confidentiel ne contourne pas son habilitation', () => {
  test('le PM habilité Confidentiel ne peut pas déclasser un document SECRET en CONFIDENTIAL', async () => {
    const r = await appel('PATCH', `/interne/documents/${etat.secret.document_id}`, jetons.pmConf, { classification: 'CONFIDENTIAL' });
    assert.equal(r.statut, 404, JSON.stringify(r.corps));
    const docs = await ok('GET', `/interne/projets/${etat.p}/documents`, jetons.pmConf);
    assert.ok(!docs.some((d) => d.document_id === etat.secret.document_id), 'le document reste invisible au PM');
  });

  test('le PM habilité Confidentiel ne peut ni classer un document au-dessus de son habilitation, ni en déposer un', async () => {
    assert.equal((await appel('PATCH', `/interne/documents/${etat.conf.document_id}`, jetons.pmConf, { classification: 'SECRET' })).statut, 403);
    const r = await appel('POST', `/interne/projets/${etat.p}/documents`, jetons.pmConf,
      formulaire({ titre: 'Essai', famille: 'SPEC', classification: 'SECRET', indice_revision: 'A' }, { nom: 'e.pdf', contenu: pdf([['e']]) }));
    assert.equal(r.statut, 403);
  });

  // v1.38 · E-181 : le PM, responsable de tout le projet, a le plafond de l'ING
  test('le PM sans habilitation plus basse dépose un document SECRET et le lit (E-181)', async () => {
    const doc = await deposer(etat.p, jetons.pm, `Note Secret du PM ${S}`, 'SECRET', `note-pm-${S}.pdf`, etat.pk);
    assert.equal((await ok('GET', `/interne/documents/${doc.document_id}`, jetons.pm)).document.classification, 'SECRET');
    assert.equal((await appel('GET', `/interne/documents/${doc.document_id}`, jetons.pmConf)).statut, 404, 'témoin : invisible au PM habilité Confidentiel');
  });

  // v1.23 · E-146 : le niveau d'un document ne fait que monter (Secret ne redescend jamais à une version suivante)
  test('témoin : l’ING peut relever un document (CONFIDENTIAL → SECRET), jamais le baisser ; le PM peut renommer un document de son niveau', async () => {
    const autre = await deposer(etat.p, jetons.ing, `Note ${S}`, 'CONFIDENTIAL', `note-${S}.pdf`);
    assert.equal((await ok('PATCH', `/interne/documents/${autre.document_id}`, jetons.ing, { classification: 'SECRET' })).classification, 'SECRET');
    const baisse = await appel('PATCH', `/interne/documents/${autre.document_id}`, jetons.ing, { classification: 'CONFIDENTIAL' });
    assert.equal(baisse.statut, 409, 'niveau abaissé : refusé par la base');
    assert.equal((await ok('PATCH', `/interne/documents/${etat.conf.document_id}`, jetons.pmConf, { titre: `Spécification moteurs révisée ${S}` })).titre, `Spécification moteurs révisée ${S}`);
  });
});

describe('3. SAV : plafond CONFIDENTIAL et documents validés seulement', () => {
  // Un document SPEC est validé dès son dépôt (seules les datasheets suivent le circuit de validation) ;
  // la règle « document non validé invisible du SAV » est prouvée par parcours.e2e.test.mjs (étape 11).
  test('le SAV voit le document CONFIDENTIAL validé, jamais le SECRET ; pas d’export', async () => {
    const docs = await ok('GET', `/interne/projets/${etat.p}/documents`, jetons.sav);
    const ids = docs.map((d) => d.document_id);
    assert.ok(ids.includes(etat.conf.document_id), 'témoin : document validé de son niveau visible');
    assert.ok(!ids.includes(etat.secret.document_id), 'document SECRET absent de la liste');
    assert.equal((await appel('GET', `/interne/documents/${etat.secret.document_id}`, jetons.sav)).statut, 404);
    assert.equal((await appel('GET', `/interne/revisions/${etat.secret.revision_id}/fichier`, jetons.sav)).statut, 404);
    assert.equal((await appel('GET', `/interne/packages/${etat.pk}/export.zip`, jetons.sav)).statut, 403, 'pas d’export');
  });
});

describe('4. Affectation : rien hors de ses projets', () => {
  test('PM, ING non affectés et ADM : 403 sur la liste, documents introuvables (404) du projet Q', async () => {
    for (const cle of ['pm', 'ingHors', 'adm']) {
      assert.equal((await appel('GET', `/interne/projets/${etat.q}/documents`, jetons[cle])).statut, 403, `${cle} : liste`);
      assert.equal((await appel('GET', `/interne/documents/${etat.docQ.document_id}`, jetons[cle])).statut, 404, `${cle} : fiche`);
      assert.equal((await appel('GET', `/interne/revisions/${etat.docQ.revision_id}/fichier`, jetons[cle])).statut, 404, `${cle} : fichier`);
    }
  });

  test('témoin : le PM du projet Q y lit son document', async () => {
    assert.equal((await appel('GET', `/interne/documents/${etat.docQ.document_id}`, jetons.pm2)).statut, 200);
  });
});

// v1.23 · E-146 : habilitation par personne, fixée par l'ADM ; elle s'ajoute au plafond du rôle (les deux doivent couvrir le niveau)
describe('5. Habilitation par personne (E-146)', () => {
  test('le PM ne fixe pas d’habilitation ; l’ADM la fixe, avec un motif', async () => {
    assert.equal((await appel('PUT', `/interne/admin/utilisateurs/${comptes.ing}/habilitation`, jetons.pm, { niveau: 'CONFIDENTIAL', motif: 'Essai du PM' })).statut, 403);
    const h = await ok('PUT', `/interne/admin/utilisateurs/${comptes.ing}/habilitation`, jetons.adm, { niveau: 'CONFIDENTIAL', motif: 'Habilitation limitée pour l’essai' });
    assert.equal(h.niveau, 'CONFIDENTIAL');
  });

  test('un ING habilité Confidentiel ne voit plus le document Secret, ni ne le télécharge, ni n’en dépose', async () => {
    const ids = (await ok('GET', `/interne/projets/${etat.p}/documents`, jetons.ing)).map((d) => d.document_id);
    assert.ok(ids.includes(etat.conf.document_id), 'témoin : le document Confidentiel reste visible');
    assert.ok(!ids.includes(etat.secret.document_id), 'document Secret absent de la liste');
    assert.equal((await appel('GET', `/interne/documents/${etat.secret.document_id}`, jetons.ing)).statut, 404);
    const depot = await appel('POST', `/interne/projets/${etat.p}/documents`, jetons.ing,
      formulaire({ titre: 'Essai Secret', famille: 'SPEC', classification: 'SECRET', indice_revision: 'A' }, { nom: 'h.pdf', contenu: pdf([['h']]) }));
    assert.equal(depot.statut, 403);
  });

  test('habilitation abaissée sous le niveau d’un projet où la personne est affectée : refusée par la base', async () => {
    assert.equal((await appel('PUT', `/interne/admin/utilisateurs/${comptes.ing}/habilitation`, jetons.adm, { niveau: 'RESTRICTED', motif: 'Essai sous le projet' })).statut, 409);
  });

  test('habilitation relevée : l’ING revoit le document Secret ; elle apparaît dans la liste des comptes', async () => {
    await ok('PUT', `/interne/admin/utilisateurs/${comptes.ing}/habilitation`, jetons.adm, { niveau: 'SECRET', motif: 'Fin de l’essai, habilitation Secret' });
    const ids = (await ok('GET', `/interne/projets/${etat.p}/documents`, jetons.ing)).map((d) => d.document_id);
    assert.ok(ids.includes(etat.secret.document_id));
    const liste = await ok('GET', '/interne/admin/utilisateurs?type=internes', jetons.adm);
    assert.equal(liste.find((c) => c.utilisateur_id === comptes.ing).habilitation, 'SECRET');
  });
});
