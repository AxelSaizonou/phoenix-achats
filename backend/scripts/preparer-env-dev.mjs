// Prépare le fichier .env de DÉVELOPPEMENT à partir de .env.example (racine du dépôt).
// Remplit les quatre secrets avec des valeurs aléatoires (PHX_API_MDP, PHX_TRAITEMENT_MDP,
// DEV_JWT_SECRET, LINK_SECRET) et recopie les mots de passe dans DATABASE_URL et TRAITEMENT_DATABASE_URL.
// N'affiche aucun secret. Refuse d'écraser un .env existant (supprime-le d'abord si tu veux repartir de zéro).
// Usage : npm run preparer-env -w backend
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const modele = resolve(racine, '.env.example');
const cible = resolve(racine, '.env');

if (existsSync(cible)) {
  console.error('Refusé : .env existe déjà. Rien n\'a été modifié.');
  process.exit(1);
}

const secret = () => randomBytes(32).toString('base64url');
const valeurs = { PHX_API_MDP: secret(), PHX_TRAITEMENT_MDP: secret(), DEV_JWT_SECRET: secret(), LINK_SECRET: secret() };

let texte = readFileSync(modele, 'utf8');
for (const [nom, valeur] of Object.entries(valeurs)) {
  const ligne = new RegExp(`^${nom}=$`, 'm');
  if (!ligne.test(texte)) {
    console.error(`Refusé : la ligne « ${nom}= » est introuvable dans .env.example.`);
    process.exit(1);
  }
  texte = texte.replace(ligne, `${nom}=${valeur}`);
}
texte = texte.replace('<PHX_API_MDP>', valeurs.PHX_API_MDP).replace('<PHX_TRAITEMENT_MDP>', valeurs.PHX_TRAITEMENT_MDP);

writeFileSync(cible, texte, { flag: 'wx' });
console.log('.env créé : 4 secrets aléatoires remplis (non affichés). Ne jamais le commiter.');
