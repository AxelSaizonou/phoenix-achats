// La base protège seule, même sans passer par l'API (pôle Cyber, 07/11, R3 · R5 · R6).
// L'API pose phoenix.auto à chaque transaction (db.service.ts). Un autre client (outil de
// requête, VM d'administration du flux R8, script) ne le pose pas : sur une connexion neuve,
// est_auto() doit valoir « faux », pas NULL, sinon les règles « IF NOT est_auto() » sont sautées.
// Connexion directe avec le compte de l'API (DATABASE_URL), comme le ferait un outil externe.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { DbService } = require('../dist/db/db.service.js'); // compilé (npm run build)

async function connexionNeuve() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('SET search_path = phoenix');
  return c;
}

test('connexion neuve : est_auto() vaut faux, pas NULL', async () => {
  const c = await connexionNeuve();
  try {
    const { rows } = await c.query(`SELECT est_auto() AS auto`);
    assert.equal(rows[0].auto, false, 'est_auto() doit valoir false sur une connexion qui n’a jamais posé phoenix.auto');
  } finally {
    await c.end();
  }
});

test('connexion neuve : un PM n’affecte personne à un projet qui n’est pas le sien', async () => {
  // Projet créé par le PM A en passant par le service de transaction de l'API (comme POST /interne/projets) :
  // il reste dans la base de test (un projet ne se supprime pas), sous un nom unique.
  const db = new DbService();
  let pmA, pmB, ing, projet;
  try {
    const comptes = await db.lectureSansUtilisateur((tx) => tx.query(
      `SELECT utilisateur_id, role_defaut FROM utilisateur WHERE actif AND role_defaut IN ('PM', 'ING') ORDER BY role_defaut DESC, utilisateur_id`));
    const pms = comptes.filter((c) => c.role_defaut === 'PM');
    assert.ok(pms.length >= 2 && comptes.some((c) => c.role_defaut === 'ING'), 'amorçage : deux PM et un ING actifs');
    [pmA, pmB] = [pms[0].utilisateur_id, pms[1].utilisateur_id];
    ing = comptes.find((c) => c.role_defaut === 'ING').utilisateur_id;
    projet = (await db.tx(pmA, (tx) => tx.one(
      `INSERT INTO projet (nom, classification, cree_par) VALUES ($1, 'CONFIDENTIAL', 0) RETURNING projet_id`,
      [`Test base sans API ${Date.now().toString(36)}`]))).projet_id;
  } finally {
    await db.onModuleDestroy();
  }

  const c = await connexionNeuve();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('phoenix.utilisateur_id', $1, true)`, [String(pmB)]); // sans phoenix.auto
    await assert.rejects(
      c.query(`INSERT INTO affectation (projet_id, utilisateur_id, role_code) VALUES ($1, $2, 'ING')`, [projet, ing]),
      /gérée par l'ADM ou par le PM du projet/,
      'affectation par un PM étranger au projet, hors API : refusée par la base',
    );
    await c.query('ROLLBACK');

    // Témoin : le PM du projet, sur la même connexion et sans phoenix.auto, affecte l'ING (pas un refus général)
    await c.query('BEGIN');
    await c.query(`SELECT set_config('phoenix.utilisateur_id', $1, true)`, [String(pmA)]);
    const r = await c.query(`INSERT INTO affectation (projet_id, utilisateur_id, role_code) VALUES ($1, $2, 'ING') RETURNING role_code`, [projet, ing]);
    assert.equal(r.rows[0].role_code, 'ING');
  } finally {
    await c.query('ROLLBACK').catch(() => {});
    await c.end();
  }
});
