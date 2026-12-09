// Exports CSV (comparaison, journal, package) : neutralisation des formules (OWASP « CSV Injection », CWE-1236).
// Sans base de données ; utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { celluleCsv, documentCsv } = require('../dist/common/csv.js');

describe('cellule CSV', () => {
  test('neutralise les cellules qui commencent par =, +, -, @, une tabulation ou un retour chariot', () => {
    assert.equal(celluleCsv('=HYPERLINK("http://x","clic")'), `"'=HYPERLINK(""http://x"",""clic"")"`);
    assert.equal(celluleCsv('+cmd|calc'), `"'+cmd|calc"`);
    assert.equal(celluleCsv('-2+3+cmd'), `"'-2+3+cmd"`);
    assert.equal(celluleCsv('@SUM(A1)'), `"'@SUM(A1)"`);
    assert.equal(celluleCsv('\t=1+1'), `"'\t=1+1"`);
    assert.equal(celluleCsv('\r=1+1'), `"'\r=1+1"`);
  });

  test('ne touche ni aux nombres ni au texte ordinaire', () => {
    assert.equal(celluleCsv(-12.5), '"-12.5"');
    assert.equal(celluleCsv('-1250.00'), '"-1250.00"'); // numeric de PostgreSQL, renvoyé en texte
    assert.equal(celluleCsv('+3,5'), '"+3,5"');
    assert.equal(celluleCsv('1e-3'), '"1e-3"');
    assert.equal(celluleCsv('Fournisseur = Acme'), '"Fournisseur = Acme"');
    assert.equal(celluleCsv('2026-11-30T17:36:00.000Z'), '"2026-11-30T17:36:00.000Z"');
    assert.equal(celluleCsv(null), '""');
    assert.equal(celluleCsv(undefined), '""');
  });

  test('document : BOM, « ; » et CRLF', () => {
    assert.equal(documentCsv([['a', '=b'], [1, null]]), `﻿"a";"'=b"\r\n"1";""`);
  });
});
