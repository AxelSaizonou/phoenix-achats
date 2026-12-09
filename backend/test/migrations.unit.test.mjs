// Migrations versionnées (E-128) : règles sur les fichiers, sans base de données.
// Le passage réel d'une base v1.12 à la version courante est prouvé par scripts/tester-migrations.sh.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { aAppliquer, controlerFichiers, empreinte, lireDossier } from '../scripts/migrations.mjs';

const f = (fichier, sql = 'SELECT 1;') => ({ fichier, sql });
const lots = () => controlerFichiers([f('0002_b.sql'), f('0001_a.sql', 'SELECT 2;')]);
const inscrite = (m) => ({ numero: m.numero, nom: m.nom, empreinte_sha256: m.empreinte });

describe('fichiers de migration', () => {
  test('triés par numéro', () => assert.deepEqual(lots().map((m) => m.numero), [1, 2]));
  test('nom invalide refusé', () => {
    for (const n of ['1_a.sql', '0001-a.sql', '0001_A.sql']) assert.throws(() => controlerFichiers([f(n)]), /Nom de migration invalide/, n);
  });
  test('trou ou doublon dans la numérotation refusé', () => {
    assert.throws(() => controlerFichiers([f('0001_a.sql'), f('0003_c.sql')]), /Numérotation incorrecte/);
    assert.throws(() => controlerFichiers([f('0001_a.sql'), f('0001_b.sql')]), /Numérotation incorrecte/);
    assert.throws(() => controlerFichiers([f('0002_a.sql')]), /Numérotation incorrecte/);
  });
  test('une migration ne ferme pas la transaction du script', () => {
    for (const sql of ['BEGIN;', 'select 1;\ncommit;', 'ROLLBACK ;']) assert.throws(() => controlerFichiers([f('0001_a.sql', sql)]), /pas de BEGIN/, sql);
  });
  test('le BEGIN d’un bloc PL/pgSQL reste permis', () => {
    assert.equal(controlerFichiers([f('0001_a.sql', 'DO $$\nBEGIN\n  PERFORM 1;\nEND $$;')]).length, 1);
  });
  test('l’empreinte ne dépend pas des fins de ligne', () => assert.equal(empreinte('a\r\nb'), empreinte('a\nb')));
  test('le dossier du dépôt est valide et commence à 0001', () => {
    assert.equal(lireDossier(fileURLToPath(new URL('../../database/migrations', import.meta.url)))[0].numero, 1);
  });
});

describe('comparaison avec la base', () => {
  test('base sans suivi (v1.12) : tout est à appliquer', () => assert.equal(aAppliquer(lots(), []).length, 2));
  test('renvoie seulement ce qui manque', () => {
    const l = lots();
    assert.deepEqual(aAppliquer(l, [inscrite(l[0])]).map((m) => m.numero), [2]);
  });
  test('base à jour : rien à faire', () => {
    const l = lots();
    assert.equal(aAppliquer(l, l.map(inscrite)).length, 0);
  });
  test('un fichier modifié après application est refusé', () => {
    const l = lots();
    assert.throws(() => aAppliquer(l, [{ ...inscrite(l[0]), empreinte_sha256: 'f'.repeat(64) }]), /modifiée après son application/);
  });
  test('un fichier appliqué mais disparu est refusé', () => {
    assert.throws(() => aAppliquer(lots(), [{ numero: 9, nom: 'x', empreinte_sha256: 'f'.repeat(64) }]), /fichier est absent/);
  });
  test('une migration sautée est refusée', () => {
    const l = lots();
    assert.throws(() => aAppliquer(l, [inscrite(l[1])]), /plus récente/);
  });
});
