// Briques communes de l'API : validation des entrées, contexte d'un objet, réception d'un fichier, dépôt au stockage.
// Sans base de données. Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';

const STOCKAGE = mkdtempSync(join(tmpdir(), 'phoenix-socle-'));
Object.assign(process.env, {
  DATABASE_URL: 'postgres://inutilise@127.0.0.1:1/inutilise',
  LINK_SECRET: 's'.repeat(40),
  STORAGE_MODE: 'local',
  STORAGE_DIR: STOCKAGE,
});

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { z } = require('zod');
const { BadRequestException, ConflictException, NotFoundException } = require('@nestjs/common');
const v = require('../dist/common/validation.js');
const { contexte } = require('../dist/common/contexte.js');
const { Televersement } = require('../dist/common/televersement.js');
const { StockageService } = require('../dist/fichiers/stockage.service.js');

/** Récupère le contrôle posé par @Corps ou @Filtres sur un paramètre, tel que NestJS l'appellera. */
function controle(decorateur) {
  class Cible { methode() {} }
  decorateur(Cible.prototype, 'methode', 0);
  const meta = Reflect.getMetadata('__routeArguments__', Cible, 'methode');
  return Object.values(meta)[0].pipes[0];
}

describe('validation : corps et filtres de requête', () => {
  const schema = z.object({ nom: v.texte(2, 5), age: v.id.optional() });
  test('une entrée valide est renvoyée nettoyée', () => {
    assert.deepEqual(controle(v.Corps(schema)).transform({ nom: '  abc ' }), { nom: 'abc' });
    assert.deepEqual(controle(v.Filtres(schema)).transform({ nom: 'abc', age: '4' }), { nom: 'abc', age: 4 });
  });
  test('une entrée invalide : 400, code VALIDATION, champ nommé', () => {
    assert.throws(() => controle(v.Corps(schema)).transform({ nom: 'x' }), (e) => {
      assert.ok(e instanceof BadRequestException);
      assert.equal(e.getResponse().code, 'VALIDATION');
      assert.match(e.getResponse().message, /nom : obligatoire/);
      return true;
    });
  });
  test('un corps absent est traité comme vide, donc refusé si un champ est obligatoire', () => {
    assert.throws(() => controle(v.Corps(schema)).transform(undefined), BadRequestException);
  });
  test('identifiant d’adresse : entier seulement', async () => {
    assert.equal(await v.Id.transform('12', { type: 'param' }), 12);
    await assert.rejects(v.Id.transform('12x', { type: 'param' }), BadRequestException);
  });
  test('texte : espaces retirés, bornes appliquées', () => {
    assert.equal(v.texte(1, 3).parse(' ab '), 'ab');
    assert.equal(v.texte(1, 3).safeParse('abcd').success, false);
    assert.equal(v.texte().safeParse('   ').success, false);
  });
  test('texte facultatif : une chaîne vide vaut « absent »', () => {
    assert.equal(v.texteOpt().parse('   '), undefined);
    assert.equal(v.texteOpt().parse(' a '), 'a');
    assert.equal(v.texteOpt(2).safeParse('abc').success, false);
  });
  test('id : strictement positif', () => {
    assert.equal(v.id.parse('3'), 3);
    for (const x of ['0', '-1', '1.5', 'a']) assert.equal(v.id.safeParse(x).success, false, x);
  });
  test('montant : positif ou nul, plafonné', () => {
    assert.equal(v.montant.parse('0'), 0);
    assert.equal(v.montant.safeParse(-1).success, false);
    assert.equal(v.montant.safeParse(1e13).success, false);
  });
  test('classification : quatre niveaux seulement', () => {
    assert.equal(v.classification.parse('SECRET'), 'SECRET');
    assert.equal(v.classification.safeParse('secret').success, false);
  });
  test('date : format AAAA-MM-JJ', () => {
    assert.equal(v.dateIso.parse('2026-12-06'), '2026-12-06');
    assert.equal(v.dateIso.safeParse('06/12/2026').success, false);
  });
  test('la documentation OpenAPI se construit depuis les schémas', () => {
    class Cible { methode() {} }
    const d = Object.getOwnPropertyDescriptor(Cible.prototype, 'methode');
    assert.doesNotThrow(() => v.DocCorps(schema)(Cible.prototype, 'methode', d));
    assert.doesNotThrow(() => v.DocFiltres(schema)(Cible.prototype, 'methode', d));
  });
});

