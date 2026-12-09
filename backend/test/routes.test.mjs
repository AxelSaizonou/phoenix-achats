// Étape 1 de la MVP V1 : preuves du socle sécurisé, sur TOUTES les routes enregistrées (pas un échantillon).
// Conditions du pôle Cyber (Cyber 13 du 27/10, Cyber 6 et 16 du 03/11) :
//  1. aucune route sans garde : seules les routes de la liste PUBLIQUES répondent sans jeton ;
//     une nouvelle route publique fait échouer le build tant qu'elle n'est pas ajoutée ici, après revue Cyber ;
//  2. un jeton fournisseur valide est refusé sur chaque route interne ;
//  3. un jeton interne obtenu sans MFA (claim acrs absente) est refusé sur chaque route interne ;
//  4. chaque API n'enregistre que les routes de son espace (séparation physique, E-93).
// Mode AUTH_MODE=entra, comme en production : les jetons sont de vrais JWT RS256, signés par deux clés
// de test et publiés par un petit serveur JWKS local, une clé par annuaire.
// Prérequis : code compilé (npm run build) et base de test (scripts/installer-base-test.sh) ; DATABASE_URL.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

const ICI = fileURLToPath(new URL('.', import.meta.url));
const BACKEND = fileURLToPath(new URL('..', import.meta.url));

// Routes accessibles sans jeton. Toute modification de cette liste passe par le pôle Cyber.
const PUBLIQUES = new Set([
  'GET /api/health', // supervision
  'GET /api/session/configuration', // configuration publique de MSAL (aucun secret)
  'GET /api/dev/comptes', // connexion simulée : enregistrée seulement en AUTH_MODE=dev (vérifié plus bas)
  'POST /api/dev/connexion', // idem
  'GET /api/fichiers/telechargement/:jeton', // lien signé de 5 min : le jeton du lien est la preuve (R-DEV-11)
  // E-182 (accord d'Axel du 03/12, à revoir par le pôle Cyber) : appelées par OnlyOffice, API interne seulement ;
  // preuve = lien signé (session, personne, usage, 12 h) et, pour le rappel, JWT du secret partagé avec OnlyOffice
  'GET /api/edition/fichier/:jeton',
  'POST /api/edition/rappel/:jeton',
]);

const ANNUAIRES = {
  interne: { iss: 'https://interne.test/v2.0', aud: 'api://phoenix-interne' },
  fournisseur: { iss: 'https://fournisseurs.test/v2.0', aud: 'api://phoenix-fournisseur' },
};
const PORTS = { interne: 3201, fournisseur: 3202 };
const PORTAILS = { interne: 'https://portail-interne.test', fournisseur: 'https://portail-fournisseur.test' };
const cles = {};
let serveurCles;
const processus = [];
const routes = {};

function environnement(espace) {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    ESPACE: espace,
    PORT: String(PORTS[espace]),
    AUTH_MODE: 'entra',
    ENTRA_INTERNE_MFA_ACRS: 'c1',
    LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(32),
    CORS_ORIGINS: PORTAILS[espace], // chaque API n'accepte que son portail (R-DEV-12)
  };
  for (const [nom, a] of Object.entries(ANNUAIRES)) {
    const p = `ENTRA_${nom.toUpperCase()}`;
    env[`${p}_ISSUER`] = a.iss;
    env[`${p}_AUDIENCE`] = a.aud;
    env[`${p}_JWKS_URI`] = `http://127.0.0.1:${serveurCles.address().port}/${nom}.json`;
  }
  return env;
}

/** Jeton RS256 signé par la clé de l'annuaire, avec son émetteur et son audience : valide pour cet annuaire. */
const jeton = (annuaire, claims = {}) =>
  new SignJWT({ email: `test@${annuaire}.example`, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: annuaire })
    .setSubject(`${annuaire}-1`)
    .setIssuer(ANNUAIRES[annuaire].iss)
    .setAudience(ANNUAIRES[annuaire].aud)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(cles[annuaire].privee);

