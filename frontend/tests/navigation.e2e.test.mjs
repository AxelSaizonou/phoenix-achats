// Tests de navigation du portail, dans un vrai navigateur (Edge ou Chrome déjà installé, sans
// téléchargement) : connexion, page d'arrivée de chaque profil, liens du menu, comptes sans projet,
// portail fournisseur comparé aux invitations en base, déconnexion puis connexion avec un autre rôle.
// Prérequis : base, API (AUTH_MODE=dev) et portail démarrés ; amorçage fait (npm run amorcer -w backend).
// Lancer : npm run test:navigation -w frontend   (PHOENIX_PORTAIL, PHOENIX_API, PHOENIX_NAVIGATEUR facultatifs)
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// Accessibilité (2.5, 12/11) : axe-core 4.14.0 (Deque, MPL-2.0), injecté dans chaque page visitée ; aucun appel réseau
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const NORMES_ACCESSIBILITE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
// Un seul portail (développement, les deux espaces) ou deux portails séparés (C16, G12) :
// PHOENIX_PORTAIL_INTERNE (comptes Bômi) et PHOENIX_PORTAIL_FOURNISSEUR (comptes fournisseurs).
const PORTAIL = process.env.PHOENIX_PORTAIL ?? 'http://127.0.0.1:5173';
const PORTAIL_INTERNE = process.env.PHOENIX_PORTAIL_INTERNE ?? PORTAIL;
const PORTAIL_FOURNISSEUR = process.env.PHOENIX_PORTAIL_FOURNISSEUR ?? PORTAIL;
const SEPARES = PORTAIL_INTERNE !== PORTAIL_FOURNISSEUR;
const portail = (role) => (role === 'FOU' ? PORTAIL_FOURNISSEUR : PORTAIL_INTERNE);
const API = process.env.PHOENIX_API ?? 'http://127.0.0.1:3000/api';
const NAVIGATEURS = [
  process.env.PHOENIX_NAVIGATEUR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);

const ARRIVEE = { ING: '/', PM: '/', SAV: '/recherche', FOU: '/fournisseur', ADM: '/admin' };
let navigateur;
let comptes;

before(async () => {
  const chemin = NAVIGATEURS.find((c) => existsSync(c));
  navigateur = await chromium.launch(chemin ? { executablePath: chemin } : { channel: 'msedge' });
  comptes = await (await fetch(API + '/dev/comptes')).json();
});
after(async () => navigateur?.close());

const compte = (nom) => {
  const c = comptes.find((x) => `${x.prenom ?? ''} ${x.nom}`.trim() === nom);
  assert.ok(c, `compte fictif « ${nom} » absent : lancer npm run amorcer -w backend`);
  return c;
};

/** Onglet neuf avec collecte des erreurs : exceptions JavaScript, réponses 403 et 5xx de l'API. */
async function onglet({ ouverture = false } = {}) {
  const ctx = await navigateur.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-BE' });
  // L'écran d'ouverture (3 s) passe une fois par session : marqué comme vu, il ne fausse ni la navigation ni les contrôles de contraste
  if (!ouverture) await ctx.addInitScript(() => { try { sessionStorage.setItem('phoenix.ouverture', '1'); } catch { /* stockage indisponible */ } });
  const page = await ctx.newPage();
  page.problemes = [];
  page.on('pageerror', (e) => page.problemes.push('exception : ' + e.message));
  page.on('response', (r) => {
    if (r.url().includes('/api/') && (r.status() === 403 || r.status() >= 500)) page.problemes.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });
  return { ctx, page };
}

