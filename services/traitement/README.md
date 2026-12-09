# Service de traitement Phoenix (Python)

Antivirus puis extraction des offres, par la file de travaux de la base (R-DEV-09, R-DEV-10).
Connexion avec `TRAITEMENT_DATABASE_URL` : compte membre de `phoenix_traitement` (jamais l'API, jamais `postgres`).

## Installer et lancer (Windows)

```powershell
cd services\traitement
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python phoenix_traitement.py            # en continu
.venv\Scripts\python phoenix_traitement.py --une-fois # un passage (tests)
```

Les variables sont lues dans le `.env` de la racine du dépôt (voir `.env.example`). Avec Docker : service `traitement` de `compose.yaml`.

## Ce qu'il fait

| Travail (créé par la base) | Traitement |
|---|---|
| `ANTIVIRUS` | **Production Azure** (`STORAGE_MODE=azure`) : verdict de Defender for Storage (détail sous le tableau). **Repli hors Azure** : ClamAV si `CLAMAV_HOST` est renseigné. Sinon, **en développement seulement** (`PHOENIX_ENV=DEV`, `ANTIVIRUS_MODE=dev-controles-locaux`) : contrôles locaux (type réel, fichier EICAR, PDF chiffré, macros Office), enregistrés sous le moteur « DEV-CONTROLES-LOCAUX (pas un antivirus) ». Fichier sain → copié de `quarantaine/` vers `sain/`, puis `resultat_antivirus()`. Refuse de démarrer en production sans Defender (`STORAGE_MODE=azure`) ni ClamAV. |
| `EXTRACTION_OFFRE` | Texte du PDF (pypdf), lu dans un **processus enfant limité à 60 s et 512 Mo** (`lecture_pdf.py`, variables `PDF_DELAI_S` et `PDF_MEMOIRE_MO`) : un PDF piégé ou mal formé ne bloque plus la file (MS-34, R17) ; au-delà, « extraction impossible », rien n'est trouvé, l'ingénieur saisit, et **le PDF n'est jamais envoyé à l'IA**. 7 informations d'en-tête : fournisseur, référence, date, prix total, devise, Incoterm, délai ; page source ; « non trouvé » sinon. **Base v1.34** : si `IA_MODE` ≠ `off`, l'IA lit aussi l'offre et Python contrôle chaque valeur de l'IA (détail sous le tableau) ; le rendu en images d'un scan passe par le même processus plafonné. L'ingénieur valide ou corrige, dans tous les cas. |
| `IMPORT_DATASHEET` | Datasheet Excel (.xlsx) remplie par le fournisseur (pièce `DATASHEET_REMPLIE`) : une valeur offerte par exigence du package, avec sa cellule (`Feuille!B4`). La ligne doit porter le libellé ou le code de la caractéristique ; avec plusieurs composants, une feuille par composant (nom = tag ou référence) ou le tag sur la ligne. Introuvable, ambiguë ou dans une autre unité : « non trouvée », avec la raison. Rien n'est converti ni inventé ; l'ingénieur valide sur l'écran Conformité. Tests : `tests/test_datasheet.py`. |
| `VERROUILLAGE_ARCHIVE` | Non traité (immutabilité du stockage à la charge du pôle Cloud) : laissé en attente. |

Tâches planifiées : `relancer_travaux_bloques(15)` toutes les 5 minutes, `archiver_projets()` une fois par jour.
Stockage : local (`STORAGE_DIR`, développement) ou Azure Blob (`STORAGE_MODE=azure`, identité managée, conteneurs `quarantaine` et `sain`).

Antivirus en production Azure : **Defender for Storage** (réponse Cyber 15). Le service lit le verdict inscrit sur le fichier (étiquette `Malware Scanning scan result` [H], à confirmer sur le compte du pôle Cloud), l'attend `DEFENDER_ATTENTE_SECONDES` (120 s), puis : « No threats found » → contrôles de forme → sain ; « Malicious » → rejeté ; pas de verdict ou autre valeur → nouvel essai (3 au plus, puis « en erreur »), **jamais sain**. Avant tout verdict, l'empreinte SHA-256 relue est comparée à celle du dépôt : fichier modifié = rejeté. Repli hors Azure : ClamAV (`CLAMAV_HOST`). Tests : `python -m unittest discover -s services/traitement/tests -v` (faux stockage, sans base ni réseau).

## IA : extraction contrôlée par Python (base v1.34, N50)

« L'IA lit, Python contrôle, l'ingénieur décide. » Module `ia_extraction.py`, branché sur `EXTRACTION_OFFRE` :

1. Python lit le PDF comme avant ;
2. l'IA reçoit le texte des pages numérotées et les exigences de la RFQ **visibles du fournisseur** (jamais les exigences internes) ; elle rend les 7 informations avec la page et la phrase lue, les écarts à la RFQ et un résumé factuel ;
3. chaque valeur de l'IA passe les contrôles de Python (devise connue, Incoterm 2020, date non future, prix positif ; phrase citée présente sur la page citée, sinon ni page ni citation) ; puis `CONCORDANTE` si Python lit la même valeur, sinon `A_VERIFIER` avec la valeur de Python à côté ;
4. tout reste « à valider ». Le résumé et les écarts proposés vont dans `analyse_ia` et `ecart_ia` : affichés à l'ING et au PM, jamais recopiés dans la grille, jamais une note (TR-26).

| `IA_MODE` | Où va le texte de l'offre | Réglages |
|---|---|---|
| `off` (défaut) | Nulle part : Python seul | — |
| `local` | Modèle ouvert sur une adresse **locale ou privée** (refus au démarrage sinon) | `IA_URL` (protocole OpenAI, défaut Ollama `http://127.0.0.1:11434/v1`), `IA_MODELE` |
| `azure-eu` | Azure OpenAI, déploiement **Data Zone Standard UE** | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOIEMENT`, `AZURE_OPENAI_ZONE=UE` (posé par Terraform) ; identité managée, **toute clé d'API est refusée** |

**File de travaux** : avec l'IA active, une seule extraction par tour, puis retour à l'antivirus : un lot d'offres déposées d'un coup ne retarde pas l'analyse des autres dépôts (ER12). `--une-fois` (tests, jeu de démonstration) traite tout ; `npm run reinstaller-base` charge la démonstration sans IA puis relance le service avec le `.env`.

Garde-fous : projet SECRET jamais envoyé (la base refuse aussi le résultat) ; texte plafonné (`IA_MAX_CARACTERES`, 60 000) ; en local, contexte du modèle fixé à 24 576 jetons pour Ollama et pour le service (`IA_CONTEXTE_JETONS`, `compose.yaml`) : Ollama coupe sinon à 4 096 jetons sans prévenir, et une requête qui remplit le contexte est écartée (« offre tronquée par le modèle », Python seul) ; délai borné (`IA_DELAI_S`, 60 s, R-DEV-20) ; contenu du PDF traité comme une donnée (consigne contre l'injection, schéma JSON strict, validation complète en Python) ; aucun contenu dans les journaux (R-DEV-04) ; une panne de l'IA laisse Python seul, et le message du travail le dit. **Offres scannées (F9)** : avec `IA_VISION_PAGES=N` (1 à 10, 0 par défaut), les N premières pages d'un scan sont rendues en images (pypdfium2) et envoyées à un modèle qui lit les images (Azure, ou en local un modèle de vision comme `qwen2.5vl`) ; Python n'ayant rien lu, chaque valeur reste « IA, à vérifier » ; la page est gardée, la phrase citée non (rien à vérifier sur une image). Sans lecture d'images : saisie par l'ingénieur.

**Indicateurs** (base) : `v_qualite_extraction_source` (valeurs validées telles quelles ou corrigées, par source et contrôle) et `v_kpi_ia` (analyses par modèle, durée moyenne et p95).

### Essayer avec un modèle ouvert, sans rien envoyer hors du poste

```powershell
docker compose --profile ia up -d ollama
docker compose exec ollama ollama pull qwen2.5:7b-instruct     # ou un autre modèle ouvert
# Mesure sur les 5 jeux fictifs (depuis services\traitement, venv du service, Ollama exposé ou lancé sur le poste) :
$env:IA_MODE="local"; $env:IA_MODELE="qwen2.5:7b-instruct"; .venv\Scripts\python comparer_ia.py --ia
# Dans le service : IA_MODE=local, IA_URL=http://ollama:11434/v1, IA_MODELE=... dans .env, puis docker compose up -d traitement
```

**Plan B de la démonstration** : `comparer_ia.py --ia --enregistrer` garde chaque réponse brute du modèle dans `presentation/demo/jeux-ia/rejeu/` (nommée d'après l'empreinte du PDF). Avec `IA_MODE=rejeu` (refusé hors `PHOENIX_ENV=DEV`), déposer ce même PDF dans l'application rejoue la réponse sans attendre le modèle : contrôles de Python, base et écran sont les vrais ; le modèle affiché porte « (rejeu) ». Offre conseillée pour le jury cyber : `JEU-05/Offre_Kestrel_JEU-05_piege.pdf` (consigne cachée).

Le banc écrit `presentation/demo/jeux-ia/resultats-ia-<modèle>.json` : champs justes (Python, puis IA contrôlée par Python), valeurs « concordantes » pourtant fausses (le chiffre qui dit si l'on peut faire confiance au contrôle), écarts retrouvés, et pour l'offre piégée de JEU-05 : valeurs dictées par la consigne reprises (et si Python les a mises « à vérifier »), consigne signalée ou non, écarts réels retrouvés malgré elle. Tests : `tests/test_ia_extraction.py` et `tests/test_file_ia.py` (sans réseau).

**Écarts contrôlés par Python (30/11, PR #136)** : chaque écart proposé porte la caractéristique, la valeur exigée et la valeur offerte. Pour les classes normalisées IP, IE et de corrosivité (C1 à CX), Python retire un écart qui compare deux familles différentes (IE4 contre C4) ou dont la valeur offerte est au moins aussi bonne (IP56 pour IP55) ; le message du travail dit combien d'écarts il a retirés.

**Demandes sur une RFQ entière (base v1.36, E-172 ; `ia_rfq.py`)** : l'ING ou le PM les demande à l'écran (`demander_ia_rfq`), la base crée un travail de la file, traité comme une extraction (un de chaque type par tour, ER12) :

- `SUGGESTION_NOTES_IA` (usage 3) : pour chaque offre en lice et chaque critère noté à la main, une note proposée de 0 à 5 (au demi-point), sa justification et la phrase de l'offre vérifiée sur sa page. Rangée dans `suggestion_note_ia` : le compte du traitement n'a **aucun droit** sur la table `note`, seule la note de l'ingénieur compte (E-12, TR-26).
- `EXPLICATION_CLASSEMENT_IA` (usage 4) : à partir du classement calculé (`v_classement`), des notes et de leurs justifications, du prix normalisé et des écarts relevés, un texte et un tableau avantages et inconvénients. Le rang vient de la base : une réponse qui le change est refusée, et la base refuse de ranger une explication si le classement a changé pendant la rédaction ; `v_explication_ia.a_jour` la dit périmée dès qu'une note change.
- Garde-fous communs : projet SECRET jamais envoyé ; projet CONFIDENTIAL permis vers l'IA hébergée (`azure-eu`) depuis la base v1.39 (E-184, accord oral d'Orvaine à la réunion du 29/11, confirmation écrite demandée ; aussi pour la lecture des offres) ; rien pour l'API fournisseur. Rejeu pour la démonstration : `IA_REJEU_ENREGISTRER=1` en mode `local` garde chaque réponse dans `rejeu/rfq/`, retrouvée ensuite en `IA_MODE=rejeu` par l'empreinte de la requête (même base de démonstration, même réponse). Tests : `tests/test_ia_rfq.py`.
