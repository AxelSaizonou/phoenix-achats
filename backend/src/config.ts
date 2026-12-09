import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

// Fichier .env local (non versionné) à la racine du dépôt ; les variables déjà posées
// par l'environnement (Docker, Key Vault en production) restent prioritaires.
for (const candidat of [resolve(__dirname, '../../.env'), resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
  if (existsSync(candidat)) {
    process.loadEnvFile(candidat);
    break;
  }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  // Séparation physique (décision A + B du 02/11, E-93) : le même code est déployé deux fois.
  // interne : routes /api/interne seulement, jetons de l'annuaire Orvaine, aucune adresse publique.
  // fournisseur : routes /api/fournisseur seulement, jetons de l'annuaire fournisseurs, derrière Front Door.
  // tous : les deux espaces dans un seul processus, développement et tests uniquement.
  ESPACE: z.enum(['interne', 'fournisseur', 'tous']).default('tous'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL manquant : chaîne de connexion du compte membre de phoenix_api'),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  // Délais maximum (05/11) : une requête bloquée ne garde jamais une connexion du pool sans fin.
  DB_REQUETE_DELAI_MS: z.coerce.number().int().positive().default(15000),            // statement_timeout
  DB_CONNEXION_DELAI_MS: z.coerce.number().int().positive().default(5000),           // obtenir une connexion
  DB_TRANSACTION_INACTIVE_DELAI_MS: z.coerce.number().int().positive().default(30000), // transaction ouverte et inactive
  HTTP_DELAI_MS: z.coerce.number().int().positive().default(10000),                   // appels sortants (stockage Azure)
  // dev : connexion simulée (choix d'un compte de la base), réservée au développement.
  // entra : jetons Entra ID (interne) et Entra External ID (fournisseurs), vérifiés par JWKS.
  AUTH_MODE: z.enum(['dev', 'entra']).default('entra'),
  // Connexion simulée sur Azure (pôle Cyber, 07/11) : refusée par défaut, car l'API y est joignable
  // depuis le réseau (Front Door pour l'API fournisseur). Seule cette valeur exacte l'autorise, en
  // connaissance de cause (données fictives uniquement, règle WAF bloquant /api/dev/* côté fournisseur).
  AUTH_DEV_SUR_AZURE: z.string().optional(),
  // Variable posée par Azure Container Apps dans chaque conteneur : sert à détecter un déploiement Azure.
  CONTAINER_APP_NAME: z.string().optional(),
  DEV_JWT_SECRET: z.string().optional(),
  ENTRA_INTERNE_ISSUER: z.string().optional(),
  ENTRA_INTERNE_JWKS_URI: z.string().optional(),
  ENTRA_INTERNE_AUDIENCE: z.string().optional(),
  // Contexte d'authentification exigé dans le jeton (claim acrs), ex. c1 = « MFA requis » (Cyber 6, 03/11)
  ENTRA_INTERNE_MFA_ACRS: z.string().optional(),
  // US-27, TR-37 : seconde authentification avant l'export d'un package. Contexte d'authentification Entra
  // dédié (claim acrs, ex. c2), relié dans l'accès conditionnel à une stratégie « fréquence de connexion :
  // à chaque fois » + MFA. Absent en mode entra : l'export est refusé (jamais d'export sans preuve).
  ENTRA_INTERNE_EXPORT_ACRS: z.string().optional(),
  // Mode dev (connexion simulée) : l'export exige une connexion confirmée depuis moins de N minutes.
  EXPORT_AUTH_RECENTE_MIN: z.coerce.number().int().min(1).max(60).default(10),
  ENTRA_FOURNISSEUR_ISSUER: z.string().optional(),
  ENTRA_FOURNISSEUR_JWKS_URI: z.string().optional(),
  ENTRA_FOURNISSEUR_AUDIENCE: z.string().optional(),
  ENTRA_FOURNISSEUR_MFA_ACRS: z.string().optional(),
  // Configuration publique transmise au portail pour MSAL (aucun secret)
  ENTRA_INTERNE_CLIENT_ID: z.string().optional(),
  ENTRA_INTERNE_AUTHORITY: z.string().optional(),
  ENTRA_INTERNE_SCOPE: z.string().optional(),
  ENTRA_FOURNISSEUR_CLIENT_ID: z.string().optional(),
  ENTRA_FOURNISSEUR_AUTHORITY: z.string().optional(),
  ENTRA_FOURNISSEUR_SCOPE: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  STORAGE_MODE: z.enum(['local', 'azure']).default('local'),
  STORAGE_DIR: z.string().default('stockage-dev'), // même défaut que compose.yaml, .env.example et le service Python
  AZURE_STORAGE_ACCOUNT: z.string().optional(),
  AZURE_STORAGE_CONTAINER_QUARANTAINE: z.string().default('quarantaine'),
  AZURE_STORAGE_CONTAINER_SAIN: z.string().default('sain'),
  LINK_SECRET: z.string().optional(),
  LIEN_DUREE_SECONDES: z.coerce.number().int().positive().default(300),
  // sas : lien SAS direct vers Azure Blob (le navigateur doit joindre le stockage : réseau privé, VPN).
  // api : lien signé servi par l'API, qui lit le fichier par identité managée (stockage sans accès public).
  // Par défaut : api pour l'espace fournisseur (Internet), sas pour l'espace interne (VPN) (E-94).
  // « LIEN_MODE= » (vide, comme dans .env.example) vaut « non renseigné » : on applique le défaut ci-dessus.
  LIEN_MODE: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['sas', 'api']).optional()),
  FICHIER_TAILLE_MAX_MO: z.coerce.number().positive().default(50),
  // Modifier Word et Excel dans Phoenix (R-07, E-182) : « simulation » (le fichier modifié est joint en figeant) ou
  // « onlyoffice » (OnlyOffice Docs hébergé par Phoenix, modification à plusieurs ; SharePoint abandonné le 03/12).
  EDITION_MODE: z.enum(['simulation', 'onlyoffice']).default('simulation'),
  // Adresse d'OnlyOffice vue par le navigateur (script de l'éditeur) et vue par l'API (commandes, brouillons)
  ONLYOFFICE_URL_PUBLIQUE: z.string().url().optional(),
  ONLYOFFICE_URL_INTERNE: z.string().url().optional(),
  // Adresse de cette API vue par OnlyOffice (lecture de la révision de départ, rappels d'enregistrement), avec /api
  ONLYOFFICE_URL_PHOENIX: z.string().url().optional(),
  // Secret partagé avec OnlyOffice (JWT dans les deux sens) ; en production, il vient du coffre de secrets
  ONLYOFFICE_JWT_SECRET: z.string().optional(),
  // Durée de validité des liens donnés à l'éditeur (lecture de la révision, rappels) : une journée de travail
  ONLYOFFICE_LIEN_HEURES: z.coerce.number().int().positive().max(48).default(12),
});

