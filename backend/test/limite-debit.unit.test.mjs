// Limitation du débit des routes sensibles (C39, docs/technique.md (note « Trajet d'une requête »), partie 4.3).
// Sans base de données. Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';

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
const { Controller, Module, Post, Req } = require('@nestjs/common');
const { APP_FILTER, APP_GUARD, NestFactory } = require('@nestjs/core');
const { ThrottlerModule } = require('@nestjs/throttler');
const { LimiteDebit, LimiteDebitGuard, LIMITES } = require('../dist/common/limite-debit.js');
const { ErreursFilter } = require('../dist/common/erreurs.filter.js');

// Une application minimale : une garde globale pose le compte (comme AuthGuard), puis la route limitée
class Identite { canActivate(ctx) { const req = ctx.switchToHttp().getRequest(); const c = req.headers['x-compte']; if (c) req.utilisateur = { id: Number(c) }; return true; } }
class Essai { depot() { return { ok: true }; } activation() { return { ok: true }; } }
const decorer = (methode, ...decorateurs) => {
  const d = Object.getOwnPropertyDescriptor(Essai.prototype, methode);
  for (const dec of decorateurs.reverse()) dec(Essai.prototype, methode, d);
  Object.defineProperty(Essai.prototype, methode, d);
};
decorer('depot', Post('depot'), LimiteDebit('depot'));
decorer('activation', Post('activation'), LimiteDebit('activation'));
Controller('essai')(Essai);
class Appli {}
Module({ imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])], controllers: [Essai], providers: [{ provide: APP_GUARD, useClass: Identite }, { provide: APP_FILTER, useClass: ErreursFilter }] })(Appli);

let app;
let base;
before(async () => {
  app = await NestFactory.create(Appli, { logger: false });
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/essai`;
});
after(async () => app?.close());
const envoyer = (route, compte) => fetch(`${base}/${route}`, { method: 'POST', headers: compte ? { 'x-compte': String(compte) } : {} });

describe('Limitation du débit (C39)', () => {
  test(`sans compte identifié : ${LIMITES.activation} essais par minute et par adresse, puis 429 avec un message clair et Retry-After`, async () => {
    for (let i = 0; i < LIMITES.activation; i++) assert.equal((await envoyer('activation')).status, 201, `essai ${i + 1}`);
    const refus = await envoyer('activation');
    assert.equal(refus.status, 429);
    const corps = await refus.json();
    assert.equal(corps.code, 'LIMITE_DEBIT');
    assert.match(corps.message, /^Trop de demandes en peu de temps : réessayez dans \d+ s\./);
    assert.ok(Number(refus.headers.get('retry-after')) > 0, 'en-tête Retry-After');
  });

  test(`dépôt : ${LIMITES.depot} par minute et par compte ; un autre compte garde sa propre limite`, async () => {
    for (let i = 0; i < LIMITES.depot; i++) assert.equal((await envoyer('depot', 7)).status, 201);
    assert.equal((await envoyer('depot', 7)).status, 429, 'le compte 7 est limité');
    assert.equal((await envoyer('depot', 8)).status, 201, 'le compte 8, derrière la même adresse, ne l’est pas');
  });
});

describe('La connexion simulée n’est pas limitée', () => {
  test('développement seulement, et utilisée des dizaines de fois par minute par les tests de bout en bout', () => {
    const { ConnexionDevController } = require('../dist/auth/session.controller.js');
    for (const m of Object.getOwnPropertyNames(ConnexionDevController.prototype))
      assert.ok(!(Reflect.getMetadata('__guards__', ConnexionDevController.prototype[m]) ?? []).includes(LimiteDebitGuard), m);
  });
});

describe('Chaque route sensible porte sa limite', () => {
  const GARDES = '__guards__';
  const ROUTES = [
    ['fournisseur/fournisseur.controller.js', 'FournisseurController', 'invitations/:id/activation', 'invitations/:id/declin', 'consultations/:id/versions', 'versions/:id/pieces', 'consultations/:id/messages', 'commandes/:id/documents', 'documents/:id/revisions'],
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
        const nom = chemin;
        const m = methodes.find((x) => Reflect.getMetadata('path', C.prototype[x]) === nom && Reflect.getMetadata('method', C.prototype[x]) === 1);
        assert.ok(m, `route POST ${nom} introuvable dans ${classe}`);
        assert.ok((Reflect.getMetadata(GARDES, C.prototype[m]) ?? []).includes(LimiteDebitGuard), `POST ${nom} sans limitation du débit`);
      }
    });
  }
});
