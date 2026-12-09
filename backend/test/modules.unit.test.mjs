// Charge chaque module compilé de l'API. Deux buts : détecter un module qui ne se charge plus (dépendance
// circulaire, décorateur invalide) et rendre la couverture honnête, car Node ne compte que les fichiers
// chargés : sans ce test, les contrôleurs absents des tests unitaires disparaîtraient du total.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://inutilise@127.0.0.1:1/inutilise',
  LINK_SECRET: 's'.repeat(40),
  STORAGE_MODE: 'local',
  AUTH_MODE: 'dev',
  DEV_JWT_SECRET: 'd'.repeat(40),
  ESPACE: 'tous',
});

const require = createRequire(import.meta.url);
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const modules = readdirSync(DIST, { recursive: true })
  .filter((f) => f.endsWith('.js') && !f.endsWith('.spec.js'))
  .map((f) => join(DIST, f))
  .filter((f) => relative(DIST, f).split(sep).join('/') !== 'main.js'); // main.js démarre le serveur

test('le code compilé contient les contrôleurs attendus', () => {
  assert.ok(modules.length >= 25, `${modules.length} modules seulement`);
});

for (const m of modules) {
  test(`se charge : ${relative(DIST, m).split(sep).join('/')}`, () => {
    assert.doesNotThrow(() => require(m));
  });
}
