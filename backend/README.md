# backend

L'API de Phoenix, écrite en NestJS (framework Node.js) et TypeScript. Le même code est démarré deux fois : une API interne (employés) et une API fournisseur, physiquement séparées (décision A + B). Pour les développeurs.

| Fichier ou dossier | Rôle |
|---|---|
| `src/` | Code de l'API (voir le détail ci-dessous). |
| `scripts/` | Scripts de développement : préparer l'environnement, amorcer la base, jeux de démonstration, migrations. Voir `scripts/README.md`. |
| `test/` | Tests unitaires et de bout en bout de l'API. Voir `test/README.md`. |
| `package.json` | Dépendances et commandes npm de l'API. |
| `nest-cli.json`, `tsconfig.json` | Configuration de NestJS et de TypeScript. |

Dans `src/` :

| Dossier | Rôle |
|---|---|
| `main.ts`, `app.module.ts`, `config.ts` | Démarrage, assemblage des modules et configuration (validée au chargement). |
| `auth/` | Jetons, garde d'accès, droits (relais des règles de la base), seconde authentification, session. |
| `db/` | Accès à la base : transaction qui pose l'utilisateur courant. La base décide des règles, l'API les relaie. |
| `interne/` | Routes de l'espace interne (projets, RFQ, offres, documents, messages, administration, export, pilotage). |
| `fournisseur/` | Routes de l'espace fournisseur. |
| `fichiers/` | Stockage des fichiers, liens temporaires, téléchargement. |
| `edition/` | Modifier un Word ou un Excel dans Phoenix (éditeur OnlyOffice). |
| `annuaire/` | Vérification des jetons : un jeton ne vaut que pour l'annuaire qui l'a émis. |
| `common/` | Briques communes : validation, erreurs, idempotence, limitation du débit, CSV, délais. |

## Commandes

À la racine du dépôt (PowerShell) :

```powershell
npm run dev -w backend                  # une API avec les deux espaces (développement)
npm run build -w backend
npm run typecheck -w backend
npm test -w backend                     # parcours de bout en bout (base et API démarrées)
npm run test:unit -w backend            # tests unitaires, sans base
npm run test:securite -w backend        # sécurité de l'API, sur la base réelle
npm run test:couverture -w backend      # couverture des tests unitaires
```

Les commandes de préparation (`preparer-env`, `comptes-connexion`, `amorcer`, `reinstaller-base`, `migrer`) sont décrites dans `scripts/README.md`.

Voir aussi : [README principal](../README.md).

---

## Sous-dossier `backend/scripts/`



Scripts Node.js du développement : préparer l'environnement, remplir la base de démonstration, installer ou migrer la base. Pour les développeurs, en local. Les scripts de démonstration n'ont d'effet qu'en développement.

| Fichier | Rôle |
|---|---|
| `preparer-env-dev.mjs` | Crée `.env` à partir de `.env.example` avec des secrets aléatoires (refuse d'écraser un `.env` existant). N'affiche aucun secret. |
| `comptes-connexion-dev.mjs` | Crée ou met à jour les comptes de connexion de développement dans la base Docker. Rejouable. |
| `amorcer-dev.mjs` | Amorce la base de développement : organisations et comptes fictifs. Rejouable, ne supprime rien. |
| `reinstaller-base-dev.mjs` | Efface la base locale de développement et la réinstalle dans la version courante, puis recharge comptes et projets de démonstration. Demande une confirmation. |
| `migrer-base.mjs` | Met à jour une base déjà installée sans perdre ses données, en appliquant les migrations. |
| `migrations.mjs` | Logique des migrations : fichiers numérotés, empreintes, inscription dans la base. Utilisé par `migrer-base.mjs` et les tests. |
| `demo-mot01.mjs` | Jeu de démonstration : un projet par étape du processus d'achat, sur des données entièrement fictives. |
| `demo-cw500.mjs` | Projet de démonstration complet CW500 (six packages à des étapes différentes), anonymisé. |
| `demo-datasheet-e200.mjs` | Datasheet PDF fictive des ventilateurs du projet E200 (cartouche, tableau par sections), lue par l'IA en démonstration ; lancé seul, il écrit le PDF. |
| `dater-demo-dev.mjs` | Recale les dates du jeu de démonstration sur un calendrier de projet réaliste (développement uniquement). |

### Commandes

À la racine du dépôt (PowerShell) :

```powershell
npm run preparer-env -w backend        # crée .env avec des secrets aléatoires
npm run comptes-connexion -w backend   # comptes de connexion de développement
npm run amorcer -w backend             # comptes et organisations fictifs
npm run reinstaller-base -w backend -- --confirmer   # efface et réinstalle la base de développement
$env:MIGRATION_DATABASE_URL = "…"               # adresse de la base, avec le compte de migration
npm run migrer -w backend                        # met à jour une base sans perte ; ajouter « -- --verifier » pour seulement lister
```

Voir aussi : migrations (partie « Sous-dossier `database/migrations/` » de [database/README.md](../database/README.md)), [README principal](../README.md) (parties 0 à 3).

---

## Sous-dossier `backend/test/`



Les tests de l'API, avec le lanceur de test de Node (`node --test`). Pour les développeurs, avant de dire qu'un travail est fini. Les fichiers se reconnaissent à leur nom.

| Famille | Fichiers | Ce qu'elle vérifie |
|---|---|---|
| `*.unit.test.mjs` et `annuaire.test.mjs` | `config`, `connexion-dev`, `couverture-api`, `csv`, `delais`, `droits`, `edition`, `edition-onlyoffice`, `erreurs`, `fichiers`, `idempotence`, `limite-debit`, `migrations`, `modules`, `seconde-authentification`, `socle` | Briques de l'API une à une, sans base de données, sur le code compilé (il faut compiler avant). |
| `*.e2e.test.mjs` | `parcours`, `corrections` | Bout en bout : un package de la création du projet à la commande, puis les corrections de la réunion du 04/11, au travers de l'API et de la base réelle. |
| Tests sur la base réelle | `transaction`, `espaces`, `routes`, `journal`, `fichiers`, `edition`, `cloisonnement`, `base-sans-api`, `session-inactivite` | Sécurité et règles décidées par la base : identité limitée à la transaction, séparation des deux espaces, garde sur toutes les routes, journal, chaîne des fichiers, droits par projet et classification, protection sans passer par l'API, fin de session après inactivité. |
| `outils.mjs` | Outils communs | Appels HTTP à l'API réelle, fichiers d'essai fictifs. |
| `lister-routes.mjs` | Outil | Liste les routes réellement enregistrées par l'API, utilisée par `routes.test.mjs`. |

Ces tests ont besoin de la base et de l'API démarrées pour les familles « bout en bout » et « base réelle ». Pour les pièges connus (service de traitement à arrêter, API `ESPACE=tous` à part), voir `CLAUDE.md`.

### Commandes

À la racine du dépôt (PowerShell) :

```powershell
npm run test:unit -w backend       # tests unitaires (compile puis lance)
npm test -w backend                # bout en bout, base et API démarrées
npm run test:securite -w backend   # tests de sécurité sur la base réelle
npm run test:couverture -w backend # couverture des tests unitaires
```

Les tests de la base elle-même sont dans `database/Phoenix_BDD_Tests_v*.sql`.

Voir aussi : [CLAUDE.md](../CLAUDE.md), [database/](../database/README.md).
