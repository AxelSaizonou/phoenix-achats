// Journal des lectures (R-DEV-03, R-DEV-04, US-24, US-26) : la base journalise seule les écritures ;
// les lectures sensibles doivent être tracées par l'API. Ce test vérifie, sur la base v1.6 réelle :
//  1. une consultation par le SAV laisse une ligne CONSULTATION, au nom du SAV ;
//  2. une consultation par le PM n'en laisse pas (seules les lectures sensibles sont tracées) ;
//  3. un export du journal laisse une ligne EXPORT ;
//  4. le journal ne contient aucune adresse e-mail (pseudonymisation, R-DEV-04) ;
//  5. seuls le PM du projet et l'ADM lisent le journal (US-26), avec des filtres par type d'action, projet et personne ;
//  6. chaque route sensible laisse sa trace : consultation SAV d'un composant et d'un document, export d'un package et d'une RFQ (C30, E-122).
// Les téléchargements, aussi journalisés, demandent un fichier passé à l'antivirus : ils restent couverts
// par le test de bout en bout (parcours.e2e.test.mjs).
// Prérequis : code compilé, base de test amorcée (npm run amorcer -w backend), DATABASE_URL.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formulaire, pdf } from './outils.mjs';

const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const PORT = 3301;
const API = `http://127.0.0.1:${PORT}/api`;
let serveur;
const jetons = {};
const comptes = {};
let projet;
const objets = {};

