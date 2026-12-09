# database

La base de données PostgreSQL 16 de Phoenix : script d'installation complet, tests des règles, comptes de développement et migrations. Pour tous les pôles. La base porte les règles métier et les règles d'accès : l'API ne fait que les appliquer.

| Fichier ou dossier | Rôle |
|---|---|
| `Phoenix_BDD_v*.sql` | Script complet et unique d'une base neuve : tables, vues, fonctions, déclencheurs, rôles, droits. Docker l'exécute au premier démarrage d'un volume neuf. |
| `Phoenix_BDD_Tests_v*.sql` | Tests des règles de la base (plusieurs centaines de règles testées), à lancer sur une base vide. |
| `Phoenix_Comptes_Connexion_DEV_v*.sql` | Développement uniquement : comptes de connexion de l'API, de l'API fournisseur et du service de traitement (mots de passe passés en paramètre). Ne touche à aucune table. |
| `Phoenix_BDD_Reset_DEV_v*.sql` | Remise à zéro de la base, développement uniquement (refusée hors DEV). |
| `migrations/` | Évolutions numérotées du schéma, pour mettre à jour une base installée sans perdre ses données. Voir `migrations/README.md`. |

La version courante de chaque fichier est celle du fichier présent dans ce dossier. Les noms de ces scripts sont cités dans `compose.yaml` : si l'un change de nom, adapter `compose.yaml` dans le même commit. Les versions remplacées vont dans `archive/database/`.

Toute évolution du schéma s'écrit deux fois : dans un fichier de `migrations/` et dans le script complet. La CI refuse les deux chemins s'ils divergent.

## Commandes

Depuis la racine du dépôt (PowerShell) :

```powershell
docker compose up -d database          # installe la base au premier démarrage
docker compose exec database psql -U postgres -d phoenix -f /database/Phoenix_BDD_Tests_v1.41.sql   # tests de la base, sur une base vide ; remplacer v1.41 par la version courante
npm run reinstaller-base -w backend -- --confirmer   # repart d'une base de développement neuve (efface les données)
```

Sous Git Bash, préfixer par `MSYS_NO_PATHCONV=1` les commandes qui contiennent un chemin `/database/...`.

Voir aussi : [README principal](../README.md) (partie 4), [schéma de la base](../architecture/schema/README.md).

---

## Sous-dossier `database/migrations/`



Les migrations de la base : une évolution du schéma par fichier, numérotée, pour mettre à jour une base déjà installée sans perdre ses données (décision E-128). Pour les développeurs et le pôle Cloud, qui les applique au déploiement.

| Fichiers | Rôle |
|---|---|
| `NNNN_nom.sql` (numéros `0001` et suivants) | Une évolution du schéma chacune, appliquée dans l'ordre, dans une transaction, sous le rôle `phoenix_migration`. Chaque fichier explique en tête ce qu'il change et de quelle version à quelle version il fait passer la base. |
| `0001` | Mise en place du suivi : la table qui note les migrations déjà appliquées. |
| `0002` à `0008` | Premiers ajustements : rôle SAV en lecture seule, annulation d'un projet, index, numéro de RFQ, notifications, clé d'idempotence, réactivation de compte, annulation d'une RFQ en brouillon. |
| `0009` à `0013` | Rôle propre de l'API fournisseur, demandes de réactivation, habilitation et journal des prix, confidentialité décidée par la base, droits de l'ING et du PM. |
| `0014` à `0021` | Avancement par étape, documents cités dans la messagerie, commentaires sur les documents, clarification, non lus et alertes, tolérance des exigences, prix par ligne. |
| `0022` à `0029` | IA aux côtés de Python (extraction, explication des notes, hébergement UE, exigences lues dans une datasheet), fin de session après inactivité, circuit de validation, habilitation Secret du PM, édition en ligne de Word et Excel. |

Règles à respecter :

- Un fichier fusionné n'est jamais modifié : on ajoute une nouvelle migration.
- La même évolution est recopiée dans le script complet `database/Phoenix_BDD_v*.sql`, avec sa ligne dans la table `migration_appliquee` ; la CI (`scripts/tester-migrations.sh`) refuse les deux chemins s'ils divergent.
- Une migration qui crée une table l'ajoute aussi aux exclusions de `scripts/tester-migrations.sh`.
- Le premier travail fusionné prend le premier numéro libre sur `origin/main` ; le suivant se renumérote.

### Commandes

À la racine du dépôt (PowerShell) :

```powershell
$env:MIGRATION_DATABASE_URL = "…"                 # adresse de la base, avec le compte de migration
npm run migrer -w backend                          # applique ce qui reste
npm run migrer -w backend -- --verifier            # liste seulement ce qui reste à appliquer
```

La CI prouve les migrations avec `scripts/tester-migrations.sh` (à lancer sur une copie exacte du commit, pas sur le dossier de travail Windows).

Voir aussi : backend/scripts (partie « Sous-dossier `backend/scripts/` » de [backend/README.md](../backend/README.md)).