async function seConnecter(page, c) {
  await page.waitForSelector(`#compte-dev option[value="${c.utilisateur_id}"]`, { state: 'attached' });
  await page.selectOption('#compte-dev', String(c.utilisateur_id));
  await page.getByRole('button', { name: /Se connecter/ }).click();
  await page.waitForSelector('aside');
  await page.waitForLoadState('networkidle');
}
async function seDeconnecter(page) {
  // A2 (réunion du 04/11) : la déconnexion est dans le menu du compte, en haut à droite
  await page.locator('header').getByRole('button', { name: 'Menu du compte' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await page.waitForSelector('#compte-dev', { state: 'attached' });
}
const chemin = (page) => new URL(page.url()).pathname;
async function verifierPage(page, contexte) {
  await page.waitForLoadState('networkidle');
  await page.locator('main h1').first().waitFor({ timeout: 10000 }).catch(() => undefined);
  await page.locator('main .etat .spin').first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
  // Le titre vu plus haut peut être celui de la page quittée : on le redemande une fois le chargement fini.
  // L'attente vaut preuve : compter ensuite les titres relirait la page pendant son chargement (course, CI du 09/11).
  const aUnTitre = await page.locator('main h1').first().waitFor({ timeout: 10000 }).then(() => true, () => false);
  const texte = await page.locator('main').innerText();
  assert.doesNotMatch(texte, /Accès refusé/, `${contexte} : « Accès refusé » affiché`);
  assert.doesNotMatch(texte, /^(Erreur\.|Introuvable\.|Page introuvable)/m, `${contexte} : erreur affichée`);
  assert.ok(aUnTitre, `${contexte} : page sans titre`);
  assert.deepEqual(page.problemes, [], `${contexte} : ${page.problemes.join(' ; ')}`);
  await verifierAccessibilite(page, contexte);
}

/** Aucun défaut WCAG 2.1 A ou AA détectable automatiquement (contraste, étiquettes, noms accessibles, structure). */
async function verifierAccessibilite(page, contexte) {
  // 23/11 : mesurer l'écran au repos. Un contraste mesuré pendant un fondu (120 à 220 ms) est faux, dans un sens ou
  // dans l'autre ; on attend la fin des animations et transitions finies (le spinner, infini, est ignoré).
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.addScriptTag({ path: AXE });
  const defauts = await page.evaluate(async (normes) => (await window.axe.run(document, { runOnly: { type: 'tag', values: normes } })).violations
    .map((v) => `${v.id} (${v.impact}) : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`), NORMES_ACCESSIBILITE);
  assert.deepEqual(defauts, [], `${contexte} : accessibilité`);
}

/** Connexion, page d'arrivée, puis chaque lien du menu. */
async function parcourirProfil(nom, role) {
  const { ctx, page } = await onglet();
  try {
    await page.goto(portail(role) + '/');
    await seConnecter(page, compte(nom));
    assert.equal(chemin(page), ARRIVEE[role], `${nom} : page d’arrivée`);
    await verifierPage(page, `${nom} · arrivée`);
    const liens = await page.locator('nav a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.textContent.trim()]));
    assert.ok(liens.length >= 3, `${nom} : menu vide`);
    for (const [href, libelle] of liens) {
      await page.locator(`nav a[href="${href}"]`).click();
      await page.waitForURL((u) => u.pathname === href);
      await verifierPage(page, `${nom} · menu « ${libelle} »`);
    }
    return liens;
  } finally {
    await ctx.close();
  }
}

test('ING : arrivée sur la vue d’ensemble, tous les liens du menu accessibles', async () => {
  const liens = await parcourirProfil('Marc Gérin', 'ING');
  // E-147 (17/11) : l'ING lit le journal de son projet, comme le PM
  assert.ok(liens.some(([h]) => h === '/journal'), 'le journal est proposé à l’ING de son projet (E-147)');
});
test('PM : arrivée sur la vue d’ensemble, tous les liens du menu accessibles (journal compris)', async () => {
  const liens = await parcourirProfil('Marie Jansen', 'PM');
  assert.ok(liens.some(([h]) => h === '/journal'));
});
test('SAV : arrivée sur la recherche, menu en lecture seule', async () => {
  const liens = await parcourirProfil('Karim Haddad', 'SAV');
  assert.deepEqual(liens.map(([h]) => h), ['/recherche', '/projets', '/documents']);
});
test('ADM : arrivée sur l’administration', async () => {
  const liens = await parcourirProfil('Frank Mertens', 'ADM');
  assert.deepEqual(liens.map(([h]) => h), ['/admin', '/admin/referentiels', '/admin/journal']);
});
test('Accessibilité d’une fenêtre de saisie : chaque champ a son étiquette (création d’un compte interne)', async () => {
  const { ctx, page } = await onglet();
  try {
    await page.goto(PORTAIL_INTERNE + '/');
    await seConnecter(page, compte('Frank Mertens'));
    await page.getByRole('button', { name: /Créer un compte interne/ }).click();
    await page.locator('.dlg').waitFor();
    for (const champ of await page.locator('.dlg input:not([type=checkbox]), .dlg select, .dlg textarea').all())
      assert.ok(await champ.evaluate((e) => e.labels?.length > 0), `champ sans étiquette : ${await champ.evaluate((e) => e.outerHTML.slice(0, 80))}`);
    await verifierAccessibilite(page, 'fenêtre « Créer un compte interne »');
  } finally {
    await ctx.close();
  }
});
test('Comptes sans projet (ING, PM, SAV) : page autorisée, états vides compréhensibles, aucun refus', async () => {
  for (const [nom, role] of [['Thomas Servais', 'ING'], ['Delphine Lambert', 'PM'], ['Antoine Dubois', 'SAV']]) {
    const c = compte(nom);
    assert.equal(c.projets, null, `${nom} doit rester sans affectation pour ce test`);
    await parcourirProfil(nom, role);
  }
  const { ctx, page } = await onglet();
  try {
    await page.goto(PORTAIL_INTERNE + '/');
    await seConnecter(page, compte('Delphine Lambert'));
    await page.getByText('Vous n’êtes affecté à aucun projet').waitFor();
    await page.goto(PORTAIL_INTERNE + '/projets');
    await page.getByRole('button', { name: '+ Nouveau projet' }).waitFor({ timeout: 10000 }); // action autorisée au PM sans projet
    await page.goto(PORTAIL_INTERNE + '/composants');
    await page.getByText('Vous n’êtes affecté à aucun projet').waitFor();
  } finally {
    await ctx.close();
  }
});

/** Invitations publiées du compte, lues directement en base (compte de l'API, lecture seule). */
async function invitationsPubliees(utilisateurId) {
  const require = createRequire(resolve(RACINE, 'backend/package.json'));
  const pg = require('pg');
  const env = resolve(RACINE, '.env');
  if (!process.env.DATABASE_URL && existsSync(env)) process.loadEnvFile(env);
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query('BEGIN READ ONLY');
    const r = await c.query(
      `SELECT count(*)::int AS n FROM phoenix.invitation i JOIN phoenix.rfq r USING (rfq_id)
        WHERE i.utilisateur_id = $1 AND r.statut <> 'BROUILLON' AND i.statut <> 'DECLINEE'`,
      [utilisateurId],
    );
    return r.rows[0].n;
  } finally {
    await c.query('ROLLBACK').catch(() => undefined);
    await c.end();
  }
}

test('Fournisseur : les consultations affichées correspondent aux invitations publiées en base', async () => {
  const fous = comptes.filter((c) => c.role === 'FOU');
  const avec = fous.find((c) => Number(c.consultations_publiees) > 0);
  const sans = fous.find((c) => Number(c.consultations_publiees) === 0);
  assert.ok(avec, 'aucun fournisseur avec consultation publiée : lancer npm test -w backend une fois');
  for (const c of [avec, sans].filter(Boolean)) {
    const enBase = await invitationsPubliees(c.utilisateur_id);
    assert.equal(Number(c.consultations_publiees), enBase);
    const { ctx, page } = await onglet();
    try {
      await page.goto(PORTAIL_FOURNISSEUR + '/');
      await seConnecter(page, c);
      assert.equal(chemin(page), '/fournisseur');
      await verifierPage(page, `fournisseur ${c.utilisateur_id}`);
      if (enBase > 0) {
        await page.locator('main table tbody tr').first().waitFor();
        assert.equal(await page.locator('main table tbody tr').count(), enBase, 'lignes affichées = invitations publiées en base');
      } else {
        await page.getByText('Aucune consultation publiée ne vous est adressée').waitFor();
      }
      for (const href of ['/fournisseur/echanges', '/fournisseur/documents', '/fournisseur']) {
        await page.locator(`nav a[href="${href}"]`).click();
        await page.waitForURL((u) => u.pathname === href);
        await verifierPage(page, `fournisseur ${c.utilisateur_id} · ${href}`);
      }
    } finally {
      await ctx.close();
    }
  }
});

test('Même navigateur : déconnexion puis connexion avec un autre rôle → page d’arrivée du nouveau profil', async () => {
  const fou = comptes.find((c) => c.role === 'FOU' && Number(c.consultations_publiees) > 0);
  // Deux portails séparés : le changement de compte se teste sur le portail interne, sans le fournisseur
  const suite = [...(SEPARES ? [] : [[fou, 'FOU']]), [compte('Marc Gérin'), 'ING'], [compte('Frank Mertens'), 'ADM'], [compte('Karim Haddad'), 'SAV'], [compte('Marie Jansen'), 'PM'], [compte('Thomas Servais'), 'ING']];
  const { ctx, page } = await onglet();
  try {
    await page.goto(PORTAIL_INTERNE + '/');
    for (const [c, role] of suite) {
      await seConnecter(page, c);
      assert.equal(chemin(page), ARRIVEE[role], `${c.prenom} ${c.nom} (${role}) : page d’arrivée`);
      await verifierPage(page, `${c.prenom} ${c.nom} après changement de compte`);
      if (role === 'ING' && c.projets) {
        await page.goto(PORTAIL_INTERNE + '/composants'); // mémorise un projet de ce compte
        await verifierPage(page, 'composants');
      }
      if (role === 'ING' && !c.projets) {
        await page.goto(PORTAIL_INTERNE + '/composants'); // le projet mémorisé par le compte précédent n'est pas réutilisé
        await page.getByText('Vous n’êtes affecté à aucun projet').waitFor();
        await verifierPage(page, 'composants sans projet');
      }
      await seDeconnecter(page);
      assert.equal(chemin(page), '/', 'la déconnexion revient à l’accueil');
    }
  } finally {
    await ctx.close();
  }
});

test('Lien direct : gardé si le profil y a droit, sinon page d’arrivée ; une adresse interdite reste refusée', async () => {
  const { ctx, page } = await onglet();
  try {
    await page.goto(PORTAIL_INTERNE + '/admin');
    await seConnecter(page, compte('Marc Gérin'));
    await page.waitForURL((u) => u.pathname === '/');
    assert.equal(chemin(page), '/', 'ING arrivé par /admin → vue d’ensemble');
    await seDeconnecter(page);
    await page.goto(PORTAIL_INTERNE + '/admin/referentiels');
    await seConnecter(page, compte('Frank Mertens'));
    assert.equal(chemin(page), '/admin/referentiels', 'ADM : le lien direct autorisé est conservé');
    await seDeconnecter(page);
    await seConnecter(page, compte('Marc Gérin'));
    // Navigation interne vers une page d'un autre profil : le contrôle d'affichage reste en place…
    await page.evaluate(() => { history.pushState({}, '', '/admin'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByText('Accès refusé').first().waitFor();
    // … et surtout l'API refuse l'appel direct, quel que soit l'écran (R-DEV-07)
    // Appel par le relais /api du portail (même origine) : le test ne dépend pas du réglage CORS de l'API
    const statut = await page.evaluate(async () => (await fetch('/api/interne/admin/utilisateurs', { headers: { Authorization: 'Bearer ' + sessionStorage.getItem('phoenix.jeton') } })).status);
    assert.equal(statut, 403, 'API : route ADM refusée à un ING');
    page.problemes.length = 0;
    await page.getByRole('button', { name: 'Aller à ma page d’accueil' }).click();
    await page.waitForURL((u) => u.pathname === '/');
    await verifierPage(page, 'retour à l’accueil après refus');
  } finally {
    await ctx.close();
  }
});

// Depuis la PR #26 (pôle Cyber), chaque API ne propose que ses propres comptes : le compte de l'autre espace
// n'est plus choisissable à l'écran. Le refus par l'API elle-même est prouvé dans backend/test/espaces.test.mjs.
test('Deux portails (C16) : aucun portail ne propose les comptes de l’autre espace', { skip: !SEPARES && 'un seul portail (développement)' }, async () => {
  const fou = comptes.find((c) => c.role === 'FOU');
  const interne = compte('Marc Gérin');
  for (const [url, attendu, autre] of [[PORTAIL_FOURNISSEUR, fou, interne], [PORTAIL_INTERNE, interne, fou]]) {
    const { ctx, page } = await onglet();
    try {
      await page.goto(url + '/');
      await page.waitForSelector(`#compte-dev option[value="${attendu.utilisateur_id}"]`, { state: 'attached' });
      assert.equal(await page.locator(`#compte-dev option[value="${autre.utilisateur_id}"]`).count(), 0, 'compte de l’autre espace proposé');
    } finally {
      await ctx.close();
    }
  }
});

test('PM : un projet créé se prépare jusqu’à la RFQ sans recharger la page ; écrans de la base v1.14', async () => {
  const { ctx, page } = await onglet();
  try {
    await page.goto(PORTAIL_INTERNE + '/');
    await seConnecter(page, compte('Sophie Renard'));
    await page.locator('nav a[href="/projets"]').click();
    await page.getByRole('button', { name: '+ Nouveau projet' }).click();
    await page.locator('.dlg input').first().fill(`Essai navigateur ${Date.now().toString(36)}`);
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.waitForURL(/\/projets\/\d+$/);

    await page.getByRole('button', { name: '+ Nouveau package' }).click();
    await page.locator('.dlg select').first().selectOption('MOT');
    const nom = page.locator('.dlg input').first();
    assert.equal(await nom.getAttribute('placeholder'), 'Moteurs électriques', 'exemple cohérent avec le type');
    await nom.fill('Moteurs de la tour');
    await page.getByRole('button', { name: 'Créer le package' }).click();
    await page.waitForURL(/\/packages\/\d+/);

    // Le bug : sans session relue, ce formulaire était remplacé par « Pas encore de consultation »
    await page.getByRole('tab', { name: 'Consultation' }).click();
    await page.getByText('Numéro attribué par Phoenix').waitFor();
    assert.match(await page.locator('.apercu').first().innerText(), /^RFQ-BMI-\d{4}-\d{3}-MOT-01$/, 'numéro attribué par Phoenix, affiché avant la préparation');

    await page.getByRole('tab', { name: 'Composants' }).click();
    await page.getByRole('button', { name: '+ Ajouter un composant' }).click();
    assert.equal(await page.locator('select[aria-label="Filtrer par type"] option', { hasText: 'Tour de refroidissement' }).count(), 0, 'filtre limité aux types du package');
    await page.locator('.dlg input[required]').first().fill('Moteur d’entraînement');
    await page.locator('.dlg select').first().selectOption('MOTEUR');
    await page.locator('.dlg button[type=submit]').click();
    await page.locator('.dlg').waitFor({ state: 'detached' });

    await page.getByRole('tab', { name: 'Exigences' }).click();
    await page.locator('select[aria-label="Composant"]').selectOption({ index: 1 });
    await page.getByRole('button', { name: /Puissance nominale/ }).click();
    const valeur = page.locator('input[aria-label="Valeur"]');
    await valeur.pressSequentially('10000');
    assert.match(await valeur.inputValue(), /^10\s000$/, 'séparateur de milliers pendant la saisie');

    await page.locator('.back').click();
    await page.getByRole('button', { name: 'Gérer l’équipe' }).click();
    const personne = page.locator('.dlg select').first();
    await personne.locator('option', { hasText: 'groupe SAV' }).first().waitFor({ state: 'attached' });
    await personne.selectOption(await personne.locator('option', { hasText: 'groupe SAV' }).first().getAttribute('value'));
    assert.equal(await page.locator('.dlg select').nth(1).locator('option').count(), 1, 'un compte SAV ne propose que le rôle SAV');
    await page.getByRole('button', { name: 'Fermer' }).click();

    // 20/11 : l'annulation est rangée dans le menu « Plus » de la fiche projet
    await page.getByRole('button', { name: /^Plus/ }).click();
    await page.getByRole('menuitem', { name: 'Annuler le projet' }).click();
    await page.locator('.dlg textarea').fill('Projet créé pour un essai');
    await page.locator('.dlg button[type=submit]').click();
    await page.getByText('Projet annulé : lecture seule').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Gérer l’équipe' }).count(), 0, 'équipe figée sur un projet annulé');
    assert.deepEqual(page.problemes, [], page.problemes.join(' ; '));
  } finally {
    await ctx.close();
  }
});

test('Écran d’ouverture : la plume s’affiche une fois, ne bloque aucun clic, puis disparaît', async () => {
  const { ctx, page } = await onglet({ ouverture: true });
  try {
    await page.goto(PORTAIL_INTERNE + '/', { waitUntil: 'commit' });
    const ecran = page.locator('.ouverture');
    await ecran.waitFor();
    assert.equal(await ecran.evaluate((e) => getComputedStyle(e).pointerEvents), 'none', 'aucun clic bloqué');
    await ecran.waitFor({ state: 'detached', timeout: 6000 });
    await page.reload();
    await page.waitForSelector('#compte-dev', { state: 'attached' });
    assert.equal(await page.locator('.ouverture').count(), 0, 'pas de deuxième affichage dans la même session');
  } finally {
    await ctx.close();
  }
});