/** Remplace les paramètres de chemin par une valeur quelconque : la garde doit refuser avant de les lire. */
const concret = (chemin) => chemin.replace(/:[A-Za-z_]+/g, '1');

async function appeler(espace, { methode, chemin }, enTete) {
  const r = await fetch(`http://127.0.0.1:${PORTS[espace]}${concret(chemin)}`, {
    method: methode,
    headers: enTete ? { Authorization: `Bearer ${enTete}` } : {},
  });
  const corps = await r.json().catch(() => ({}));
  return { statut: r.status, message: String(corps.message ?? '') };
}

async function attendre(espace) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORTS[espace]}/api/health`)).status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`API ${espace} non démarrée`);
}

before(async () => {
  for (const nom of Object.keys(ANNUAIRES)) {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    cles[nom] = { privee: privateKey, jwk: { ...(await exportJWK(publicKey)), kid: nom, alg: 'RS256', use: 'sig' } };
  }
  serveurCles = createServer((req, res) => {
    const nom = req.url?.slice(1).replace('.json', '');
    if (!cles[nom]) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys: [cles[nom].jwk] }));
  });
  await new Promise((r) => serveurCles.listen(0, '127.0.0.1', r));

  for (const espace of Object.keys(PORTS)) {
    const liste = spawnSync(process.execPath, [`${ICI}lister-routes.mjs`], { cwd: BACKEND, env: environnement(espace), encoding: 'utf8' });
    assert.equal(liste.status, 0, `liste des routes ${espace} : ${liste.stderr}`);
    routes[espace] = JSON.parse(liste.stdout);
    processus.push(spawn(process.execPath, ['dist/main.js'], { cwd: BACKEND, env: environnement(espace), stdio: 'ignore' }));
  }
  await Promise.all(Object.keys(PORTS).map(attendre));
});

after(() => {
  processus.forEach((p) => p.kill());
  serveurCles?.close();
});

const cle = (r) => `${r.methode} ${r.chemin}`;

for (const espace of Object.keys(PORTS)) {
  describe(`API ${espace} (ESPACE=${espace})`, () => {
    test('aucune route sans garde : seules les routes publiques autorisées répondent sans jeton', async () => {
      const ouvertes = [];
      for (const r of routes[espace]) if ((await appeler(espace, r)).statut !== 401) ouvertes.push(cle(r));
      const nonAutorisees = ouvertes.filter((k) => !PUBLIQUES.has(k));
      assert.deepEqual(nonAutorisees, [], `routes joignables sans jeton, absentes de la liste PUBLIQUES : ${nonAutorisees.join(', ')}`);
    });

    test("les routes de connexion de développement n'existent pas en mode entra", () => {
      assert.deepEqual(routes[espace].filter((r) => r.chemin.startsWith('/api/dev/')).map(cle), []);
    });

    test("seules les routes de cet espace sont enregistrées (séparation physique)", () => {
      const autre = espace === 'interne' ? '/api/fournisseur' : '/api/interne';
      const intrus = routes[espace].filter((r) => r.chemin.startsWith(autre)).map(cle);
      assert.deepEqual(intrus, []);
      assert.ok(routes[espace].some((r) => r.chemin.startsWith(`/api/${espace}`)), `aucune route /api/${espace}`);
    });
  });
}

describe('API interne : refus des jetons qui ne doivent pas passer, sur chaque route', () => {
  const internes = () => routes.interne.filter((r) => r.chemin.startsWith('/api/interne'));

  test('un jeton fournisseur valide est refusé sur chaque route interne (401)', async () => {
    const j = await jeton('fournisseur', { acrs: ['c1'] });
    for (const r of internes()) {
      const { statut, message } = await appeler('interne', r, j);
      assert.equal(statut, 401, `${cle(r)} → ${statut}`);
      assert.match(message, /Jeton refusé/, cle(r));
    }
  });

  test('un jeton interne obtenu sans MFA (claim acrs absente) est refusé sur chaque route interne (401)', async () => {
    const j = await jeton('interne');
    for (const r of internes()) {
      const { statut, message } = await appeler('interne', r, j);
      assert.equal(statut, 401, `${cle(r)} → ${statut}`);
      assert.match(message, /Jeton refusé/, cle(r));
    }
  });

  test('témoin : le même jeton interne AVEC MFA passe la vérification (refusé ensuite, compte inconnu dans Phoenix)', async () => {
    // Prouve que les refus ci-dessus viennent bien du MFA ou de l'annuaire, et non d'une erreur de signature du test.
    const { statut, message } = await appeler('interne', { methode: 'GET', chemin: '/api/interne/projets' }, await jeton('interne', { acrs: ['c1'] }));
    assert.equal(statut, 401);
    assert.match(message, /Compte inconnu/);
  });
});

describe('API fournisseur : refus des jetons de l’annuaire Orvaine, sur chaque route', () => {
  test('un jeton interne valide (avec MFA) est refusé sur chaque route fournisseur (401)', async () => {
    const j = await jeton('interne', { acrs: ['c1'] });
    for (const r of routes.fournisseur.filter((x) => x.chemin.startsWith('/api/fournisseur'))) {
      const { statut, message } = await appeler('fournisseur', r, j);
      assert.equal(statut, 401, `${cle(r)} → ${statut}`);
      assert.match(message, /Jeton refusé/, cle(r));
    }
  });
});

// Documentation de l'API : montée hors du routeur Nest, donc invisible pour la liste des routes ci-dessus.
// Elle ne doit jamais répondre sur l'API fournisseur, exposée sur Internet (constat du 03/11).
const ADRESSES_DOCUMENTATION = ['/api/docs', '/api/docs/', '/api/docs/openapi.json', '/api/docs-json', '/api/docs-yaml', '/api-json', '/api/docs/swagger-ui-init.js'];

describe('documentation de l’API', () => {
  test('aucune adresse de documentation ne répond sur l’API fournisseur (404)', async () => {
    for (const chemin of ADRESSES_DOCUMENTATION) {
      const r = await fetch(`http://127.0.0.1:${PORTS.fournisseur}${chemin}`);
      assert.equal(r.status, 404, `${chemin} → ${r.status}`);
    }
  });

  test('le contrat OpenAPI reste servi par l’API interne (réseau privé, R-DEV-13)', async () => {
    const r = await fetch(`http://127.0.0.1:${PORTS.interne}/api/docs/openapi.json`);
    assert.equal(r.status, 200);
    assert.ok(Object.keys((await r.json()).paths).length > 0);
  });
});

