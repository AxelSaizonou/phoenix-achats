// Séparation physique (décision A + B du 02/11, E-93, R-DEV-05) : le même code est démarré deux fois,
// ESPACE=interne et ESPACE=fournisseur. Chaque processus ne doit exposer que les routes de son espace
// et refuser les comptes de l'autre annuaire. Utilise le code compilé (npm run build) et la base de dev.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { RACINE } from './outils.mjs';

const PORTS = { interne: 3101, fournisseur: 3102 };
const processus = [];

function demarrer(espace) {
  const p = spawn(process.execPath, [resolve(RACINE, 'backend/dist/main.js')], {
    cwd: resolve(RACINE, 'backend'),
    env: { ...process.env, ESPACE: espace, PORT: String(PORTS[espace]) },
    stdio: 'ignore',
  });
  processus.push(p);
}

async function attendre(espace) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORTS[espace]}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`API ${espace} non démarrée`);
}

const url = (espace, chemin) => `http://127.0.0.1:${PORTS[espace]}/api${chemin}`;

// Le compte est pris dans la liste de l'API de son propre espace : depuis le 07/11, chaque API ne
// propose que ses comptes (pôle Cyber). La connexion est ensuite tentée sur l'API `espace`.
async function jeton(espace, role) {
  const espaceDuCompte = role === 'FOU' ? 'fournisseur' : 'interne';
  const comptes = await (await fetch(url(espaceDuCompte, '/dev/comptes'))).json();
  const c = comptes.find((x) => x.role === role);
  assert.ok(c, `compte ${role} présent (npm run amorcer -w backend)`);
  const r = await fetch(url(espace, '/dev/connexion'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utilisateur_id: c.utilisateur_id }) });
  return { statut: r.status, jeton: (await r.json().catch(() => ({}))).jeton };
}

before(async () => {
  demarrer('interne');
  demarrer('fournisseur');
  await Promise.all([attendre('interne'), attendre('fournisseur')]);
});
after(() => processus.forEach((p) => p.kill()));

describe('API fournisseur (ESPACE=fournisseur)', () => {
  test('les routes internes n’existent pas sur ce processus (404, même avec un jeton interne valide)', async () => {
    const ing = await jeton('interne', 'ING');
    const r = await fetch(url('fournisseur', '/interne/projets'), { headers: { Authorization: `Bearer ${ing.jeton}` } });
    assert.equal(r.status, 404);
  });

  test('refuse un jeton de l’annuaire interne sur ses propres routes (401)', async () => {
    const ing = await jeton('interne', 'ING');
    const r = await fetch(url('fournisseur', '/session/moi'), { headers: { Authorization: `Bearer ${ing.jeton}` } });
    assert.equal(r.status, 401);
  });

  test('ne délivre pas de session à un compte interne', async () => {
    assert.equal((await jeton('fournisseur', 'ING')).statut, 401);
  });

  test('ne propose que des comptes fournisseurs à la connexion simulée', async () => {
    const roles = new Set((await (await fetch(url('fournisseur', '/dev/comptes'))).json()).map((c) => c.role));
    assert.deepEqual([...roles], ['FOU']);
  });

  test('délivre une session à un compte fournisseur', async () => {
    const fou = await jeton('fournisseur', 'FOU');
    assert.equal(fou.statut, 201);
    const r = await fetch(url('fournisseur', '/session/moi'), { headers: { Authorization: `Bearer ${fou.jeton}` } });
    assert.equal(r.status, 200);
  });
});

describe('API interne (ESPACE=interne)', () => {
  test('les routes fournisseur n’existent pas sur ce processus (404)', async () => {
    const fou = await jeton('fournisseur', 'FOU');
    const r = await fetch(url('interne', '/fournisseur/consultations'), { headers: { Authorization: `Bearer ${fou.jeton}` } });
    assert.equal(r.status, 404);
  });

  test('refuse un jeton de l’annuaire fournisseurs (401)', async () => {
    const fou = await jeton('fournisseur', 'FOU');
    const r = await fetch(url('interne', '/session/moi'), { headers: { Authorization: `Bearer ${fou.jeton}` } });
    assert.equal(r.status, 401);
  });

  test('ne délivre pas de session à un compte fournisseur', async () => {
    assert.equal((await jeton('interne', 'FOU')).statut, 401);
  });

  test('ne propose aucun compte fournisseur à la connexion simulée', async () => {
    const comptes = await (await fetch(url('interne', '/dev/comptes'))).json();
    assert.ok(comptes.length > 0 && comptes.every((c) => c.role !== 'FOU'));
  });

  test('sert les routes internes à un compte interne', async () => {
    const ing = await jeton('interne', 'ING');
    const r = await fetch(url('interne', '/interne/projets'), { headers: { Authorization: `Bearer ${ing.jeton}` } });
    assert.equal(r.status, 200);
  });
});
