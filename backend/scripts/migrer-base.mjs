// Met à jour une base déjà installée, sans perdre ses données (E-128).
// Usage : MIGRATION_DATABASE_URL=postgres://… npm run migrer -w backend
//         ajouter « -- --verifier » pour seulement lister ce qui reste à appliquer (code de sortie 2 s'il en reste).
// Le compte de connexion doit pouvoir prendre le rôle phoenix_migration. La chaîne de connexion n'est jamais affichée.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrer } from './migrations.mjs';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error('MIGRATION_DATABASE_URL manquant : chaîne de connexion du compte de déploiement.');
  process.exit(1);
}
const dossier = process.env.MIGRATIONS_DOSSIER ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../database/migrations');
const verifierSeulement = process.argv.includes('--verifier');

const client = new pg.Client({ connectionString: url, application_name: 'phoenix-migration' });
try {
  await client.connect();
  const restantes = await migrer(client, dossier, { verifierSeulement });
  if (verifierSeulement) {
    console.log(restantes.length ? `À appliquer : ${restantes.map((m) => m.fichier).join(', ')}` : 'Base à jour.');
    process.exitCode = restantes.length ? 2 : 0;
  } else {
    console.log(restantes.length ? `${restantes.length} migration(s) appliquée(s).` : 'Base à jour : aucune migration à appliquer.');
  }
} catch (e) {
  console.error(`Échec : ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
