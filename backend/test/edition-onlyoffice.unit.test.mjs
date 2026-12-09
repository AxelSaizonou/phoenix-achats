// Modifier Word et Excel dans Phoenix (R-07, E-182) avec OnlyOffice : liens signés donnés à l'éditeur, configuration
// signée, rappels vérifiés par le secret partagé, brouillon de la session, dernier état demandé en figeant.
// Un faux serveur OnlyOffice local répond aux commandes et sert les documents enregistrés.
// Utilise le code compilé : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { SignJWT, jwtVerify } from 'jose';
import 'reflect-metadata';

const SECRET = 'o'.repeat(40);
const faux = { reponseCommande: 0, commandes: [], surForcesave: null };
const serveur = createServer((req, res) => {
  if (req.url === '/coauthoring/CommandService.ashx') {
    let corps = '';
    req.on('data', (m) => (corps += m));
    req.on('end', () => {
      const c = JSON.parse(corps);
      faux.commandes.push({ c: c.c, key: c.key, autorise: req.headers.authorization?.startsWith('Bearer ') });
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: faux.reponseCommande, key: c.key }));
      if (c.c === 'forcesave' && faux.reponseCommande === 0) setTimeout(() => faux.surForcesave?.(), 150);
    });
    return;
  }
  if (req.url?.startsWith('/cache/files/')) return res.writeHead(200).end(Buffer.from(`PK\u0003\u0004${req.url}`));
  res.writeHead(404).end();
});
await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
const INTERNE = `http://127.0.0.1:${serveur.address().port}`;

Object.assign(process.env, {
  DATABASE_URL: 'postgres://inutilise@127.0.0.1:1/inutilise',
  LINK_SECRET: 's'.repeat(40),
  STORAGE_MODE: 'local',
  STORAGE_DIR: mkdtempSync(join(tmpdir(), 'phoenix-oo-')),
  AUTH_MODE: 'dev',
  DEV_JWT_SECRET: 'd'.repeat(40),
  ESPACE: 'tous',
  EDITION_MODE: 'onlyoffice',
  ONLYOFFICE_URL_PUBLIQUE: 'http://localhost:8090',
  ONLYOFFICE_URL_INTERNE: INTERNE,
  ONLYOFFICE_URL_PHOENIX: 'http://backend-interne:3001/api',
  ONLYOFFICE_JWT_SECRET: SECRET,
});
const require = createRequire(import.meta.url);
const { EditionService } = require('../dist/edition/edition.service.js');
const { EditeurController } = require('../dist/edition/editeur.controller.js');
const { EditionController } = require('../dist/interne/edition.controller.js');
const cle = new TextEncoder().encode(SECRET);
const signer = (charge, secret = cle) => new SignJWT(charge).setProtectedHeader({ alg: 'HS256' }).sign(secret);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

after(() => serveur.close());

