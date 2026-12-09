// A4 (réunion du 04/11) · Montants lisibles pendant la saisie : espace des milliers, virgule décimale.
// Lancer : npm run test:montants -w frontend
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../src/montants.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { formaterMontant, formaterNombre, lireMontant } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('un million se lit 1 000 000', () => {
  assert.equal(formaterMontant('1000000'), '1 000 000');
  assert.equal(lireMontant('1 000 000'), 1000000);
});

test('valeur de l’API avec point décimal : 51801.75 → 51 801,75', () => {
  assert.equal(formaterMontant('51801.75'), '51 801,75');
  assert.equal(formaterMontant(84042), '84 042');
  assert.equal(lireMontant('51 801,75'), 51801.75);
});

test('saisie en cours : virgule ou point, deux décimales au plus', () => {
  assert.equal(formaterMontant('1234,'), '1 234,');
  assert.equal(formaterMontant('1234.5'), '1 234,5');
  assert.equal(formaterMontant('1234,567'), '1 234,56');
  assert.equal(formaterMontant('12 34 5'), '12 345');
});

test('caractères parasites ignorés, zéros de tête retirés, vide = null', () => {
  assert.equal(formaterMontant('€ 0012a3'), '123');
  assert.equal(formaterMontant(''), '');
  assert.equal(formaterMontant(null), '');
  assert.equal(lireMontant(''), null);
  assert.equal(lireMontant('  '), null);
});

test('grandeur technique : milliers, signe moins, plus de deux décimales', () => {
  assert.equal(formaterNombre('10000'), formaterMontant('10000'));
  assert.equal(lireMontant(formaterNombre('10000')), 10000);
  assert.equal(lireMontant(formaterNombre('-1500,5')), -1500.5);
  assert.equal(lireMontant(formaterNombre('0,12345')), 0.12345);
  assert.equal(formaterNombre('-'), '-');
  assert.equal(lireMontant('-'), null);
});
