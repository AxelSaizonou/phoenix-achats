// Modifier Word et Excel dans Phoenix (R-07, E-182), étape 2 : service des éditeurs en mode simulation et câblage
// des routes. Les règles (périmètre, droits, éditeur choisi, une session par document) sont prouvées par la base
// (Phoenix_BDD_Tests) et, de bout en bout, par test/edition.test.mjs.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import 'reflect-metadata';

Object.assign(process.env, {
  DATABASE_URL: 'postgres://inutilise@127.0.0.1:1/inutilise',
  LINK_SECRET: 's'.repeat(40),
  STORAGE_MODE: 'local',
  AUTH_MODE: 'dev',
  DEV_JWT_SECRET: 'd'.repeat(40),
  ESPACE: 'tous',
});
const require = createRequire(import.meta.url);
const { EditionService } = require('../dist/edition/edition.service.js');
const { EditionController } = require('../dist/interne/edition.controller.js');
const { config } = require('../dist/config.js');

describe('Éditeur en mode simulation', () => {
  const e = new EditionService();

  test('mode par défaut : simulation, le fichier modifié est joint au figement', () => {
    assert.equal(config.EDITION_MODE, 'simulation');
    assert.equal(e.mode, 'simulation');
    assert.equal(e.fichierJointAuFigement, true);
  });

  test('ouvrir : référence fictive qui dit l’éditeur choisi par la base, aucune adresse d’édition', async () => {
    assert.deepEqual(await e.ouvrir(13, 'INTEGRE'), { reference: 'simulation:integre:session-13', url_edition: null });
  });

  test('supprimer la copie : rien à faire en simulation, ni sans référence', async () => {
    await e.supprimerCopie('simulation:integre:session-12');
    await e.supprimerCopie(null);
  });
});

describe('Routes de l’édition en ligne', () => {
  const routes = Object.getOwnPropertyNames(EditionController.prototype)
    .filter((m) => m !== 'constructor' && Reflect.getMetadata('path', EditionController.prototype[m]) !== undefined) // routes seulement
    .map((m) => `${Reflect.getMetadata('method', EditionController.prototype[m]) === 1 ? 'POST' : 'GET'} ${Reflect.getMetadata('path', EditionController.prototype[m])}`)
    .sort();

  test('cinq routes : lister, ouvrir, configuration de l’éditeur, figer, abandonner (sous /interne)', () => {
    assert.equal(Reflect.getMetadata('path', EditionController), 'interne');
    assert.deepEqual(routes, [
      'GET documents/:id/sessions-edition',
      'GET sessions-edition/:id/editeur',
      'POST documents/:id/sessions-edition',
      'POST sessions-edition/:id/abandon',
      'POST sessions-edition/:id/figer',
    ]);
  });

  // Les droits (ING ou PM, droit de dépôt, habilitation) sont demandés à la base avant toute écriture dans le stockage
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const fichier = { originalname: 'spec.docx', buffer: Buffer.from('PK\u0003\u0004contenu modifié'), size: 20 };
  function faux(refuser) {
    const journal = [];
    const tx = {
      one: async (sql) => {
        if (/JOIN fichier fs/.test(sql)) return { session_id: 5, document_id: 7, statut: 'OUVERTE', reference_externe: 'simulation:integre:session-5', type_mime: DOCX, empreinte_sha256: 'source' };
        if (/INSERT INTO revision_document/.test(sql)) return { revision_id: 9, indice_revision: 'B' };
        return { session_id: 5, statut: 'FIGEE' };
      },
      query: async (sql) => {
        if (/exiger_edition_document/.test(sql)) {
          journal.push('droits');
          if (refuser) throw Object.assign(new Error('PHOENIX : figer : réservé à ING ou PM affecté au projet'), { code: 'P0001' });
        }
        return [];
      },
    };
    const fichiers = { verifierTaille: (f) => f, empreinte: () => 'modifie', deposer: async () => { journal.push('stockage'); return { fichier_id: 3, chemin: 'x', type_mime: DOCX }; } };
    return { journal, controleur: new EditionController({ tx: (_u, fn) => fn(tx) }, {}, fichiers, new EditionService()) };
  }

  test('figer refusé par la base : rien n’est écrit dans le stockage', async () => {
    const { journal, controleur } = faux(true);
    await assert.rejects(controleur.figer({ id: 1 }, 5, { indice_revision: 'B', statut_doc: 'IFE' }, fichier), (err) => err.code === 'P0001');
    assert.deepEqual(journal, ['droits']);
  });

  test('figer accepté : droits demandés à la base, puis dépôt du fichier', async () => {
    const { journal, controleur } = faux(false);
    const r = await controleur.figer({ id: 1 }, 5, { indice_revision: 'B', statut_doc: 'IFE' }, fichier);
    assert.deepEqual(journal, ['droits', 'stockage']);
    assert.equal(r.revision.revision_id, 9);
  });

  test('figer sans fichier en simulation : refusé avant la base (400)', async () => {
    const c = new EditionController({ tx: () => assert.fail('la base ne doit pas être appelée') }, {}, {}, new EditionService());
    await assert.rejects(c.figer({ id: 1 }, 5, { indice_revision: 'B', statut_doc: 'IFE' }, undefined), (err) => err.getStatus() === 400);
  });
});
