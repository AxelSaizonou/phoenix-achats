# Phoenix : application d'achats sur mesure

> **In short (English).** Phoenix is a custom procurement application for an industrial engineering company: it brings the whole path of a component, from the request for quotation (RFQ) to the purchase order, into one secure tool, with a separate portal for suppliers. Stack: PostgreSQL 16 that enforces its own access rules (591 tested rules, row-level security, one database role per API), two NestJS APIs physically separated (employees and suppliers), two React portals, and a Python service that scans files and reads supplier offers (with an optional EU-hosted AI that suggests, never decides). Built in a team from September to December 2026; the client and all data in this repository are fictitious.

## En une phrase

Phoenix est une application d'achats sur mesure : elle réunit dans un seul outil tout le chemin d'un composant, de la demande de prix au fournisseur jusqu'à la commande, pour comparer les offres plus vite et garder la trace de chaque décision.

## Le contexte

Une entreprise d'ingénierie industrielle (ici, l'entreprise fictive **Bômi Industrie**) conçoit des installations pour ses clients, par exemple des tours de refroidissement pour une raffinerie. Pour chaque projet, ses ingénieurs consultent des fournisseurs, comparent les offres et commandent des moteurs, des ventilateurs ou des pompes. Le service après-vente doit ensuite retrouver, parfois des années plus tard, qui a fourni quoi et avec quels documents.

Ce travail se fait par courriel, Excel et dossiers partagés. Il fonctionne à environ 500 consultations par an. L'entreprise vise dix fois plus, avec une centaine de fournisseurs dans le monde et des obligations de sécurité plus fortes (NIS 2). Les tâches manuelles (retrouver la bonne version, recopier les offres pour les comparer, relancer) représentaient environ 3 270 heures par an selon les durées données par le client.

**Le circuit couvert, jusqu'à la commande :**

```mermaid
flowchart LR
  A[Spécification du client] --> B[Dossier de consultation<br/>datasheet + lettre RFQ]
  B --> C[RFQ publiée<br/>portail fournisseur]
  C --> D[Offres déposées<br/>antivirus puis lecture]
  D --> E[Échanges et révisions]
  E --> F[Comparaison<br/>notes pondérées]
  F --> G[Décision ING + PM]
  G --> H[Commande]
  H --> I[Documents finaux<br/>archives, SAV]
```

## Ce qui a été construit

| Côté métier | Côté technique |
|---|---|
| Une seule source par document, version en vigueur affichée | PostgreSQL 16 qui porte lui-même les règles d'accès et de cohérence : **591 règles testées** |
| Un portail pour les fournisseurs, qui ne voient que ce qui les concerne | Deux portails React et **deux API NestJS déployées séparément** (employés, fournisseurs), chacune avec son propre rôle de base |
| La lecture des offres pré-remplit la comparaison, l'ingénieur valide chaque valeur | Service Python : antivirus, puis extraction des offres PDF ; IA facultative hébergée en Europe, qui propose sans décider |
| Le classement est calculé, la décision reste humaine | Calcul pondéré reproductible ; chaque décision et chaque version journalisées, journal non modifiable |
| Droits par projet, par rôle et par niveau de confidentialité | Sécurité au niveau des lignes, habilitation par personne, double authentification en production |

Mesures : 100 utilisateurs simultanés tenus sans erreur (test de charge du 29/11/2026) ; migrations de base testées pour qu'une base mise à jour soit identique à une base neuve.

**Ce que Phoenix n'est pas.** Ni un ERP complet (pas de comptabilité ni de stocks : c'est un module d'achats, une brique d'ERP), ni un outil qui choisit à la place de l'ingénieur.

## Architecture

```mermaid
flowchart LR
  FOU[Fournisseurs] -->|Internet, WAF| PF[Portail fournisseur] --> AF[API fournisseur]
  EMP[Employés] -->|VPN + accès conditionnel| PI[Portail interne] --> AI[API interne]
  AF -->|rôle de base fournisseur| DB[(PostgreSQL 16<br/>règles et droits)]
  AI -->|rôle de base interne| DB
  TR[Service de traitement<br/>antivirus, lecture des offres] -->|file de travaux en base| DB
```