describe('Liens donnés à l’éditeur', () => {
  const e = new EditionService();

  test('le mode OnlyOffice récupère lui-même le fichier en figeant ; la clé est propre à la session', async () => {
    assert.equal(e.mode, 'onlyoffice');
    assert.equal(e.fichierJointAuFigement, false);
    const a = await e.ouvrir(7, 'INTEGRE'), b = await e.ouvrir(7, 'INTEGRE');
    assert.match(a.reference, /^phx-7-[A-Za-z0-9_-]{16}$/);
    assert.notEqual(a.reference, b.reference);
  });

  test('un lien signé se relit pour son usage, et seulement pour lui', async () => {
    const j = await e.signerLien({ session: 7, utilisateur: 3, usage: 'fichier' });
    assert.deepEqual(await e.lireLien(j, 'fichier'), { session: 7, utilisateur: 3, usage: 'fichier' });
    await assert.rejects(e.lireLien(j, 'rappel'), (err) => err.getStatus() === 401);
    await assert.rejects(e.lireLien(`${j.slice(0, -2)}xx`, 'fichier'), (err) => err.getStatus() === 401);
  });

  test('un jeton d’OnlyOffice (sans audience Phoenix) ne vaut pas lien', async () => {
    const j = await signer({ s: 7, u: 3, usage: 'fichier' });
    await assert.rejects(e.lireLien(j, 'fichier'), (err) => err.getStatus() === 401);
  });

  test('configuration signée : même clé pour tous, adresses de Phoenix vues par OnlyOffice, pas de téléchargement', async () => {
    const r = await e.configuration({ session: 7, cle: 'phx-7-abc', nom_fichier: 'note.xlsx', mime: XLSX, utilisateur: { id: 3, nom: 'Inès Ing' }, langue: 'fr' });
    assert.equal(r.script, 'http://localhost:8090/web-apps/apps/api/documents/api.js');
    const { token, ...cfg } = r.configuration;
    const { payload } = await jwtVerify(token, cle);
    assert.equal(payload.document.key, 'phx-7-abc');
    assert.equal(cfg.documentType, 'cell');
    assert.equal(cfg.document.fileType, 'xlsx');
    assert.equal(cfg.document.permissions.download, false);
    assert.match(cfg.document.url, /^http:\/\/backend-interne:3001\/api\/edition\/fichier\//);
    assert.match(cfg.editorConfig.callbackUrl, /^http:\/\/backend-interne:3001\/api\/edition\/rappel\//);
    assert.equal(cfg.editorConfig.user.name, 'Inès Ing');
    const lien = cfg.document.url.split('/').pop();
    assert.equal((await e.lireLien(lien, 'fichier')).utilisateur, 3);
  });
});

describe('Rappels d’OnlyOffice et brouillon', () => {
  const e = new EditionService();

  test('rappel : la charge est lue dans le jeton signé (en-tête ou corps), jamais dans le corps seul', async () => {
    const corps = { key: 'phx-7-abc', status: 2, url: `${INTERNE}/cache/files/x` };
    assert.deepEqual(await e.verifierRappel(`Bearer ${await signer({ payload: corps })}`, { key: 'autre', status: 6 }), corps);
    assert.deepEqual(await e.verifierRappel(undefined, { ...corps, token: await signer(corps) }), corps);
    await assert.rejects(e.verifierRappel(undefined, corps), (err) => err.getStatus() === 401);
    const faussaire = new TextEncoder().encode('f'.repeat(40));
    await assert.rejects(e.verifierRappel(`Bearer ${await signer({ payload: corps }, faussaire)}`, corps), (err) => err.getStatus() === 401);
  });

  test('adresse du document enregistré : OnlyOffice seulement, ramenée à son adresse interne', () => {
    assert.equal(e.adresseInterne('http://localhost:8090/cache/files/a/output.xlsx?md5=1'), `${INTERNE}/cache/files/a/output.xlsx?md5=1`);
    assert.throws(() => e.adresseInterne('http://169.254.169.254/latest/meta-data'), /inconnue/);
    assert.throws(() => e.adresseInterne('http://localhost:8091/cache/files/a'), /inconnue/);
  });

  test('brouillon : enregistré puis relu ; effacé avec la copie', async () => {
    await e.enregistrerBrouillon(41, 'http://localhost:8090/cache/files/41/output.docx');
    const b = await e.lireBrouillon(41);
    assert.match(b.contenu.toString('latin1'), /\/cache\/files\/41\/output\.docx/);
    faux.commandes = [];
    await e.supprimerCopie('phx-41-abc', 41);
    assert.equal(await e.lireBrouillon(41), null);
    assert.deepEqual(faux.commandes, [{ c: 'drop', key: 'phx-41-abc', autorise: true }]);
  });

  test('dernier état : enregistrement demandé à OnlyOffice, puis brouillon renvoyé par le rappel', async () => {
    faux.reponseCommande = 0;
    faux.surForcesave = () => e.enregistrerBrouillon(42, `${INTERNE}/cache/files/42/apres-forcesave.docx`);
    const b = await e.dernierEtat(42, 'phx-42-abc');
    assert.match(b.contenu.toString('latin1'), /apres-forcesave/);
    faux.surForcesave = null;
  });

  test('dernier état : rien de changé (4) ou personne dans l’éditeur (1) : le dernier brouillon, ou rien', async () => {
    faux.reponseCommande = 4;
    assert.match((await e.dernierEtat(42, 'phx-42-abc')).contenu.toString('latin1'), /apres-forcesave/);
    faux.reponseCommande = 1;
    assert.equal(await e.dernierEtat(43, 'phx-43-abc'), null);
    faux.reponseCommande = 6;
    await assert.rejects(e.dernierEtat(43, 'phx-43-abc'), /erreur 6/);
    faux.reponseCommande = 0;
  });
});

describe('Routes appelées par OnlyOffice', () => {
  const e = new EditionService();
  const base = (session) => ({ tx: async (_u, fn) => fn({ one: async () => session, query: async () => [] }) });

  test('rappel : clé différente de celle de la session = refus ; session close = ignoré ; enregistré = brouillon', async () => {
    const lien = await e.signerLien({ session: 50, utilisateur: 3, usage: 'rappel' });
    const corps = { key: 'phx-50-abc', status: 6, url: `${INTERNE}/cache/files/50/out.docx` };
    const auth = `Bearer ${await signer({ payload: corps })}`;
    await assert.rejects(new EditeurController(base({ statut: 'OUVERTE', reference_externe: 'phx-50-autre' }), {}, e).rappel(lien, auth, corps), (err) => err.getStatus() === 404);
    assert.deepEqual(await new EditeurController(base({ statut: 'FIGEE', reference_externe: 'phx-50-abc' }), {}, e).rappel(lien, auth, corps), { error: 0 });
    assert.equal(await e.lireBrouillon(50), null, 'session close : rien n’est gardé');
    assert.deepEqual(await new EditeurController(base({ statut: 'OUVERTE', reference_externe: 'phx-50-abc' }), {}, e).rappel(lien, auth, corps), { error: 0 });
    assert.match((await e.lireBrouillon(50)).contenu.toString('latin1'), /50\/out\.docx/);
  });

  test('rappel avec un lien de lecture : refusé', async () => {
    const lien = await e.signerLien({ session: 50, utilisateur: 3, usage: 'fichier' });
    await assert.rejects(new EditeurController(base({}), {}, e).rappel(lien, undefined, {}), (err) => err.getStatus() === 401);
  });

  test('figer sans rien d’enregistré par l’éditeur : 409, sans dépôt', async () => {
    faux.reponseCommande = 1;
    const s = { document_id: 7, statut: 'OUVERTE', reference_externe: 'phx-60-abc', nom_origine: 'spec.docx' };
    const fichiers = { deposer: () => assert.fail('aucun dépôt') };
    const c = new EditionController({ tx: async (_u, fn) => fn({ one: async () => s, query: async () => [] }) }, {}, fichiers, e);
    await assert.rejects(c.figer({ id: 1 }, 60, { indice_revision: 'B', statut_doc: 'IFE' }, undefined), (err) => err.getStatus() === 409);
    faux.reponseCommande = 0;
  });
});
