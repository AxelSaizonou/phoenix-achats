// Étape 2 de la MVP V1 : dépôt des fichiers, tests sans base de données (R-DEV-10, R-DEV-11, R-DEV-18).
//  1. liste blanche lue sur le CONTENU, pas sur le nom : un exécutable renommé « .pdf » est refusé ;
//  2. lien de téléchargement signé : valide 5 min, impossible à falsifier ou à prolonger ;
//  3. un chemin de stockage ne peut pas sortir de sa zone (quarantaine, sain) ;
//  4. fichier vide ou trop gros refusé avant tout envoi au stockage.
// Utilise le code compilé (npm run build) : npm run test:unit -w backend
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';

const STOCKAGE = mkdtempSync(join(tmpdir(), 'phoenix-stockage-'));
Object.assign(process.env, {
  DATABASE_URL: 'postgres://inutilise@127.0.0.1:1/inutilise', // aucune connexion : pas de base ici
  LINK_SECRET: 's'.repeat(40),
  STORAGE_MODE: 'local',
  STORAGE_DIR: STOCKAGE,
  LIEN_DUREE_SECONDES: '1', // lien d'une seconde : l'expiration se teste sans attendre 5 minutes
  FICHIER_TAILLE_MAX_MO: '1',
});
const require = createRequire(import.meta.url);
const { typeReel, MIME, FichiersService } = require('../dist/fichiers/fichiers.service.js');
const { StockageService } = require('../dist/fichiers/stockage.service.js');

const fichier = (nom, contenu) => ({ originalname: nom, buffer: Buffer.from(contenu), size: Buffer.byteLength(contenu) });
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);

describe('liste blanche lue sur le contenu (R-DEV-10)', () => {
  test('accepte les 5 formats admis quand contenu et extension concordent', () => {
    assert.equal(typeReel(fichier('offre.pdf', '%PDF-1.4 ...')), MIME.PDF);
    assert.equal(typeReel(fichier('Offre.PDF', '%PDF-1.4 ...')), MIME.PDF, 'extension en majuscules');
    assert.equal(typeReel(fichier('datasheet.xlsx', 'PK\u0003\u0004...')), MIME.XLSX);
    assert.equal(typeReel(fichier('note.docx', 'PK\u0003\u0004...')), MIME.DOCX);
    assert.equal(typeReel({ originalname: 'ancien.xls', buffer: OLE, size: OLE.length }), MIME.XLS);
    assert.equal(typeReel(fichier('plan.dwg', 'AC1032...')), MIME.DWG);
  });

  test('refuse un exécutable renommé en .pdf', () => {
    assert.throws(() => typeReel(fichier('facture.pdf', 'MZ\u0090\u0000 programme')), /Format refusé/);
  });

  test('refuse un contenu qui ne correspond pas à son extension', () => {
    assert.throws(() => typeReel(fichier('offre.docx', '%PDF-1.4')), /Format refusé/, 'PDF nommé .docx');
    assert.throws(() => typeReel(fichier('offre.pdf', 'PK\u0003\u0004')), /Format refusé/, 'ZIP nommé .pdf');
    assert.throws(() => typeReel(fichier('script.zip', 'PK\u0003\u0004')), /Format refusé/, 'ZIP hors liste');
  });

  test('refuse les formats hors liste et les fichiers sans extension', () => {
    for (const [nom, contenu] of [['lisez-moi.txt', 'texte'], ['page.html', '<html>'], ['sans-extension', '%PDF-1.4'], ['image.svg', '<svg>']]) {
      assert.throws(() => typeReel(fichier(nom, contenu)), /Format refusé/, nom);
    }
  });
});

describe('taille et fichier vide, avant tout envoi au stockage', () => {
  const service = new FichiersService(new StockageService());

  test('refuse un fichier vide ou absent (400)', () => {
    assert.throws(() => service.verifierTaille(undefined), (e) => e.getStatus() === 400);
    assert.throws(() => service.verifierTaille(fichier('vide.pdf', '')), (e) => e.getStatus() === 400);
  });

  test('refuse un fichier au-dessus de la limite (413)', () => {
    const gros = { originalname: 'gros.pdf', buffer: Buffer.alloc(10), size: 1024 * 1024 + 1 };
    assert.throws(() => service.verifierTaille(gros), (e) => e.getStatus() === 413);
  });
});

describe('lien de téléchargement signé (R-DEV-11)', () => {
  const stockage = new StockageService();
  const chemin = 'P1/PK1/doc/REF/rev-0/abc.pdf';
  mkdirSync(join(STOCKAGE, 'sain', 'P1/PK1/doc/REF/rev-0'), { recursive: true });
  writeFileSync(join(STOCKAGE, 'sain', chemin), 'contenu sain');
  const jetonDe = (url) => url.split('/').pop();

  test('un lien valide sert le fichier de la zone saine, avec son nom d’origine', async () => {
    const { url } = await stockage.lien(chemin, 'Offre A.pdf', MIME.PDF);
    const f = await stockage.lireLien(jetonDe(url));
    assert.equal(f.contenu.toString(), 'contenu sain');
    assert.equal(f.nom, 'Offre A.pdf');
  });

  test('un lien dont la signature est modifiée est refusé (404)', async () => {
    const jeton = jetonDe((await stockage.lien(chemin, 'a.pdf', MIME.PDF)).url);
    const [charge, signature] = jeton.split('.');
    const fausse = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
    await assert.rejects(stockage.lireLien(`${charge}.${fausse}`), (e) => e.getStatus() === 404);
  });

  test('un lien dont le contenu est modifié (autre fichier, durée prolongée) est refusé (404)', async () => {
    const jeton = jetonDe((await stockage.lien(chemin, 'a.pdf', MIME.PDF)).url);
    const [charge, signature] = jeton.split('.');
    const d = JSON.parse(Buffer.from(charge, 'base64url').toString());
    for (const modif of [{ ...d, c: 'P1/autre/secret.pdf' }, { ...d, e: d.e + 3_600_000 }]) {
      const falsifiee = Buffer.from(JSON.stringify(modif)).toString('base64url');
      await assert.rejects(stockage.lireLien(`${falsifiee}.${signature}`), (e) => e.getStatus() === 404);
    }
  });

  test('un lien expiré est refusé (404)', async () => {
    const jeton = jetonDe((await stockage.lien(chemin, 'a.pdf', MIME.PDF)).url);
    await new Promise((r) => setTimeout(r, 1200));
    await assert.rejects(stockage.lireLien(jeton), /expiré/);
  });

  test('un jeton mal formé est refusé (404)', async () => {
    for (const jeton of ['', 'sans-point', 'a.b', '..']) {
      await assert.rejects(stockage.lireLien(jeton), (e) => e.getStatus() === 404, JSON.stringify(jeton));
    }
  });
});

describe('aucun chemin ne sort de sa zone de stockage (R-DEV-18)', () => {
  test('un chemin avec « .. » est refusé au dépôt', async () => {
    const stockage = new StockageService();
    for (const chemin of ['../evade.pdf', 'P1/../../evade.pdf', '../sain/P1/faux.pdf']) {
      await assert.rejects(stockage.deposer(chemin, Buffer.from('x'), MIME.PDF), /hors zone/, chemin);
    }
  });
});
