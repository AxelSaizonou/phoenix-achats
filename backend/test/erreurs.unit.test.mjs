// Journalisation des refus d'accès (alerte S3 « refus en série », docs/securite.md (partie « Réponses aux tâches Cloud et Cyber »), partie 5).
// Chaque 401 et 403 doit être écrit au journal technique avec le préfixe « REFUS », l'identifiant du compte et jamais d'e-mail.
// Sans base de données. Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const { ErreursFilter } = require('../dist/common/erreurs.filter.js');
const { ForbiddenException, UnauthorizedException, NotFoundException, HttpException } = require('@nestjs/common');

function appeler(exception, utilisateur) {
  const filtre = new ErreursFilter();
  const lignes = { warn: [], error: [] };
  filtre.log = { warn: (m) => lignes.warn.push(m), error: (m) => lignes.error.push(m) };
  const reponse = { statut: null, corps: null };
  const res = { status(s) { reponse.statut = s; return this; }, json(c) { reponse.corps = c; return this; } };
  const req = { method: 'GET', originalUrl: '/api/interne/projets/7/offres?tri=prix', utilisateur };
  const hote = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) };
  filtre.catch(exception, hote);
  return { lignes, reponse };
}

describe('Refus d’accès écrits au journal technique (alerte S3)', () => {
  test('403 : une ligne REFUS avec la route sans paramètres, le compte et le motif', () => {
    const { lignes, reponse } = appeler(new ForbiddenException('Le bon de commande porte le montant : non consultable par le SAV.'), { id: 42, email: 'sav@orvaine.test' });
    assert.equal(reponse.statut, 403);
    assert.equal(lignes.warn.length, 1);
    const ligne = lignes.warn[0];
    assert.match(ligne, /^REFUS GET \/api\/interne\/projets\/7\/offres · compte 42 · 403 · /);
    assert.ok(!ligne.includes('tri=prix'), 'les paramètres de requête ne vont pas au journal');
    assert.ok(!ligne.includes('@'), 'jamais d’adresse e-mail (R-DEV-04)');
  });

  test('401 sans compte identifié : une ligne REFUS avec « compte - »', () => {
    const { lignes, reponse } = appeler(new UnauthorizedException('Jeton refusé : signature, émetteur, audience ou expiration invalide, ou annuaire non servi par cette API.'));
    assert.equal(reponse.statut, 401);
    assert.equal(lignes.warn.length, 1);
    assert.match(lignes.warn[0], /^REFUS GET .* · compte - · 401 · Jeton refusé/);
  });

  test('refus de la base (42501, DROIT_BASE) : écrit une seule fois, avec son code', () => {
    const erreur = Object.assign(new Error('permission denied for table offre'), { code: '42501' });
    const { lignes, reponse } = appeler(erreur, { id: 3 });
    assert.equal(reponse.statut, 403);
    assert.equal(lignes.warn.length, 1);
    assert.match(lignes.warn[0], /^REFUS .* · 403 · DROIT_BASE · /);
  });

  test('motif tronqué à 160 caractères', () => {
    const { lignes } = appeler(new ForbiddenException('x'.repeat(500)), { id: 1 });
    assert.ok(lignes.warn[0].length < 300);
  });

  test('délai maximum dépassé (57014) : 503 avec un message clair, jamais une erreur interne', () => {
    const erreur = Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
    const { reponse } = appeler(erreur, { id: 3, role: 'ING' });
    assert.equal(reponse.statut, 503);
    assert.equal(reponse.corps.code, 'DELAI_DEPASSE');
    assert.match(reponse.corps.message, /trop de temps/);
  });

  test('connexion au pool trop longue : 503 « base indisponible »', () => {
    const { reponse } = appeler(new Error('timeout exceeded when trying to connect'), { id: 3, role: 'ING' });
    assert.equal(reponse.statut, 503);
    assert.equal(reponse.corps.code, 'BASE_INDISPONIBLE');
  });

  test('témoin : un 404 n’est pas un refus d’accès et n’est pas écrit', () => {
    const { lignes, reponse } = appeler(new NotFoundException('introuvable'), { id: 1 });
    assert.equal(reponse.statut, 404);
    assert.equal(lignes.warn.length, 0);
  });

  test('témoin : une erreur 500 reste écrite en erreur, pas en REFUS', () => {
    const { lignes } = appeler(new HttpException('panne', 500), { id: 1 });
    assert.equal(lignes.error.length, 1);
    assert.equal(lignes.warn.length, 0);
  });
});
