// Recherche, dans le texte d'une page PDF, des valeurs préremplies par le service Python (surlignage.ts).
// Lancer : npm run test:surlignage -w frontend
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fusionnerLignes, localiser, trouverPassage, variantes } from '../src/surlignage.ts';

// Morceau de texte à la manière de PDF.js : police de 10, 5 unités par caractère
const m = (str, x, y = 700) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10 });

describe('surlignage : retrouver la valeur lue par Python', () => {
  test('valeur dans un seul morceau : cadre sur les caractères de la valeur seulement', () => {
    const r = trouverPassage([m('Prix total : 48 200 EUR', 100)], '48 200');
    assert.equal(r.length, 1);
    assert.equal(r[0][0], 100 + 13 * 5); // « Prix total : » = 13 caractères avant
    assert.equal(r[0][2], 100 + 19 * 5); // jusqu'au dernier « 0 » inclus
  });
  test('espaces différents (insécables, fins, absents) et casse ignorés', () => {
    assert.ok(trouverPassage([m('Délai : 12 semaines', 50)], '12 semaines'));
    assert.ok(trouverPassage([m('LEAD TIME 8 WEEKS ARO', 50)], '8 weeks ARO'));
    assert.ok(trouverPassage([m('48200', 50)], '48 200'));
  });
  test('valeur coupée entre plusieurs morceaux de la même ligne : un seul cadre', () => {
    const r = trouverPassage([m('Offre n° ', 10), m('VD-2026', 55), m('-0147', 90)], 'VD-2026-0147');
    assert.equal(r.length, 1);
    assert.equal(r[0][0], 55);
    assert.equal(r[0][2], 90 + 5 * 5);
  });
  test('valeur sur deux lignes : deux cadres', () => {
    const r = trouverPassage([m('Voltara Drives', 10, 700), m('GmbH', 10, 686)], 'Voltara Drives GmbH');
    assert.equal(r.length, 2);
  });
  test('absente : null ; recherche vide : null', () => {
    assert.equal(trouverPassage([m('Rien ici', 0)], '12 semaines'), null);
    assert.equal(trouverPassage([m('Rien ici', 0)], '   '), null);
  });
  test('première occurrence seulement', () => {
    const r = trouverPassage([m('EXW Bruxelles', 0, 700), m('EXW Bruxelles', 0, 600)], 'EXW Bruxelles');
    assert.equal(r.length, 1);
    assert.equal(r[0][1] > 650, true);
  });
  test('devise : Python écrit EUR pour « € », on cherche aussi le symbole', () => {
    assert.deepEqual(variantes('DEVISE', 'EUR'), ['EUR', '€']);
    assert.deepEqual(variantes('PRIX_TOTAL', 'EUR'), ['EUR']);
    assert.ok(localiser([m('Montant : 48 200 €', 0)], 'DEVISE', 'EUR'));
    assert.equal(localiser([m('Montant : 48 200 €', 0)], 'PRIX_TOTAL', 'EUR'), null);
  });
  test('police proportionnelle : la mesure du navigateur place le cadre, ramenée à la largeur du morceau', () => {
    // « ii » étroits puis « WW » larges : à parts égales, « WW » commencerait à la moitié ; mesuré, bien plus à droite
    const mesure = (t) => [...t].reduce((s, c) => s + (c === 'i' ? 1 : 4), 0);
    const mo = { str: 'iiWW', transform: [10, 0, 0, 10, 0, 0], width: 100, height: 10 };
    assert.equal(trouverPassage([mo], 'WW')[0][0], 50);
    assert.equal(trouverPassage([mo], 'WW', mesure)[0][0], 100 * 2 / 10);
    assert.equal(trouverPassage([mo], 'WW', mesure)[0][2], 100);
  });
  test('fusion des rectangles d’une même ligne', () => {
    assert.equal(fusionnerLignes([[0, 0, 10, 10], [12, 1, 20, 10], [0, 30, 5, 40]]).length, 2);
  });
});
