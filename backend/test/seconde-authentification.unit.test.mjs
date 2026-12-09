// Seconde authentification avant l'export d'un package (US-27, TR-37 ; écart de la recette du 18/11).
// Sans base : la règle est une fonction pure de l'API (auth/seconde-authentification.ts).
// Le parcours réel (jeton trop ancien refusé, jeton frais accepté) est dans journal.test.mjs.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

process.env.DATABASE_URL ??= 'postgres://inutilise@127.0.0.1:1/inutilise';
process.env.LINK_SECRET ??= 's'.repeat(40);

const require = createRequire(import.meta.url);
const { exigerSecondeAuthentification, CODE_SECONDE_AUTHENTIFICATION } = require('../dist/auth/seconde-authentification.js');
const { config } = require('../dist/config.js');
const { ForbiddenException } = require('@nestjs/common');

const MAINTENANT = Date.UTC(2026, 10, 29, 12, 0, 0);
const s = (ms) => Math.floor(ms / 1000);
const compte = (extra) => ({ id: 1, role: 'PM', habilitation: null, organisationId: 1, nom: 'Test', prenom: null, espace: 'interne', ...extra });
const codeDe = (f) => {
  try { f(); } catch (e) { assert.ok(e instanceof ForbiddenException, 'refus 403, jamais 401 (un 401 déconnecterait le portail)'); return e.getResponse().code; }
  return null;
};
const sauvegarde = { ...config };
afterEach(() => Object.assign(config, sauvegarde));

test('mode dev : une connexion récente (moins de 10 min) suffit', () => {
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'dev', authentifieLe: s(MAINTENANT) - 9 * 60 }), MAINTENANT)), null);
});

test('mode dev : une connexion de plus de 10 min est refusée avec le code attendu par le portail', () => {
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'dev', authentifieLe: s(MAINTENANT) - 11 * 60 }), MAINTENANT)), CODE_SECONDE_AUTHENTIFICATION);
});

test('mode dev : un jeton sans heure de connexion (ancien format) ou daté du futur est refusé', () => {
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'dev', authentifieLe: null }), MAINTENANT)), CODE_SECONDE_AUTHENTIFICATION);
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'dev', authentifieLe: s(MAINTENANT) + 3600 }), MAINTENANT)), CODE_SECONDE_AUTHENTIFICATION);
});

test('mode dev : le délai suit EXPORT_AUTH_RECENTE_MIN', () => {
  config.EXPORT_AUTH_RECENTE_MIN = 2;
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'dev', authentifieLe: s(MAINTENANT) - 3 * 60 }), MAINTENANT)), CODE_SECONDE_AUTHENTIFICATION);
});

test('mode entra : le jeton doit porter le contexte dédié ; le seul MFA de connexion ne suffit pas', () => {
  config.ENTRA_INTERNE_EXPORT_ACRS = 'c2';
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'entra', acrs: ['c1'] }), MAINTENANT)), CODE_SECONDE_AUTHENTIFICATION);
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'entra', acrs: ['c1', 'c2'] }), MAINTENANT)), null);
});

test('mode entra : sans contexte configuré, l’export est refusé (jamais d’export sans preuve)', () => {
  config.ENTRA_INTERNE_EXPORT_ACRS = undefined;
  assert.equal(codeDe(() => exigerSecondeAuthentification(compte({ modeAuth: 'entra', acrs: ['c1', 'c2'] }), MAINTENANT)), 'SECONDE_AUTHENTIFICATION_NON_CONFIGUREE');
});
