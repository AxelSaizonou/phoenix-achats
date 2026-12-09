// Tests du socle C1 (30/10) repris dans l'application v2 : un jeton ne vaut que pour l'annuaire
// qui l'a émis. Sans base de données. Utilise le code compilé (npm run build) : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';

const require = createRequire(import.meta.url);
const { JetonRefuse, chargerConfigAnnuaire, verifierJeton } = require('../dist/annuaire/annuaire.js');

// Deux annuaires fictifs : chacun a sa propre clé de signature, son émetteur et son audience.
async function configDeTest(annuaire, emetteur, audience) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test' };
  return { config: { annuaire, emetteur, audience, cles: createLocalJWKSet({ keys: [jwk] }) }, privee: privateKey };
}

function signer(privee, emetteur, audience, sub = 'user-1', expiration = '5m', claims = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setSubject(sub)
    .setIssuer(emetteur)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiration)
    .sign(privee);
}

// v1.35 · E-170 : verifierJeton renvoie aussi la date d'émission du jeton (iat), que la base compare à la fermeture
// de session. signer() l'horodate maintenant : à la seconde près (iat est en secondes).
function emisJusteMaintenant(emisLe) {
  assert.ok(emisLe instanceof Date, 'emisLe doit être une date');
  assert.ok(Math.abs(Date.now() - emisLe.getTime()) < 5000, `emisLe trop loin de maintenant : ${emisLe.toISOString()}`);
}

const F = ['fournisseur', 'https://fournisseurs.test', 'phoenix-fournisseur'];
const I = ['interne', 'https://orvaine.test', 'phoenix-interne'];

describe('verifierJeton', () => {
  test('accepte un jeton de son propre annuaire et renvoie l’identifiant et l’adresse', async () => {
    const f = await configDeTest(...F);
    const jeton = await signer(f.privee, F[1], F[2], 'fournisseur-42', '5m', { email: 'Achats@Fournisseur.test' });
    const { emisLe, ...identite } = await verifierJeton(`Bearer ${jeton}`, f.config);
    assert.deepEqual(identite, { sub: 'fournisseur-42', annuaire: 'fournisseur', email: 'achats@fournisseur.test' });
    emisJusteMaintenant(emisLe);
  });

  test('renvoie l’identifiant d’annuaire (oid) quand le jeton le porte (G6, base v1.7)', async () => {
    const f = await configDeTest('fournisseur', ...F.slice(1));
    const jeton = await signer(f.privee, F[1], F[2], 'fournisseur-43', '5m', { oid: '7f1c-oid', email: 'a@b.test' });
    const { emisLe, ...identite } = await verifierJeton(`Bearer ${jeton}`, f.config);
    assert.deepEqual(identite, { sub: 'fournisseur-43', annuaire: 'fournisseur', email: 'a@b.test', oid: '7f1c-oid' });
    emisJusteMaintenant(emisLe);
  });

  test("refuse un jeton fournisseur présenté à l'API interne (séparation des annuaires)", async () => {
    const f = await configDeTest(...F);
    const interne = await configDeTest(...I);
    const jeton = await signer(f.privee, F[1], F[2]);
    await assert.rejects(verifierJeton(`Bearer ${jeton}`, interne.config), JetonRefuse);
  });

  test('refuse un jeton interne présenté à l’API fournisseur', async () => {
    const f = await configDeTest(...F);
    const interne = await configDeTest(...I);
    const jeton = await signer(interne.privee, I[1], I[2]);
    await assert.rejects(verifierJeton(`Bearer ${jeton}`, f.config), JetonRefuse);
  });

  test('refuse un jeton expiré', async () => {
    const f = await configDeTest(...F);
    const jeton = await signer(f.privee, F[1], F[2], 'u', '-1m');
    await assert.rejects(verifierJeton(`Bearer ${jeton}`, f.config), JetonRefuse);
  });

  test('refuse un jeton signé par une autre clé', async () => {
    const f = await configDeTest(...F);
    const intrus = await configDeTest(...F);
    const jeton = await signer(intrus.privee, F[1], F[2]);
    await assert.rejects(verifierJeton(`Bearer ${jeton}`, f.config), JetonRefuse);
  });

  test("refuse une requête sans en-tête d'autorisation", async () => {
    const f = await configDeTest(...F);
    await assert.rejects(verifierJeton(undefined, f.config), JetonRefuse);
    await assert.rejects(verifierJeton('Basic abc', f.config), JetonRefuse);
  });
});

describe('chargerConfigAnnuaire', () => {
  test('échoue au démarrage si une variable manque (on ne démarre pas sans contrôle)', () => {
    assert.throws(() => chargerConfigAnnuaire('interne', {}), /ENTRA_INTERNE_ISSUER/);
  });

  test('lit la configuration depuis l’environnement (variables ENTRA_*)', () => {
    const config = chargerConfigAnnuaire('interne', {
      ENTRA_INTERNE_ISSUER: 'https://orvaine.test',
      ENTRA_INTERNE_AUDIENCE: 'phoenix-interne',
      ENTRA_INTERNE_JWKS_URI: 'https://orvaine.test/cles.json',
    });
    assert.equal(config.emetteur, 'https://orvaine.test');
    assert.equal(config.audience, 'phoenix-interne');
    assert.equal(config.annuaire, 'interne');
  });
});