const lu = schema.safeParse(process.env);
if (!lu.success) {
  throw new Error('Configuration invalide : ' + lu.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(' ; '));
}
export const config = lu.data;

/** Espaces servis par ce processus (R-DEV-05 : séparation physique en production). */
export const espacesActifs: ReadonlyArray<'interne' | 'fournisseur'> =
  config.ESPACE === 'tous' ? ['interne', 'fournisseur'] : [config.ESPACE];
export const espaceActif = (e: 'interne' | 'fournisseur') => espacesActifs.includes(e);

/** Mode des liens de téléchargement : en local, toujours un lien signé par l'API. */
export const lienParApi =
  config.STORAGE_MODE === 'local' || (config.LIEN_MODE ?? (config.ESPACE === 'interne' ? 'sas' : 'api')) === 'api';

// Garde-fous : aucune simulation hors développement
if (config.NODE_ENV === 'production' && config.AUTH_MODE === 'dev') {
  throw new Error('AUTH_MODE=dev est interdit en production : configurer Entra ID et Entra External ID.');
}
/** Déploiement Azure détecté : conteneur Azure Container Apps, ou stockage Azure Blob configuré. */
export const surAzure = Boolean(config.CONTAINER_APP_NAME) || config.STORAGE_MODE === 'azure';
if (config.AUTH_MODE === 'dev' && surAzure && config.AUTH_DEV_SUR_AZURE !== 'donnees-fictives-uniquement') {
  throw new Error(
    'AUTH_MODE=dev refusé sur Azure : la connexion simulée laisserait toute personne qui joint l’API se connecter ' +
      'sous n’importe quel compte, sans mot de passe. Configurer Entra ID et Entra External ID. Exception assumée, ' +
      'données fictives seulement : AUTH_DEV_SUR_AZURE=donnees-fictives-uniquement (et une règle WAF qui bloque /api/dev/*).',
  );
}
if (config.AUTH_MODE === 'dev' && (!config.DEV_JWT_SECRET || config.DEV_JWT_SECRET.length < 32)) {
  throw new Error('AUTH_MODE=dev : DEV_JWT_SECRET (32 caractères au moins) est obligatoire.');
}
if (config.NODE_ENV === 'production' && config.AUTH_MODE === 'entra' && config.ESPACE !== 'fournisseur' && !config.ENTRA_INTERNE_MFA_ACRS) {
  throw new Error('ENTRA_INTERNE_MFA_ACRS manquant en production : l’API interne doit exiger la preuve du MFA dans le jeton (claim acrs).');
}
if (config.NODE_ENV === 'production' && config.ESPACE === 'tous') {
  throw new Error('ESPACE=tous est réservé au développement : déployer une API interne (ESPACE=interne) et une API fournisseur (ESPACE=fournisseur).');
}
if (config.NODE_ENV === 'production' && config.ESPACE === 'fournisseur' && config.LIEN_MODE === 'sas') {
  throw new Error('ESPACE=fournisseur : LIEN_MODE=sas est interdit, le stockage n’a pas d’accès public (E-94). Utiliser LIEN_MODE=api.');
}
if (config.NODE_ENV === 'production' && config.STORAGE_MODE === 'local') {
  throw new Error('STORAGE_MODE=local est réservé au développement : configurer le stockage objet (Azure Blob).');
}

