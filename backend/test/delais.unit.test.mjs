// Délai de livraison ramené en semaines (amélioration 9 du 20/11) : formats des offres en semaines, jours et mois,
// fourchettes (borne haute retenue), « ARO », texte illisible. Sans base de données ; utilise le code compilé.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { delaiEnSemaines } = require('../dist/common/delais.js');
const s = (t) => delaiEnSemaines(t)?.semaines ?? null;

describe('délai en semaines', () => {
  test('semaines, en anglais et en français', () => {
    assert.equal(s('15 weeks'), 15);
    assert.equal(s('1 week'), 1);
    assert.equal(s('12 semaines'), 12);
    assert.equal(s('Délai : 6 sem.'), 6);
  });
  test('jours et mois convertis', () => {
    assert.equal(s('21 days'), 3);
    assert.equal(s('45 jours'), 6.4);
    assert.equal(s('3 mois'), 13);
    assert.equal(s('2 months'), 8.7);
  });
  test('fourchette : la borne haute, l’engagement le moins favorable', () => {
    const d = delaiEnSemaines('8-10 weeks ARO');
    assert.deepEqual([d.min, d.max, d.semaines, d.aro], [8, 10, 10, true]);
    assert.equal(s('6 à 8 semaines'), 8);
    assert.equal(s('4 to 6 weeks'), 6);
  });
  test('texte illisible ou vide : aucune valeur inventée', () => {
    for (const t of [null, undefined, '', 'à convenir', '12', '10 boîtes', '10-8 weeks']) assert.equal(delaiEnSemaines(t), null, String(t));
  });
});
