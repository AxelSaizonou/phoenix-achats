// Configuration de l'API : garde-fous de démarrage et réglages par défaut (E-93, E-94, E-115, R-DEV-05).
// Chaque cas lance un processus Node neuf, car config.ts valide l'environnement au chargement.
// Les variables vides masquent celles d'un éventuel .env local. Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'config.js');
const BASE = {
  PATH: process.env.PATH,
  DATABASE_URL: 'postgres://inutile@127.0.0.1:1/phoenix',
  LINK_SECRET: 'cle_de_liens_de_test_unitaire_0123456789',
  DEV_JWT_SECRET: 'secret_de_test_unitaire_0123456789abcdef',
  LIEN_MODE: '',
  ENTRA_INTERNE_MFA_ACRS: '',
  CONTAINER_APP_NAME: '',
};
const PROD = { NODE_ENV: 'production', AUTH_MODE: 'entra', STORAGE_MODE: 'azure', ESPACE: 'interne', ENTRA_INTERNE_MFA_ACRS: 'c1' };

function charger(env, afficher) {
  const code = afficher
    ? `const c = require(${JSON.stringify(CONFIG)}); console.log(JSON.stringify(${afficher}));`
    : `require(${JSON.stringify(CONFIG)})`;
  return spawnSync(process.execPath, ['-e', code], { env: { ...BASE, ...env }, encoding: 'utf8' });
}
const valeur = (env, afficher) => {
  const r = charger(env, afficher);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
};
const refuse = (env, motif) => {
  const r = charger(env);
  assert.notEqual(r.status, 0, 'le démarrage aurait dû être refusé');
  assert.match(r.stderr, motif);
};

describe('garde-fous de démarrage', () => {
  test('production complète et cohérente : acceptée (témoin)', () => {
    assert.equal(charger(PROD).status, 0, charger(PROD).stderr);
  });
  test('chaîne de connexion à la base absente', () => refuse({ DATABASE_URL: '' }, /DATABASE_URL manquant/));
  test('valeur hors liste pour un réglage', () => refuse({ ESPACE: 'autre' }, /Configuration invalide/));
  test('connexion simulée interdite en production', () => refuse({ ...PROD, AUTH_MODE: 'dev' }, /AUTH_MODE=dev est interdit en production/));
  test('connexion simulée avec un secret trop court', () => refuse({ AUTH_MODE: 'dev', DEV_JWT_SECRET: 'court' }, /DEV_JWT_SECRET/));
  test('API interne en production sans preuve du MFA', () => refuse({ ...PROD, ENTRA_INTERNE_MFA_ACRS: '' }, /ENTRA_INTERNE_MFA_ACRS manquant/));
  test('API fournisseur en production : le MFA interne n’est pas exigé', () => {
    const r = charger({ ...PROD, ESPACE: 'fournisseur', ENTRA_INTERNE_MFA_ACRS: '' });
    assert.equal(r.status, 0, r.stderr);
  });
  test('un seul processus pour les deux espaces, interdit en production (E-93)', () => refuse({ ...PROD, ESPACE: 'tous' }, /ESPACE=tous est réservé/));
  test('API fournisseur avec lien direct au stockage, interdit (E-94)', () => refuse({ ...PROD, ESPACE: 'fournisseur', LIEN_MODE: 'sas' }, /LIEN_MODE=sas est interdit/));
  test('stockage local interdit en production', () => refuse({ ...PROD, STORAGE_MODE: 'local' }, /STORAGE_MODE=local est réservé/));
  test('liens servis par l’API sans clé de signature suffisante', () => refuse({ AUTH_MODE: 'dev', LINK_SECRET: 'court' }, /LINK_SECRET/));
});

describe('réglages calculés', () => {
  test('espaces actifs selon ESPACE', () => {
    assert.deepEqual(valeur({ AUTH_MODE: 'dev', ESPACE: 'tous' }, 'c.espacesActifs'), ['interne', 'fournisseur']);
    assert.deepEqual(valeur({ AUTH_MODE: 'dev', ESPACE: 'interne' }, 'c.espacesActifs'), ['interne']);
    assert.equal(valeur({ AUTH_MODE: 'dev', ESPACE: 'fournisseur' }, 'c.espaceActif("interne")'), false);
  });
  test('liens : par l’API en local et pour le fournisseur, directs pour l’interne sur Azure (E-94)', () => {
    assert.equal(valeur({ AUTH_MODE: 'dev', STORAGE_MODE: 'local', ESPACE: 'interne' }, 'c.lienParApi'), true);
    assert.equal(valeur({ AUTH_MODE: 'entra', STORAGE_MODE: 'azure', ESPACE: 'interne' }, 'c.lienParApi'), false);
    assert.equal(valeur({ AUTH_MODE: 'entra', STORAGE_MODE: 'azure', ESPACE: 'fournisseur' }, 'c.lienParApi'), true);
    assert.equal(valeur({ AUTH_MODE: 'entra', STORAGE_MODE: 'azure', ESPACE: 'interne', LIEN_MODE: 'api' }, 'c.lienParApi'), true);
  });
  test('délais maximum par défaut (E-115)', () => {
    assert.deepEqual(
      valeur({ AUTH_MODE: 'dev' }, '[c.config.DB_REQUETE_DELAI_MS, c.config.DB_CONNEXION_DELAI_MS, c.config.DB_TRANSACTION_INACTIVE_DELAI_MS, c.config.HTTP_DELAI_MS]'),
      [15000, 5000, 30000, 10000],
    );
  });
  test('origines CORS : liste nettoyée', () => {
    assert.deepEqual(valeur({ AUTH_MODE: 'dev', CORS_ORIGINS: ' http://a , http://b,' }, 'c.origines'), ['http://a', 'http://b']);
  });
});