// CORS (R-DEV-12, Cyber 6) : chaque API n'accepte que l'origine de son portail ; aucun cookie (credentials).
describe('CORS', () => {
  const preflight = (espace, origine) =>
    fetch(`http://127.0.0.1:${PORTS[espace]}/api/session/moi`, {
      method: 'OPTIONS',
      headers: { Origin: origine, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
    });

  for (const espace of Object.keys(PORTS)) {
    const autre = espace === 'interne' ? 'fournisseur' : 'interne';

    test(`API ${espace} : autorise son portail, sans cookies`, async () => {
      const r = await preflight(espace, PORTAILS[espace]);
      assert.equal(r.headers.get('access-control-allow-origin'), PORTAILS[espace]);
      assert.notEqual(r.headers.get('access-control-allow-credentials'), 'true');
      assert.match(r.headers.get('access-control-allow-headers') ?? '', /authorization/i);
    });

    test(`API ${espace} : refuse le portail ${autre} et une origine étrangère`, async () => {
      for (const origine of [PORTAILS[autre], 'https://site-piege.example']) {
        const pre = await preflight(espace, origine);
        assert.equal(pre.headers.get('access-control-allow-origin'), null, `pré-vol depuis ${origine}`);
        const r = await fetch(`http://127.0.0.1:${PORTS[espace]}/api/health`, { headers: { Origin: origine } });
        assert.equal(r.headers.get('access-control-allow-origin'), null, `appel depuis ${origine}`);
      }
    });
  }
});
