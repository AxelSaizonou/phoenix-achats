# Phoenix : l'outil d'achats d'une entreprise d'ingénierie

**Phoenix est une application web qui aide une entreprise d'ingénierie à acheter les composants de ses installations** : demander un prix à plusieurs fournisseurs, recevoir leurs offres, les comparer, choisir et commander, sans perdre une seule décision en route.

Un exemple concret. Bômi Industrie (entreprise fictive) construit une tour de refroidissement pour une raffinerie. Il lui faut un moteur de 30 kW. L'ingénieur prépare la demande de prix (la « RFQ ») avec la fiche technique, l'envoie à trois fournisseurs, reçoit trois offres en PDF, vérifie que chacune respecte la fiche (puissance, rendement IE3, protection IP66...), compare les prix et les délais, puis le chef de projet valide le choix et la commande part. Cinq ans plus tard, le service après-vente doit retrouver qui a fourni ce moteur et avec quels documents.

Aujourd'hui, ce chemin passe souvent par le courriel, Excel et des dossiers partagés. Phoenix le réunit dans un seul outil, avec deux portails :

| Portail | Pour qui | Ce qu'on y fait |
|---|---|---|
| Employés | ingénieur, chef de projet, service après-vente, administrateur | préparer la RFQ, lire et comparer les offres, décider, commander, retrouver un dossier |
| Fournisseurs | les commerciaux des fournisseurs invités | voir les RFQ qui les concernent, déposer une offre, échanger, envoyer les documents finaux |

![Comparaison de trois offres de pompes : score, prix, délai, conformité](presentation/captures/4-comparaison.png)

**Ce que l'outil fait à la place des humains, et ce qu'il ne fait pas.** Il lit les offres PDF et pré-remplit le tableau de comparaison ; il calcule un classement selon des critères pondérés. L'ingénieur valide chaque valeur lue et la décision reste humaine : l'outil propose, il ne choisit jamais.

> **In English.** Phoenix is a web application for an engineering company's component purchasing: request for quotation, supplier offers, comparison, decision and purchase order in one tool, with a separate supplier portal. Built in a team (Sept.–Dec. 2026) for a real industrial client; the client and all data shown here are fictitious. Stack: PostgreSQL 16 enforcing its own access rules (591 tested rules, row-level security), two separately deployed NestJS APIs, two React portals, a Python service for antivirus scanning and offer extraction.

## Visite guidée

Les écrans viennent de l'application en fonctionnement, avec ses projets de démonstration. Personnes, entreprises et données sont inventées.

**1. La vue d'ensemble.** L'ingénieur voit tous ses achats rangés par étape, de la préparation à la commande, et ce qui attend une action de sa part.

![Vue d'ensemble : les achats rangés par étape](presentation/captures/1-vue-ensemble.png)

**2. Le dossier de consultation.** Il réunit les pièces envoyées aux fournisseurs et celles qu'on leur demande. Seules les versions en vigueur y entrent.

![Dossier d'une consultation : pièces envoyées et pièces demandées](presentation/captures/2-dossier-rfq.png)

**3. Le portail fournisseur.** Chaque fournisseur ne voit que les consultations où il est invité. Il y dépose son offre et échange avec l'acheteur.

![Portail fournisseur : les consultations d'un fournisseur](presentation/captures/3-portail-fournisseur.png)

**4. La comparaison** est l'écran montré en haut de cette page : les offres sont notées sur les mêmes critères pondérés, avec le prix, le délai et la conformité technique.

**5. La décision.** L'ingénieur propose, le chef de projet valide ; la commande ne part qu'ensuite.

![Circuit de décision d'une consultation](presentation/captures/5-decision.png)

## Les preuves

| Ce que le projet affirme | Où le vérifier sans rien installer |
|---|---|
| Les tests passent | [Exécutions de la CI](https://github.com/AxelSaizonou/phoenix-achats/actions/workflows/ci.yml) : règles de la base, API, portails dans un vrai navigateur, sécurité, migrations, recherche de secrets |
| La base porte 591 règles testées | [Tests des règles](database/Phoenix_BDD_Tests_v1.41.sql) et [schéma documenté](architecture/schema/README.md) |
| Les documents traités ressemblent à ceux du métier | [Une demande de prix](presentation/demo/jeux-ia/JEU-01/RFQ-NHR-MOT-01.pdf), [une offre reçue](presentation/demo/jeux-ia/JEU-01/Offre_Nordwind_JEU-01.pdf), [une offre scannée](presentation/demo/jeux-ia/JEU-04/Offre_Elmotec_JEU-04_scan.pdf), [une fiche technique](presentation/demo/DEMO-E200-DS-FAN-001_Datasheet_ventilateurs.pdf) |
| La lecture automatique des offres est mesurée | 91 champs sur 98 lus correctement sur les offres de test, sans IA ; les 7 manquants sont ceux de l'offre scannée |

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

## Carte du dépôt

| Dossier | Rôle |
|---|---|
| `backend/` | Les deux API NestJS (un seul code, `ESPACE=interne` ou `fournisseur`), scripts d'amorçage et de démonstration, tests |
| `frontend/` | Les deux portails React (Vite), tests de logique, d'affichage et de navigation |
| `database/` | Script complet de la base (v1.41), migrations numérotées, tests des règles, matrice des droits |
| `services/traitement/` | Service Python : antivirus, extraction des offres, IA facultative |
| `architecture/schema/` | Documentation du schéma, générée par tbls |
| `presentation/demo/` | Jeux de démonstration fictifs : RFQ, offres, datasheets, réponses d'IA enregistrées |
| `presentation/captures/` | Captures d'écran de ce README |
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

Tous droits réservés. Ce dépôt est publié pour être lu : aucune licence n'est accordée pour copier, installer, modifier ou réutiliser le code (voir `LICENSE`). Pour une démonstration ou une question, contactez Axel Saizonou sur LinkedIn ou ouvrez une [issue](https://github.com/AxelSaizonou/phoenix-achats/issues).
