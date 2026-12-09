// Réinstalle la base Docker de DÉVELOPPEMENT dans la version courante (v1.41), en repartant de zéro.
// Pour mettre à jour une base sans perdre ses données : npm run migrer -w backend (E-128).
// Étapes, dans le conteneur « database » : remise à zéro (Phoenix_BDD_Reset_DEV_v1.0.sql, refusée hors DEV),
// base v1.41 (script unique), comptes de connexion de dev (mots de passe du .env, jamais affichés).
// Les données de la base locale sont EFFACÉES (données fictives) : il faut donc confirmer.
// Puis, tout seul : comptes de démonstration, API et traitement redémarrés, projets de démonstration.
// Usage : npm run reinstaller-base -w backend -- --confirmer
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'Phoenix_BDD_v1.41.sql';
const CONNEXION = 'Phoenix_Comptes_Connexion_DEV_v1.2.sql';

if (!process.argv.includes('--confirmer')) {
  console.error('Refusé : cette commande EFFACE la base locale de développement puis la réinstalle en v1.41.');
  console.error('Relance avec : npm run reinstaller-base -w backend -- --confirmer');
  process.exit(1);
}

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const env = resolve(racine, '.env');
if (!existsSync(env)) {
  console.error('Refusé : .env introuvable. Lance d\'abord : npm run preparer-env -w backend');
  process.exit(1);
}
process.loadEnvFile(env);
const { PHX_API_MDP, PHX_TRAITEMENT_MDP } = process.env;
if (!PHX_API_MDP || !PHX_TRAITEMENT_MDP) {
  console.error('Refusé : PHX_API_MDP ou PHX_TRAITEMENT_MDP est vide dans .env.');
  process.exit(1);
}

function psql(...args) {
  const r = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'database', 'psql', '-U', 'postgres', '-d', 'phoenix', '-q', '-v', 'ON_ERROR_STOP=1', ...args],
    { cwd: racine, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
  );
  if (r.status !== 0) {
    console.error('Échec :', `${r.stderr ?? ''}${r.error?.message ?? ''}`.trim());
    console.error('Vérifie que Docker Desktop est démarré et que le service « database » tourne (docker compose up -d database).');
    process.exit(1);
  }
}

psql('-c', "SET phoenix.environnement = 'DEV'", '-f', '/database/Phoenix_BDD_Reset_DEV_v1.0.sql');
console.log('Base de développement remise à zéro.');
psql('-f', `/database/${BASE}`);
psql('-v', `api_mdp=${PHX_API_MDP}`, '-v', `traitement_mdp=${PHX_TRAITEMENT_MDP}`, '-f', `/database/${CONNEXION}`);
console.log(`Base réinstallée : ${BASE}, comptes de connexion.`);

function lancer(commande, args, options = {}) {
  const r = spawnSync(commande, args, { cwd: racine, stdio: 'inherit', ...options });
  if (r.status !== 0) throw new Error(`Échec : ${commande} ${args.join(' ')}`);
}

lancer('node', ['backend/scripts/amorcer-dev.mjs']);
lancer('docker', ['compose', 'restart', 'backend-interne', 'backend-fournisseur']);
// v1.34 · Le jeu de démonstration se charge sans IA (IA_MODE=off) : avec un modèle local, chaque offre prendrait
// plusieurs minutes et l'attente de la file (2 min) échouerait. Le service reprend ensuite les réglages du .env.
const iaDuEnv = process.env.IA_MODE || 'off';
lancer('docker', ['compose', 'up', '-d', '--force-recreate', '--no-deps', 'traitement'], { env: { ...process.env, IA_MODE: 'off' } });

// Le jeu de démonstration a besoin d'une API qui sert les deux espaces : elle tourne le temps du script.
const API_DEMO = 'phoenix-demo-api';
spawnSync('docker', ['rm', '-f', API_DEMO], { cwd: racine, stdio: 'ignore' });
lancer('docker', ['compose', 'run', '-d', '--rm', '--no-deps', '--name', API_DEMO, '-e', 'ESPACE=tous', '-e', 'PORT=3002',
  '-p', '127.0.0.1:3002:3002', 'backend-interne'], { stdio: 'ignore' });
try {
  let prete = false;
  for (let i = 0; i < 120 && !prete; i++) {
    prete = await fetch('http://127.0.0.1:3002/api/health').then((r) => r.ok, () => false);
    if (!prete) await new Promise((fin) => setTimeout(fin, 1000));
  }
  if (!prete) throw new Error('API de démonstration injoignable');
  // Sortie gardée dans un fichier : sa dernière ligne porte les repères de dates (DATES [...])
  const envDemo = { ...process.env, PHOENIX_ENV: 'DEV', PHOENIX_API_URL: 'http://127.0.0.1:3002/api', PHOENIX_TRAITEMENT: 'docker' };
  const demo = spawnSync('node', ['scripts/demo-mot01.mjs'], { cwd: resolve(racine, 'backend'), env: envDemo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  process.stdout.write((demo.stdout ?? '').split(/\r?\n/).filter((l) => !l.startsWith('DATES ')).join('\n') + '\n');
  if (demo.status !== 0) throw new Error('Échec du jeu de démonstration');
  const sortie = resolve(tmpdir(), `phoenix-demo-${process.pid}.txt`);
  writeFileSync(sortie, demo.stdout);
  // Dates recalées sur un calendrier de projet réaliste (les actions du jeu se sont faites en quelques minutes)
  lancer('node', ['scripts/dater-demo-dev.mjs', sortie], { cwd: resolve(racine, 'backend'), env: envDemo });
} finally {
  spawnSync('docker', ['rm', '-f', API_DEMO], { cwd: racine, stdio: 'ignore' });
  if (iaDuEnv !== 'off') {
    spawnSync('docker', ['compose', 'up', '-d', '--force-recreate', '--no-deps', 'traitement'], { cwd: racine, stdio: 'inherit' });
    console.log(`Service de traitement relancé avec l'IA du .env (IA_MODE=${iaDuEnv}).`);
  }
}
console.log('Base prête : comptes et projets de démonstration chargés.');
