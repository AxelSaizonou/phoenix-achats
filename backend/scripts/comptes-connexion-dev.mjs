// Crée (ou met à jour) les trois comptes de connexion de DÉVELOPPEMENT dans la base Docker :
// phx_api_dev, phx_api_fou_dev (API fournisseur, E-127) et phx_traitement_dev, avec les mots de passe du .env (jamais affichés).
// Exécute database/Phoenix_Comptes_Connexion_DEV_v1.2.sql dans le conteneur « database ». Rejouable.
// À lancer une fois par volume Docker (premier démarrage, ou après « docker compose down -v »).
// Usage : npm run comptes-connexion -w backend
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const r = spawnSync(
  'docker',
  ['compose', 'exec', '-T', 'database', 'psql', '-U', 'postgres', '-d', 'phoenix', '-v', 'ON_ERROR_STOP=1', '-q',
   '-v', `api_mdp=${PHX_API_MDP}`, '-v', `traitement_mdp=${PHX_TRAITEMENT_MDP}`,
   '-f', '/database/Phoenix_Comptes_Connexion_DEV_v1.2.sql'],
  { cwd: racine, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
);
if (r.status !== 0) {
  console.error('Échec :', (r.stderr || r.error?.message || '').trim());
  console.error('Vérifie que Docker Desktop est démarré et que le service « database » tourne (docker compose up -d database).');
  process.exit(1);
}
console.log('Comptes de connexion prêts : phx_api_dev, phx_api_fou_dev, phx_traitement_dev (mots de passe du .env).');
