// Connexion simulée hors poste local (pôle Cyber, 07/11) : sans base ni API démarrée.
// Chaque cas lance un processus Node neuf, car config.ts valide l'environnement au chargement.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const BASE = {
  PATH: process.env.PATH,
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://inutile@127.0.0.1:1/phoenix',
  DEV_JWT_SECRET: 'secret_de_test_unitaire_0123456789abcdef',
  LINK_SECRET: 'cle_de_liens_de_test_unitaire_0123456789',
};

function charger(env, code = `require(${JSON.stringify(join(dist, 'config.js'))})`) {
  return spawnSync(process.execPath, ['-e', code], { env: { ...BASE, ...env }, encoding: 'utf8' });
}

test('poste local : AUTH_MODE=dev accepté (témoin)', () => {
  const r = charger({ AUTH_MODE: 'dev' });
  assert.equal(r.status, 0, r.stderr);
});

test('Azure Container Apps : AUTH_MODE=dev refusé au démarrage', () => {
  const r = charger({ AUTH_MODE: 'dev', CONTAINER_APP_NAME: 'ca-phoenix-api-fournisseur' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /AUTH_MODE=dev refusé sur Azure/);
});

test('stockage Azure configuré : AUTH_MODE=dev refusé au démarrage', () => {
  const r = charger({ AUTH_MODE: 'dev', STORAGE_MODE: 'azure', AZURE_STORAGE_ACCOUNT: 'stphoenixdev' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /AUTH_MODE=dev refusé sur Azure/);
});

test('Azure : exception explicite seulement avec la valeur exacte', () => {
  assert.notEqual(charger({ AUTH_MODE: 'dev', CONTAINER_APP_NAME: 'x', AUTH_DEV_SUR_AZURE: 'oui' }).status, 0);
  const r = charger({ AUTH_MODE: 'dev', CONTAINER_APP_NAME: 'x', AUTH_DEV_SUR_AZURE: 'donnees-fictives-uniquement' });
  assert.equal(r.status, 0, r.stderr);
});

test('Azure en mode entra : non concerné par la garde (témoin)', () => {
  const r = charger({ AUTH_MODE: 'entra', CONTAINER_APP_NAME: 'x' });
  assert.doesNotMatch(r.stderr ?? '', /AUTH_MODE=dev refusé/);
});

test('liste des comptes simulés : chaque API ne propose que ses propres comptes', () => {
  const code = `const { filtreComptesDev } = require(${JSON.stringify(join(dist, 'auth', 'session.controller.js'))});
    console.log(JSON.stringify(['fournisseur', 'interne', 'tous'].map(filtreComptesDev)));`;
  const r = charger({ AUTH_MODE: 'dev' }, code);
  assert.equal(r.status, 0, r.stderr);
  const [fou, int, tous] = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(fou, `u.role_defaut = 'FOU'`);
  assert.equal(int, `u.role_defaut <> 'FOU'`);
  assert.equal(tous, 'true');
});
