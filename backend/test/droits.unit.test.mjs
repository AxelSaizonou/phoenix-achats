// Contrôle d'accès de l'API (DroitsService). v1.24 · R-DEV-06 : la base décide (acces_projet, niveau_autorise),
// l'API applique. Les règles elles-mêmes sont prouvées par les tests de la base (Phoenix_BDD_Tests_v1.33.sql) ;
// ici, sans base, on vérifie que l'API relaie fidèlement la réponse de la base.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { beforeEach, describe, test } from 'node:test';

process.env.DATABASE_URL ??= 'postgres://inutilise@127.0.0.1:1/inutilise';
process.env.LINK_SECRET ??= 's'.repeat(40);

const require = createRequire(import.meta.url);
const { DroitsService, RANG } = require('../dist/auth/droits.service.js');
const { ForbiddenException, NotFoundException } = require('@nestjs/common');

const MATRICE = [
  { role_code: 'PM', action: 'PROJET_LIRE', niveau_max: 'CONFIDENTIAL' },
  { role_code: 'PM', action: 'JOURNAL_CONSULTER', niveau_max: null },
  { role_code: 'ADM', action: 'COMPTE_INTERNE_GERER', niveau_max: null },
];

let droits;
beforeEach(async () => {
  droits = new DroitsService({ lectureSansUtilisateur: async (f) => f({ query: async () => MATRICE }) });
  await droits.onModuleInit();
});

// Transaction de test : enregistre la requête envoyée et renvoie la réponse « de la base »
const base = (reponse) => {
  const tx = { appels: [], one: async (sql, params) => { tx.appels.push({ sql, params }); return reponse; }, query: async (sql, params) => { tx.appels.push({ sql, params }); return reponse; } };
  return tx;
};
const u = { id: 7, role: 'PM' };

describe('exigerProjet : la base décide (acces_projet)', () => {
  test('la question posée à la base : projet, actions, niveau de l’objet', async () => {
    const tx = base({ role: 'PM', statut: 200, message: null });
    assert.equal(await droits.exigerProjet(tx, u, 12, 'PROJET_LIRE', 'SECRET'), 'PM');
    assert.match(tx.appels[0].sql, /acces_projet\(\$1, \$2::text\[\], \$3\)/);
    assert.deepEqual(tx.appels[0].params, [12, ['PROJET_LIRE'], 'SECRET']);
  });
  test('sans niveau d’objet : la base prend celui du projet (paramètre nul)', async () => {
    const tx = base({ role: 'PM', statut: 200, message: null });
    await droits.exigerProjet(tx, u, 12, ['AUTRE', 'PROJET_LIRE']);
    assert.deepEqual(tx.appels[0].params, [12, ['AUTRE', 'PROJET_LIRE'], null]);
  });
  test('refus 403 de la base : ForbiddenException avec son message', async () => {
    await assert.rejects(droits.exigerProjet(base({ role: 'PM', statut: 403, message: 'Accès refusé : votre habilitation (Confidentiel) ne couvre pas le niveau « Secret ».' }), u, 1, 'DOCUMENT_LIRE', 'SECRET'),
      (e) => e instanceof ForbiddenException && /habilitation/.test(e.message));
  });
  test('404 de la base, ou aucune réponse : NotFoundException', async () => {
    await assert.rejects(droits.exigerProjet(base({ role: null, statut: 404, message: 'Projet introuvable.' }), u, 1, 'PROJET_LIRE'), NotFoundException);
    await assert.rejects(droits.exigerProjet(base(undefined), u, 1, 'PROJET_LIRE'), NotFoundException);
  });
  test('roleSurProjet renvoie null pour un compte non affecté', async () => {
    assert.equal(await droits.roleSurProjet(base({ role: null }), u, 1), null);
    assert.equal(await droits.roleSurProjet(base({ role: 'SAV' }), u, 1), 'SAV');
    assert.equal(await droits.roleSurProjet(base(undefined), u, 1), null);
  });
});

describe('filtrer : la base décide ligne par ligne (niveau_autorise)', () => {
  test('une seule requête ; seules les lignes autorisées par la base sont gardées, dans l’ordre', async () => {
    const tx = base([{ n: 1, ok: true }, { n: 2, ok: false }, { n: 3, ok: true }]);
    const lignes = [{ id: 'a', c: 'PUBLIC' }, { id: 'b', c: 'SECRET' }, { id: 'c', c: 'CONFIDENTIAL' }];
    const gardees = await droits.filtrer(tx, u, lignes, (l) => ({ role: 'PM', action: 'RFQ_CONSULTER', niveau: l.c }));
    assert.deepEqual(gardees.map((l) => l.id), ['a', 'c']);
    assert.equal(tx.appels.length, 1);
    assert.match(tx.appels[0].sql, /niveau_autorise/);
    assert.deepEqual(tx.appels[0].params, [['PM', 'PM', 'PM'], ['RFQ_CONSULTER', 'RFQ_CONSULTER', 'RFQ_CONSULTER'], ['PUBLIC', 'SECRET', 'CONFIDENTIAL'], 7]);
  });
  test('liste vide : aucune requête', async () => {
    const tx = base([]);
    assert.deepEqual(await droits.filtrer(tx, u, [], () => ({ role: 'PM', action: 'X', niveau: null })), []);
    assert.equal(tx.appels.length, 0);
  });
});

describe('menus et actions globales (copie de la matrice de la base)', () => {
  test('les niveaux de classification sont ordonnés', () => {
    assert.ok(RANG.PUBLIC < RANG.RESTRICTED && RANG.RESTRICTED < RANG.CONFIDENTIAL && RANG.CONFIDENTIAL < RANG.SECRET);
  });
  test('actionsDe ne renvoie que les actions du rôle', () => {
    assert.deepEqual(droits.actionsDe('PM').sort(), ['JOURNAL_CONSULTER', 'PROJET_LIRE']);
  });
  test('exigerGlobal passe si le profil a le droit, refuse (403) sinon en nommant le droit', () => {
    assert.doesNotThrow(() => droits.exigerGlobal({ role: 'ADM' }, 'COMPTE_INTERNE_GERER'));
    assert.throws(() => droits.exigerGlobal({ role: 'PM' }, 'COMPTE_INTERNE_GERER'), (e) => e instanceof ForbiddenException && /COMPTE_INTERNE_GERER/.test(e.message));
  });
  test('recharger remplace la matrice : un droit retiré ne vaut plus', async () => {
    droits.db.lectureSansUtilisateur = async (f) => f({ query: async () => [] });
    await droits.recharger();
    assert.throws(() => droits.exigerGlobal({ role: 'ADM' }, 'COMPTE_INTERNE_GERER'), ForbiddenException);
  });
});