describe('contexte : projet d’un objet, pour le contrôle d’accès', () => {
  test('objet trouvé : ses informations, avec la requête et l’identifiant demandés', async () => {
    let appel;
    const tx = { one: async (sql, p) => { appel = { sql, p }; return { projet_id: 4 }; } };
    assert.deepEqual(await contexte(tx, 'rfq', 9), { projet_id: 4 });
    assert.match(appel.sql, /FROM rfq/);
    assert.deepEqual(appel.p, [9]);
  });
  test('objet absent : 404 avec son nom lisible', async () => {
    const tx = { one: async () => undefined };
    await assert.rejects(contexte(tx, 'offre', 1), (e) => e instanceof NotFoundException && /Offre introuvable/.test(e.message));
  });
  test('chaque type d’objet a une requête qui renvoie son projet', async () => {
    const types = ['package', 'composant', 'alias', 'exigence', 'document', 'revision', 'rfq', 'offre', 'version', 'decision', 'ecart', 'commande', 'valeur_offre'];
    for (const type of types) {
      let sql;
      await contexte({ one: async (s) => { sql = s; return { projet_id: 1 }; } }, type, 1);
      assert.match(sql, /projet/, type);
    }
  });
});

describe('Televersement : réception d’un fichier', () => {
  function appliquer(...args) {
    class Cible { methode() {} }
    const d = Object.getOwnPropertyDescriptor(Cible.prototype, 'methode');
    Televersement(...args)(Cible.prototype, 'methode', d);
    return d.value;
  }
  const corps = (f) => Reflect.getMetadata('swagger/apiParameters', f).find((p) => p.in === 'body').schema;
  test('multipart, avec un intercepteur de fichier', () => {
    const f = appliquer();
    assert.deepEqual(Reflect.getMetadata('swagger/apiConsumes', f), ['multipart/form-data']);
    assert.equal(Reflect.getMetadata('__interceptors__', f).length, 1);
  });
  test('fichier obligatoire par défaut, champs obligatoires déclarés', () => {
    assert.deepEqual(corps(appliquer({ titre: { type: 'string', obligatoire: true }, note: { type: 'string' } })).required, ['fichier', 'titre']);
  });
  test('fichier facultatif quand c’est demandé', () => {
    assert.deepEqual(corps(appliquer({}, false)).required, []);
  });
});

describe('StockageService : dépôt en quarantaine, lecture en zone saine', () => {
  const stockage = new StockageService();
  const lireQuarantaine = (c) => readFileSync(join(STOCKAGE, 'quarantaine', c));
  test('mode local par défaut', () => assert.equal(stockage.mode, 'local'));
  test('dépôt puis nouveau dépôt du même contenu : rien n’est écrasé ni refusé', async () => {
    await stockage.deposer('p/a.pdf', Buffer.from('abc'), 'application/pdf');
    await stockage.deposer('p/a.pdf', Buffer.from('abc'), 'application/pdf');
    assert.equal(lireQuarantaine('p/a.pdf').toString(), 'abc');
  });
  test('même adresse, contenu différent : 409', async () => {
    await assert.rejects(stockage.deposer('p/a.pdf', Buffer.from('autre taille'), 'application/pdf'), ConflictException);
  });
  test('lecture de la zone saine', async () => {
    const f = join(STOCKAGE, 'sain', 'p', 'b.pdf');
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, 'sain');
    assert.equal((await stockage.lireSain('p/b.pdf')).toString(), 'sain');
  });
  test('un fichier encore en quarantaine n’est pas lisible : 404', async () => {
    await assert.rejects(stockage.lireSain('p/a.pdf'), /analyse antivirus non terminée/);
  });
});
