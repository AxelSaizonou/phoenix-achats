// Langue de l'interface (langue.ts) et dictionnaire anglais (i18n/en.ts).
// Lancer : npm run test:langue -w frontend
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { buildSync } from 'esbuild';

// langue.ts importe le dictionnaire sans extension (comme le reste du portail) : passage par esbuild
const { outputFiles } = buildSync({ entryPoints: [fileURLToPath(new URL('../src/langue.ts', import.meta.url))], bundle: true, format: 'esm', write: false, platform: 'node' });
const { t, traduireTable, langue } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const dico = (f) => import('data:text/javascript;base64,' + Buffer.from(buildSync({ entryPoints: [fileURLToPath(new URL(`../src/i18n/${f}`, import.meta.url))], format: 'esm', write: false }).outputFiles[0].text).toString('base64'));
const EN = { ...(await dico('en.ts')).EN, ...(await dico('en-interne.ts')).EN_INTERNE };

const src = fileURLToPath(new URL('../src/', import.meta.url));
const fichiers = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'i18n' ? [] : fichiers(p)) : /\.tsx?$/.test(n) ? [p] : []; });
const code = fichiers(src).map((f) => readFileSync(f, 'utf8')).join('\n');

describe('langue : choix et traduction', () => {
  test('français par défaut (aucun choix enregistré) : le texte du code est rendu tel quel', () => {
    assert.equal(langue, 'fr');
    assert.equal(t('Se connecter'), 'Se connecter');
    assert.equal(t('Texte absent du dictionnaire'), 'Texte absent du dictionnaire');
  });
  test('paramètres remplacés, paramètre inconnu laissé visible', () => {
    assert.equal(t('Aperçu limité aux {n} premières pages sur {total}.', { n: 80, total: 120 }), 'Aperçu limité aux 80 premières pages sur 120.');
    assert.equal(t('{a} et {b}', { a: 1 }), '1 et {b}');
  });
  test('tables de libellés : inchangées en français, couleurs gardées', () => {
    const table = { OUVERT: ['Ouvert', 'amber'] };
    assert.deepEqual(traduireTable(table), table);
  });
});

describe('dictionnaire anglais', () => {
  test('chaque clé existe telle quelle dans le code du portail (pas de faute de frappe)', () => {
    const absentes = Object.keys(EN).filter((k) => !code.includes(`'${k.replace(/'/g, "\\'")}'`) && !code.includes(`"${k}"`) && !code.includes(`>${k}<`));
    assert.deepEqual(absentes, []);
  });
  test('mêmes paramètres {…} en français et en anglais', () => {
    const p = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const [fr, en] of Object.entries(EN)) assert.equal(p(en), p(fr), fr);
  });
  test('aucune traduction vide', () => {
    for (const [fr, en] of Object.entries(EN)) assert.ok(en.trim(), fr);
  });
});