/** Racine du dépôt (backend/dist/.. /..) : base des chemins relatifs comme STORAGE_DIR. */
export const RACINE_DEPOT = resolve(__dirname, '..', '..');

export const modeDeveloppement = config.AUTH_MODE === 'dev';
export const origines = config.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

// Éditeur OnlyOffice : adresses et secret partagé obligatoires
if (config.EDITION_MODE === 'onlyoffice') {
  if (!config.ONLYOFFICE_URL_PUBLIQUE || !config.ONLYOFFICE_URL_INTERNE || !config.ONLYOFFICE_URL_PHOENIX) {
    throw new Error('EDITION_MODE=onlyoffice : ONLYOFFICE_URL_PUBLIQUE, ONLYOFFICE_URL_INTERNE et ONLYOFFICE_URL_PHOENIX sont obligatoires.');
  }
  if (!config.ONLYOFFICE_JWT_SECRET || config.ONLYOFFICE_JWT_SECRET.length < 32) {
    throw new Error('EDITION_MODE=onlyoffice : ONLYOFFICE_JWT_SECRET (32 caractères au moins) est obligatoire.');
  }
  // Les brouillons de l'éditeur sont gardés sur le disque de l'API : pas encore d'adaptateur Azure Blob pour eux
  if (config.STORAGE_MODE !== 'local') throw new Error('EDITION_MODE=onlyoffice : seul le stockage local est pris en charge pour l’instant.');
}

// Les liens servis par l'API sont signés (HMAC) : la clé est obligatoire dès qu'ils sont utilisés.
if (lienParApi && (!config.LINK_SECRET || config.LINK_SECRET.length < 32)) {
  throw new Error('Liens de téléchargement servis par l’API : LINK_SECRET (32 caractères au moins) est obligatoire.');
}