La base décide : une règle d'accès s'écrit d'abord dans PostgreSQL (fonction, déclencheur, sécurité au niveau des lignes), l'API applique sa réponse. Les routes internes n'existent pas dans l'API fournisseur. Le déploiement cible était Azure (Container Apps, PostgreSQL Flexible Server, Front Door) ; l'infrastructure réelle n'est pas publiée ici.

## Lancer la démonstration

Il faut Node.js 24 et Docker Desktop.

```powershell
npm install
npm run preparer-env -w backend          # crée .env avec des secrets tirés au hasard
docker compose up -d database            # installe la base au premier lancement
npm run comptes-connexion -w backend     # comptes que les API utilisent pour parler à la base
npm run amorcer -w backend               # utilisateurs fictifs
docker compose up -d --build             # six services
```

| Portail | Adresse |
|---|---|
| Employés (ingénieur, PM, SAV, administrateur) | http://localhost:5174 |
| Fournisseurs | http://localhost:5173 |
| Documentation des API | http://localhost:3001/api/docs (interne), http://localhost:3000/api/docs (fournisseur) |

En développement, la connexion est simulée : choisir un compte dans la liste. Pour des projets de démonstration complets : `npm run reinstaller-base -w backend -- --confirmer` (efface les données locales).

## Vérifier

```powershell
npm run typecheck
npm run build
docker compose exec database psql -U postgres -d phoenix -f /database/Phoenix_BDD_Tests_v1.41.sql   # sur une base vide
npm test -w backend                      # base et API démarrées
```

La CI (`.github/workflows/ci.yml`) rejoue les règles de la base, les tests de l'API et des portails, la sécurité de l'API, les migrations et une recherche de secrets. `scripts/ci-locale.sh` la rejoue dans un conteneur jetable.

## Carte du dépôt

| Dossier | Rôle |
|---|---|
| `backend/` | Les deux API NestJS (un seul code, `ESPACE=interne` ou `fournisseur`), scripts d'amorçage et de démonstration, tests |
| `frontend/` | Les deux portails React (Vite), tests de logique, d'affichage et de navigation |
| `database/` | Script complet de la base (v1.41), migrations numérotées, tests des règles, matrice des droits |
| `services/traitement/` | Service Python : antivirus, extraction des offres, IA facultative |
| `architecture/schema/` | Documentation du schéma, générée par tbls |
| `presentation/demo/` | Jeux de démonstration fictifs : RFQ, offres, datasheets, réponses d'IA enregistrées |
| `scripts/` | CI locale, test des migrations, installation de test, test de charge |
| `archive/database/` | Base v1.12, point de départ du test des migrations (une ancienne base doit arriver au même schéma qu'une base neuve) |
| `DESIGN.md` | Guide de design des portails |

Les documents de démonstration (RFQ, offres, offre scannée, fiches techniques, listes Excel, procédure Word) sont construits comme de vrais documents d'achat et d'ingénierie : cartouche, révisions, spécification numérotée, bordereau de prix, options, planning, écarts déclarés. Tout y est inventé et chaque page porte la mention « document fictif ». Ils sont produits par des scripts (`presentation/demo/jeux-ia/generer.mjs`, `generer_fichiers_demo.py`, `edition-en-ligne/generer.py`, `backend/scripts/demo-datasheet-e200.mjs`) ; les réponses attendues (`attendu.json`) sont exactes par construction.

Les réponses d'IA enregistrées (`presentation/demo/jeux-ia/rejeu/`) datent des versions précédentes de ces documents : le mode rejeu les retrouve par l'empreinte du PDF, il ne les retrouve donc plus. Pour les refaire : `services/traitement/comparer_ia.py --ia --enregistrer` avec un modèle assez rapide (moins de 5 minutes par offre, la limite du service).

## Équipe

Projet mené en équipe, de septembre à décembre 2026, pour un client industriel. Le nom du client, ses documents et ses données ne sont pas publiés : tout ce qui est ici est fictif.

| Personne | Rôle |
|---|---|
| Axel Saizonou | Data et développement : modèle de données et base PostgreSQL, API, portails, service de traitement, business case |
| Samy | Cybersécurité : analyse de risques EBIOS RM, mesures de sécurité, contributions au service de traitement et à l'API |
| Alexandre Mombanje | Cloud : architecture Azure, Terraform, déploiement (infrastructure non publiée) |

## Droits

Tous droits réservés. Ce dépôt est publié pour consultation ; aucune licence de réutilisation n'est accordée (voir `LICENSE`).