// Preuve du MFA (réponse Cyber 6 du 03/11) : l'accès conditionnel Entra ajoute au jeton le contexte
// d'authentification « MFA requis » (claim acrs) ; l'API refuse un jeton qui ne le porte pas.
describe('preuve du MFA dans le jeton (acrs)', () => {
  const avecMfa = async () => {
    const i = await configDeTest(...I);
    return { ...i, config: { ...i.config, contexteMfa: 'c1' } };
  };

  test('accepte un jeton qui porte le contexte exigé', async () => {
    const i = await avecMfa();
    const jeton = await signer(i.privee, I[1], I[2], 'ing-1', '5m', { acrs: ['c1'] });
    assert.equal((await verifierJeton(`Bearer ${jeton}`, i.config)).sub, 'ing-1');
  });

  test('refuse un jeton obtenu sans MFA (claim acrs absente)', async () => {
    const i = await avecMfa();
    const jeton = await signer(i.privee, I[1], I[2]);
    await assert.rejects(verifierJeton(`Bearer ${jeton}`, i.config), /sans MFA/);
  });

  test('refuse un jeton qui porte un autre contexte, ou un acrs mal formé', async () => {
    const i = await avecMfa();
    for (const acrs of [['c2'], 'c1', []]) {
      const jeton = await signer(i.privee, I[1], I[2], 'u', '5m', { acrs });
      await assert.rejects(verifierJeton(`Bearer ${jeton}`, i.config), /sans MFA/);
    }
  });

  test('sans contexte configuré, le contrôle ne s’applique pas (développement)', async () => {
    const i = await configDeTest(...I);
    const jeton = await signer(i.privee, I[1], I[2], 'u');
    assert.equal((await verifierJeton(`Bearer ${jeton}`, i.config)).sub, 'u');
  });

  test('chargerConfigAnnuaire lit ENTRA_INTERNE_MFA_ACRS', () => {
    const env = { ENTRA_INTERNE_ISSUER: 'https://orvaine.test', ENTRA_INTERNE_AUDIENCE: 'a', ENTRA_INTERNE_JWKS_URI: 'https://orvaine.test/k.json' };
    assert.equal(chargerConfigAnnuaire('interne', env).contexteMfa, undefined);
    assert.equal(chargerConfigAnnuaire('interne', { ...env, ENTRA_INTERNE_MFA_ACRS: 'c1' }).contexteMfa, 'c1');
  });
});

// Garde-fous de démarrage en production (config.ts) : l'API refuse de démarrer plutôt que d'accepter
// des jetons sans MFA ou des connexions simulées.
describe('démarrage en production', async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const configJs = fileURLToPath(new URL('../dist/config.js', import.meta.url));
  const base = {
    PATH: process.env.PATH, NODE_ENV: 'production', DATABASE_URL: 'postgres://x@localhost/x',
    ENTRA_INTERNE_ISSUER: 'https://orvaine.test', ENTRA_INTERNE_AUDIENCE: 'a', ENTRA_INTERNE_JWKS_URI: 'https://orvaine.test/k.json',
    // autres garde-fous de production satisfaits, pour isoler celui qui est testé
    STORAGE_MODE: 'azure', AZURE_STORAGE_ACCOUNT: 'phoenixtest', LINK_SECRET: 'y'.repeat(32),
  };
  const demarrer = (env) => spawnSync(process.execPath, ['-e', `require(${JSON.stringify(configJs)})`], { env, encoding: 'utf8', cwd: '/' });

  test('refuse AUTH_MODE=dev en production', () => {
    const r = demarrer({ ...base, AUTH_MODE: 'dev', DEV_JWT_SECRET: 'x'.repeat(32), ESPACE: 'interne' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /AUTH_MODE=dev est interdit en production/);
  });

  test('refuse une API interne sans contexte MFA exigé', () => {
    const r = demarrer({ ...base, AUTH_MODE: 'entra', ESPACE: 'interne' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /ENTRA_INTERNE_MFA_ACRS manquant/);
  });

  test('démarre avec le contexte MFA configuré', () => {
    const r = demarrer({ ...base, AUTH_MODE: 'entra', ESPACE: 'interne', ENTRA_INTERNE_MFA_ACRS: 'c1' });
    assert.equal(r.status, 0, r.stderr);
  });

  test("l'API fournisseur démarre sans contexte MFA (External ID : à confirmer)", () => {
    const r = demarrer({ ...base, AUTH_MODE: 'entra', ESPACE: 'fournisseur' });
    assert.equal(r.status, 0, r.stderr);
  });
});
