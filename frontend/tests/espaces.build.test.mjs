// C16 · Le portail fournisseur publié ne contient aucun écran interne, et inversement.
// Construit les deux portails (VITE_ESPACE=fournisseur et interne) dans un dossier temporaire
// et cherche dans le code publié des marqueurs propres à l'autre espace.
// Lancer : npm run test:espaces -w frontend
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = fileURLToPath(new URL('..', import.meta.url)); // chemin valable aussi sous Windows

function construire(espace) {
  const sortie = mkdtempSync(join(tmpdir(), `phoenix-${espace}-`));
  execFileSync('npx', ['vite', 'build', '--outDir', sortie, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ici, env: { ...process.env, VITE_ESPACE: espace }, stdio: 'pipe',
    shell: process.platform === 'win32', // sous Windows, npx est un npx.cmd : introuvable sans le shell
  });
  const dossier = join(sortie, 'assets');
  const code = readdirSync(dossier).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dossier, f), 'utf8')).join('\n');
  rmSync(sortie, { recursive: true, force: true });
  return code;
}

// Marqueurs : appels d'API et libellés qui n'existent que dans un espace
const INTERNE = ['/interne/', 'prix-normalise', 'valeurs-extraites', 'Noter les offres', 'Référentiels et paramètres', 'Journal d’audit'];
const FOURNISSEUR = ['/fournisseur/referentiels', '/fournisseur/invitations', 'Activer l’accès'];

test('portail fournisseur : aucun appel ni écran interne dans le code publié', () => {
  const code = construire('fournisseur');
  for (const m of INTERNE) assert.equal(code.includes(m), false, `marqueur interne présent : ${m}`);
  for (const m of FOURNISSEUR) assert.equal(code.includes(m), true, `écran fournisseur absent : ${m}`);
});

test('portail interne : aucun écran fournisseur dans le code publié', () => {
  const code = construire('interne');
  for (const m of FOURNISSEUR) assert.equal(code.includes(m), false, `marqueur fournisseur présent : ${m}`);
  for (const m of INTERNE) assert.equal(code.includes(m), true, `écran interne absent : ${m}`);
});
