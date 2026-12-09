// E-66, US-28 · Aide à la saisie des tags : lecture des conventions relevées dans l'inventaire AS-IS.
// Lancer : npm run test:nomenclature -w frontend
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../src/nomenclature.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { lireTag } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('règle D5 et P&ID : chaque partie expliquée', () => {
  const l = lireTag('42CWS-FAN-040A');
  assert.equal(l.convention, 'Règle D5 et P&ID (client)');
  assert.deepEqual(l.parties.map((p) => p.segment), ['21', 'CWS', 'FAN', '040', 'A']);
  assert.match(l.parties[1].sens, /refroidissement/);
  assert.match(l.parties[2].sens, /ventilateur/);
  assert.equal(l.avertissements.length, 0);
});

test('sous-élément du P&ID (-EMT1) reconnu', () => {
  assert.deepEqual(lireTag('42CWS-FAN-040B-EMT1').parties.map((p) => p.segment), ['21', 'CWS', 'FAN', '040', 'B', 'EMT1']);
});

test('incohérence relevée dans l’AS-IS : PMP (pompe) avec FAN (ventilateur)', () => {
  const l = lireTag('42PMP-FAN-001');
  assert.equal(l.convention, 'Règle D5 et P&ID (client)');
  assert.match(l.avertissements[0], /incohérente/);
});

test('convention ISA d’Orvaine : M-201A et LT-2101', () => {
  const m = lireTag('M-201A');
  assert.equal(m.convention, 'ISA (Orvaine Industrie ou autre client)');
  assert.deepEqual(m.parties.map((p) => p.segment), ['M', '201', 'A']);
  assert.match(m.parties[0].sens, /moteur/);
  assert.match(lireTag('LT-2101').parties[1].sens, /boucle 101/);
});

test('saisie en minuscules et avec espaces : même lecture', () => {
  assert.equal(lireTag(' m-201a ').convention, 'ISA (Orvaine Industrie ou autre client)');
});

test('écriture inconnue : acceptée, avec le format attendu', () => {
  const l = lireTag('MOT_MOTOR_START');
  assert.equal(l.convention, null);
  assert.match(l.format, /42CWS-FAN-040A/);
  assert.match(l.avertissements[0], /gardé tel quel/);
});

test('saisie vide : aucune aide affichée', () => {
  assert.deepEqual(lireTag('  ').parties, []);
});
