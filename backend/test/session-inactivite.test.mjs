// v1.35 · E-170 : fin de session après inactivité, décidée par la base et appliquée par l'API à chaque appel.
// Ce que ce test prouve : un jeton encore valable ne suffit plus. Après 31 minutes sans activité, l'API refuse tout
// appel (401 SESSION_INACTIVE), même une interrogation automatique de l'écran ; seule une nouvelle connexion rouvre la
// session ; une interrogation automatique ne prolonge pas la session, un appel de la personne la prolonge.
// Prérequis : code compilé, base de test amorcée (npm run amorcer -w backend), superutilisateur PostgreSQL dans
// PGHOST / PGUSER / PGPASSWORD (l'ancienneté de l'activité est posée à la main, déclencheur coupé le temps de la
// préparation : la base date toujours elle-même l'activité). L'API est lancée ici, avec son propre secret.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SignJWT } from 'jose';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const BACKEND = fileURLToPath(new URL('..', import.meta.url));
const PORT = 3302;
const API = `http://127.0.0.1:${PORT}/api`;
const SECRET = 's'.repeat(40);
const base = new Client({ database: process.env.PGDATABASE ?? 'phoenix' });
let serveur;
let compte;

async function appel(methode, chemin, jeton, corps, autres = {}) {
  const r = await fetch(API + chemin, {
    method: methode,
    headers: { ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...(corps ? { 'Content-Type': 'application/json' } : {}), ...autres },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await r.text();
  let json = texte;
  try { json = JSON.parse(texte); } catch {}
  return { statut: r.status, corps: json };
}

/** Jeton de développement émis à une date choisie (comme un jeton volé avant la fermeture de la session). */
async function jetonEmisLe(date) {
  const s = Math.floor(date.getTime() / 1000);
  return new SignJWT({ esp: 'interne', auth_time: s }).setProtectedHeader({ alg: 'HS256' }).setSubject(String(compte.utilisateur_id))
    .setIssuer('phoenix-dev-local').setIssuedAt(s).setExpirationTime(s + 8 * 3600)
    .sign(new TextEncoder().encode(SECRET));
}

async function vieillir(minutes) {
  await base.query('ALTER TABLE phoenix.session_activite DISABLE TRIGGER b_regle');
  try {
    await base.query('UPDATE phoenix.session_activite SET derniere_activite = now() - make_interval(mins => $2) WHERE utilisateur_id = $1',
      [compte.utilisateur_id, minutes]);
  } finally {
    await base.query('ALTER TABLE phoenix.session_activite ENABLE TRIGGER b_regle');
  }
}

const statut = async (jeton, automatique = false) => {
  const r = await appel('GET', '/session/moi', jeton, undefined, automatique ? { 'X-Phoenix-Activite': 'non' } : {});
  return r.statut === 200 ? { statut: 200 } : { statut: r.statut, code: r.corps?.code };
};

before(async () => {
  serveur = spawn(process.execPath, ['dist/main.js'], {
    cwd: BACKEND,
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', ESPACE: 'interne', PORT: String(PORT), AUTH_MODE: 'dev', DEV_JWT_SECRET: SECRET,
      LINK_SECRET: process.env.LINK_SECRET ?? 'l'.repeat(40) },
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${API}/health`)).status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  await base.connect();
  compte = (await appel('GET', '/dev/comptes')).corps.find((c) => c.role === 'ING');
  assert.ok(compte, 'compte ING présent (npm run amorcer -w backend)');
  await base.query('DELETE FROM phoenix.session_activite WHERE utilisateur_id = $1', [compte.utilisateur_id]);
});

after(async () => {
  await base.query('DELETE FROM phoenix.session_activite WHERE utilisateur_id = $1', [compte.utilisateur_id]);
  await base.end();
  serveur?.kill();
});

test('E-170 : la session s’ouvre au premier appel, avec le délai fixé par la base (30 min)', async () => {
  const r = await appel('GET', '/session/moi', await jetonEmisLe(new Date(Date.now() - 3600_000)));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.inactivite_minutes, 30);
});

test('E-170 : après 31 min sans activité, l’API refuse un jeton encore valable (401 SESSION_INACTIVE), même pour une interrogation automatique', async () => {
  const jeton = await jetonEmisLe(new Date(Date.now() - 3600_000));
  await vieillir(31);
  assert.deepEqual(await statut(jeton), { statut: 401, code: 'SESSION_INACTIVE' });
  assert.deepEqual(await statut(jeton, true), { statut: 401, code: 'SESSION_INACTIVE' });
});

test('E-170 : une nouvelle connexion (jeton émis après la fermeture) rouvre la session', async () => {
  const r = await appel('POST', '/dev/connexion', null, { utilisateur_id: compte.utilisateur_id });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  assert.deepEqual(await statut(r.corps.jeton), { statut: 200 });
});

test('E-170 : une interrogation automatique ne prolonge pas la session ; un appel de la personne la prolonge', async () => {
  const jeton = await jetonEmisLe(new Date(Date.now() - 3600_000));
  await vieillir(10);
  assert.deepEqual(await statut(jeton, true), { statut: 200 });
  const auto = (await base.query(`SELECT now() - derniere_activite > interval '9 minutes' AS vieille FROM phoenix.session_activite WHERE utilisateur_id = $1`, [compte.utilisateur_id])).rows[0];
  assert.equal(auto.vieille, true, 'l’interrogation automatique ne doit pas dater une activité');
  assert.deepEqual(await statut(jeton), { statut: 200 });
  const personne = (await base.query(`SELECT now() - derniere_activite < interval '1 minute' AS recente FROM phoenix.session_activite WHERE utilisateur_id = $1`, [compte.utilisateur_id])).rows[0];
  assert.equal(personne.recente, true, 'l’appel de la personne prolonge la session');
});
