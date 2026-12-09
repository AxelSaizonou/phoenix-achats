// Idempotence des dépôts (C41) : logique de l'intercepteur, sans base (table cle_idempotence simulée),
// et présence de l'intercepteur sur chaque route de dépôt. Le comportement réel contre PostgreSQL est prouvé
// par le parcours de bout en bout (étape 7) et par les règles de la base v1.18.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import { firstValueFrom, of, throwError } from 'rxjs';

// Les contrôleurs chargent la configuration : valeurs de test, aucune base ni secret réel (comme modules.unit.test.mjs)
Object.assign(process.env, {
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://inutilise@127.0.0.1:1/inutilise',
  LINK_SECRET: process.env.LINK_SECRET ?? 's'.repeat(40),
  STORAGE_MODE: process.env.STORAGE_MODE ?? 'local',
  AUTH_MODE: process.env.AUTH_MODE ?? 'dev',
  DEV_JWT_SECRET: process.env.DEV_JWT_SECRET ?? 'd'.repeat(40),
  ESPACE: process.env.ESPACE ?? 'tous',
});
const require = createRequire(import.meta.url);
require('reflect-metadata');
const { IdempotenceInterceptor } = require('../dist/common/idempotence.js');

/** Table simulée : mêmes réponses que les requêtes SQL de l'intercepteur, reconnues par leur début. */
function fausseBase() {
  const lignes = new Map();
  const tx = (compte) => ({
    one: async (sql, p) => {
      if (sql.startsWith('INSERT INTO cle_idempotence')) {
        const k = `${compte}:${p[0]}`;
        if (lignes.has(k)) return undefined;
        lignes.set(k, { requete: p[1], statut_http: null, reponse: null, cree: Date.now() });
        return { cle: p[0] };
      }
      const l = lignes.get(`${compte}:${p[1]}`);
      return { ...l, age: (Date.now() - l.cree) / 1000 };
    },
    query: async (sql, p) => {
      const k = `${p[0]}:${p[1]}`;
      if (sql.startsWith('UPDATE cle_idempotence SET statut_http = $3')) Object.assign(lignes.get(k), { statut_http: p[2], reponse: JSON.parse(p[3]) });
      else if (sql.startsWith('UPDATE')) Object.assign(lignes.get(k), { statut_http: null, reponse: null, cree: Date.now() });
      else if (sql.startsWith('DELETE') && lignes.get(k)?.statut_http === null) lignes.delete(k);
      return [];
    },
  });
  return { lignes, tx: (compte, travail) => travail(tx(compte)) };
}

function contexte(cle, compte = 7, url = '/api/fournisseur/consultations/3/versions') {
  const entetes = {};
  const req = { method: 'POST', originalUrl: url, headers: cle === undefined ? {} : { 'idempotency-key': cle }, utilisateur: { id: compte } };
  return {
    entetes,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ setHeader: (n, v) => { entetes[n] = v; } }) }),
    getHandler: () => function depot() {},
  };
}
const CLE = 'cle-essai-0123456789';
let n = 0;
const handler = () => ({ handle: () => of({ version_id: ++n }) });

describe('Idempotence des dépôts (C41)', () => {
  test('même clé rejouée : même réponse, le dépôt n’est fait qu’une fois, en-tête Idempotent-Replayed', async () => {
    const db = fausseBase();
    const i = new IdempotenceInterceptor(db);
    const premier = await firstValueFrom(await i.intercept(contexte(CLE), handler()));
    const ctx = contexte(CLE);
    const rejeu = await firstValueFrom(await i.intercept(ctx, { handle: () => assert.fail('le dépôt ne doit pas être refait') }));
    assert.deepEqual(rejeu, premier);
    assert.equal(ctx.entetes['Idempotent-Replayed'], 'true');
    assert.equal(db.lignes.get(`7:${CLE}`).statut_http, 201);
  });

  test('sans en-tête : rien ne change ; clé mal formée : 400', async () => {
    const i = new IdempotenceInterceptor(fausseBase());
    assert.ok((await firstValueFrom(await i.intercept(contexte(undefined), handler()))).version_id);
    await assert.rejects(i.intercept(contexte('courte'), handler()), (e) => e.getStatus() === 400);
  });

  test('requête encore en cours avec la même clé : 409, le second envoi ne dépose rien', async () => {
    const db = fausseBase();
    const i = new IdempotenceInterceptor(db);
    await i.intercept(contexte(CLE), handler()); // réservée, réponse pas encore écrite (observable non consommé)
    await assert.rejects(i.intercept(contexte(CLE), handler()), (e) => e.getStatus() === 409 && e.getResponse().code === 'IDEMPOTENCE_EN_COURS');
  });

  test('dépôt en échec : la réservation est retirée et la même clé peut resservir', async () => {
    const db = fausseBase();
    const i = new IdempotenceInterceptor(db);
    await assert.rejects(firstValueFrom(await i.intercept(contexte(CLE), { handle: () => throwError(() => new Error('415')) })), /415/);
    assert.equal(db.lignes.size, 0);
    assert.ok((await firstValueFrom(await i.intercept(contexte(CLE), handler()))).version_id);
  });

  test('même clé pour une autre route : 422 ; clés de deux comptes indépendantes', async () => {
    const db = fausseBase();
    const i = new IdempotenceInterceptor(db);
    await firstValueFrom(await i.intercept(contexte(CLE), handler()));
    await assert.rejects(i.intercept(contexte(CLE, 7, '/api/fournisseur/versions/9/pieces'), handler()), (e) => e.getStatus() === 422);
    assert.ok((await firstValueFrom(await i.intercept(contexte(CLE, 8), handler()))).version_id, 'le compte 8 a sa propre clé');
  });
});

describe('Chaque route de dépôt porte l’intercepteur', () => {
  const ROUTES = [
    ['fournisseur/fournisseur.controller.js', 'FournisseurController', 'consultations/:id/versions', 'versions/:id/pieces', 'consultations/:id/messages', 'commandes/:id/documents', 'documents/:id/revisions'],
    ['interne/documents.controller.js', 'DocumentsController', 'projets/:id/documents', 'documents/:id/revisions'],
    ['interne/edition.controller.js', 'EditionController', 'sessions-edition/:id/figer'],
    ['interne/messages.controller.js', 'MessagesController', 'rfq/:id/messages'],
    ['interne/offres.controller.js', 'OffresController', 'offres/:id/commande'],
  ];
  for (const [fichier, classe, ...chemins] of ROUTES) {
    test(`${classe} : ${chemins.join(', ')}`, () => {
      const C = require(`../dist/${fichier}`)[classe];
      const methodes = Object.getOwnPropertyNames(C.prototype).filter((m) => m !== 'constructor');
      for (const chemin of chemins) {
        const m = methodes.find((x) => Reflect.getMetadata('path', C.prototype[x]) === chemin && Reflect.getMetadata('method', C.prototype[x]) === 1);
        assert.ok(m, `route POST ${chemin} introuvable`);
        assert.ok((Reflect.getMetadata('__interceptors__', C.prototype[m]) ?? []).includes(IdempotenceInterceptor), `POST ${chemin} sans idempotence`);
      }
    });
  }
});