async function appel(methode, chemin, jeton, corps) {
  const r = await fetch(API + chemin, {
    method: methode,
    headers: { ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...(corps && !(corps instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: corps instanceof FormData ? corps : corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await r.text();
  let json = texte;
  try { json = JSON.parse(texte); } catch {}
  return { statut: r.status, corps: json };
}

const evenements = async () => {
  const r = await appel('GET', `/interne/projets/${projet}/journal?jours=1&limite=1000`, jetons.pm);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps.evenements;
};

before(async () => {
  serveur = spawn(process.execPath, ['dist/main.js'], {
    cwd: BACKEND,
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      ESPACE: 'interne',
      PORT: String(PORT),
      AUTH_MODE: 'dev', // connexion simulée : comptes de l'amorçage, sans annuaire Entra
      DEV_JWT_SECRET: 'j'.repeat(40),
      LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(40),
    },
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${API}/health`)).status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }

  const liste = (await appel('GET', '/dev/comptes')).corps;
  assert.ok(Array.isArray(liste), 'comptes de développement (npm run amorcer -w backend)');
  // Un compte actif par rôle, parmi ceux de l'amorçage (connexion simulée, AUTH_MODE=dev).
  const choisir = (role) => liste.find((c) => c.role === role);
  for (const [cle, role] of [['pm', 'PM'], ['sav', 'SAV'], ['ing', 'ING'], ['adm', 'ADM']]) {
    const c = choisir(role);
    assert.ok(c, `compte ${role} présent`);
    comptes[cle] = c.utilisateur_id;
    const r = await appel('POST', '/dev/connexion', null, { utilisateur_id: c.utilisateur_id });
    assert.equal(r.statut, 201, JSON.stringify(r.corps));
    jetons[cle] = r.corps.jeton;
  }

  const p = await appel('POST', '/interne/projets', jetons.pm, { code_projet: `JRN-${Date.now()}`, nom: 'Projet de test du journal' });
  assert.equal(p.statut, 201, JSON.stringify(p.corps));
  projet = p.corps.projet_id;
  for (const [cle, role] of [['sav', 'SAV'], ['ing', 'ING']]) {
    const a = await appel('POST', `/interne/admin/projets/${projet}/affectations`, jetons.adm, { utilisateur_id: comptes[cle], role_code: role });
    assert.equal(a.statut, 201, JSON.stringify(a.corps));
  }

  // Objets des routes sensibles (C30)
  const creer = async (chemin, jeton, corps) => {
    const r = await appel('POST', chemin, jeton, corps);
    assert.equal(r.statut, 201, JSON.stringify(r.corps));
    return r.corps;
  };
  objets.package = (await creer(`/interne/projets/${projet}/packages`, jetons.pm, { type_package: 'MOT', nom: 'Moteurs du journal' })).package_id;
  objets.composant = (await creer(`/interne/packages/${objets.package}/composants`, jetons.ing, { designation: 'Moteur du journal', type_composant: 'MOTEUR' })).composant_id;
  objets.document = (await creer(`/interne/projets/${projet}/documents`, jetons.ing, formulaire(
    { titre: 'Note du journal', famille: 'RFQ', package_id: objets.package, indice_revision: '1' },
    { nom: 'note.pdf', contenu: pdf([['Note du journal']]) },
  ))).document_id;
  objets.rfq = (await creer(`/interne/packages/${objets.package}/rfq`, jetons.ing, { numero_rfq: `RFQ-JRN-${Date.now()}` })).rfq_id;
});

after(() => serveur?.kill());

test('une consultation par le SAV est journalisée, au nom du SAV', async () => {
  assert.equal((await appel('GET', `/interne/projets/${projet}`, jetons.sav)).statut, 200);
  const lignes = (await evenements()).filter((e) => e.action === 'CONSULTATION' && e.objet_type === 'projet' && String(e.objet_id) === String(projet));
  assert.equal(lignes.length, 1, JSON.stringify(lignes));
  assert.equal(Number(lignes[0].utilisateur_id), comptes.sav);
});

test('une consultation par le PM n’est pas journalisée (seules les lectures sensibles le sont)', async () => {
  const avant = (await evenements()).filter((e) => e.action === 'CONSULTATION').length;
  assert.equal((await appel('GET', `/interne/projets/${projet}`, jetons.pm)).statut, 200);
  assert.equal((await evenements()).filter((e) => e.action === 'CONSULTATION').length, avant);
});

test('un export du journal est lui-même journalisé', async () => {
  assert.equal((await appel('GET', `/interne/projets/${projet}/journal.csv?jours=1`, jetons.pm)).statut, 200);
  assert.ok((await evenements()).some((e) => e.action === 'EXPORT' && e.objet_type === 'journal' && Number(e.utilisateur_id) === comptes.pm));
});

test('le journal ne contient aucune adresse e-mail (R-DEV-04)', async () => {
  assert.doesNotMatch(JSON.stringify(await evenements()), /@[a-z0-9-]+\.[a-z]/i);
});

// v1.23 · E-147 : l'ING du projet lit aussi le journal ; le SAV jamais ; l'ADM annote sans modifier
test('le PM et l’ING du projet et l’ADM lisent le journal (US-26, E-147) ; le SAV non', async () => {
  assert.equal((await appel('GET', `/interne/projets/${projet}/journal`, jetons.sav)).statut, 403);
  assert.equal((await appel('GET', `/interne/projets/${projet}/journal`, jetons.ing)).statut, 200);
  assert.equal((await appel('GET', '/interne/admin/journal?jours=1', jetons.adm)).statut, 200);
});

// Recette du 18/11 : l'annotation échouait sur toute entrée dont l'horodatage avait des microsecondes (presque toutes)
test('l’ADM annote une entrée réelle du journal, l’entrée ne change pas ; refusé au PM (E-147)', async () => {
  const avant = (await appel('GET', '/interne/admin/journal?jours=1&limite=1', jetons.adm)).corps[0];
  assert.equal((await appel('POST', `/interne/admin/journal/${avant.journal_id}/annotations`, jetons.pm, { texte: 'Essai par un PM' })).statut, 403);
  const r = await appel('POST', `/interne/admin/journal/${avant.journal_id}/annotations`, jetons.adm, { texte: 'Annotation de contrôle' });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  const apres = (await appel('GET', '/interne/admin/journal?jours=1&limite=200', jetons.adm)).corps.find((e) => e.journal_id === avant.journal_id);
  const { annotations: a1, ...e1 } = avant;
  const { annotations: a2, ...e2 } = apres;
  assert.deepEqual(e2, e1, 'entrée d’origine inchangée');
  assert.ok(a2.some((n) => n.texte === 'Annotation de contrôle'));
  assert.equal((await appel('POST', '/interne/admin/journal/999999999/annotations', jetons.adm, { texte: 'Entrée qui n’existe pas' })).statut, 404);
});

// US-26, TR-36 (écart de la recette du 18/11) : filtres par type d'action, et pour l'ADM par projet et par personne
test('le PM filtre le journal du projet par type d’action ; les actions présentes sont proposées (US-26)', async () => {
  const r = await appel('GET', `/interne/projets/${projet}/journal?jours=1&limite=1000&action=consultation`, jetons.pm);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.ok(r.corps.evenements.length > 0, 'au moins la consultation SAV du premier test');
  assert.ok(r.corps.evenements.every((e) => e.action === 'CONSULTATION'), JSON.stringify(r.corps.evenements.map((e) => e.action)));
  assert.ok(r.corps.actions.includes('CONSULTATION') && r.corps.actions.includes('INSERT'), JSON.stringify(r.corps.actions));
  assert.equal((await appel('GET', `/interne/projets/${projet}/journal?action=${encodeURIComponent("X'; --")}`, jetons.pm)).statut, 400);
});

test('l’ADM filtre le journal global par projet, personne et type d’action (US-26)', async () => {
  const r = await appel('GET', `/interne/admin/journal?jours=1&limite=1000&projet=${projet}&personne=${comptes.sav}&action=CONSULTATION`, jetons.adm);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.ok(r.corps.length > 0);
  assert.ok(r.corps.every((e) => Number(e.projet_id) === projet && Number(e.utilisateur_id) === comptes.sav && e.action === 'CONSULTATION'), JSON.stringify(r.corps));
  assert.ok(r.corps.every((e) => e.details === undefined), 'l’ADM ne lit pas le contenu métier (avant / après)');
  const autre = await appel('GET', `/interne/admin/journal?jours=1&projet=${projet}&personne=${comptes.pm}&action=CONSULTATION`, jetons.adm);
  assert.equal(autre.statut, 200);
  assert.equal(autre.corps.length, 0, 'le PM ne laisse pas de consultation (lecture non sensible)');
});

// US-27, TR-37 : seconde authentification avant l'export d'un package. Jeton signé comme celui de l'API
// (même secret, même émetteur) mais daté d'une connexion de 20 minutes : refusé sans rien journaliser.
test('l’export d’un package exige une connexion récente (seconde authentification, US-27)', async () => {
  const { SignJWT } = await import('jose');
  const ancien = await new SignJWT({ esp: 'interne', auth_time: Math.floor(Date.now() / 1000) - 20 * 60 })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(String(comptes.pm)).setIssuer('phoenix-dev-local').setIssuedAt().setExpirationTime('1h')
    .sign(new TextEncoder().encode('j'.repeat(40)));
  const avant = (await evenements()).filter((e) => e.action === 'EXPORT' && e.objet_type === 'package').length;
  const r = await appel('GET', `/interne/packages/${objets.package}/export.zip`, ancien);
  assert.equal(r.statut, 403, JSON.stringify(r.corps));
  assert.equal(r.corps.code, 'SECONDE_AUTHENTIFICATION');
  assert.equal((await evenements()).filter((e) => e.action === 'EXPORT' && e.objet_type === 'package').length, avant, 'refus : aucun export journalisé');
  // Le même compte, reconnecté à l'instant (jeton de l'API), exporte : test « export d’un package » ci-dessous
  assert.equal((await appel('GET', `/interne/projets/${projet}`, ancien)).statut, 200, 'les autres routes restent ouvertes avec ce jeton');
  // Décision d'Axel du 29/11 (point 4 de la PR #127) : l'export CSV de la comparaison sort les prix de tous les fournisseurs,
  // il exige la même seconde authentification ; refusé sans rien journaliser (test « export de la comparaison » ci-dessous : accepté)
  const avantRfq = (await evenements()).filter((e) => e.action === 'EXPORT' && e.objet_type === 'rfq').length;
  const c = await appel('GET', `/interne/rfq/${objets.rfq}/comparaison.csv`, ancien);
  assert.equal(c.statut, 403, JSON.stringify(c.corps));
  assert.equal(c.corps.code, 'SECONDE_AUTHENTIFICATION');
  assert.equal((await evenements()).filter((e) => e.action === 'EXPORT' && e.objet_type === 'rfq').length, avantRfq, 'refus : aucun export de comparaison journalisé');
});

// C30 : une route oublie sa trace, ce test échoue (l'appel est explicite dans chaque route, E-122).
for (const [nom, compte, chemin, action, type, id] of [
  ['consultation SAV d’un composant', 'sav', () => `/interne/composants/${objets.composant}`, 'CONSULTATION', 'composant', () => objets.composant],
  ['consultation SAV d’un document', 'sav', () => `/interne/documents/${objets.document}`, 'CONSULTATION', 'document', () => objets.document],
  ['export d’un package', 'pm', () => `/interne/packages/${objets.package}/export.zip`, 'EXPORT', 'package', () => objets.package],
  ['export de la comparaison d’une RFQ', 'pm', () => `/interne/rfq/${objets.rfq}/comparaison.csv`, 'EXPORT', 'rfq', () => objets.rfq],
]) {
  test(`route sensible, tracée au nom de son auteur : ${nom}`, async () => {
    const r = await appel('GET', chemin(), jetons[compte]);
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    const lignes = (await evenements()).filter((e) => e.action === action && e.objet_type === type && String(e.objet_id) === String(id()));
    assert.equal(lignes.length, 1, JSON.stringify(lignes));
    assert.equal(Number(lignes[0].utilisateur_id), comptes[compte]);
  });
}
