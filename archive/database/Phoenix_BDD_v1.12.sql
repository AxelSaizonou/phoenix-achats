-- =============================================================================
-- PROJET PHOENIX · Base de données du MVP V1 · PostgreSQL 16 · version 1.12
-- Fichier : Phoenix_BDD_v1.12.sql · Livrable 4 · Pôle Data, groupe 1 · 07/11/2026 (v1.12 : pôle Cyber)
-- Un seul script installe tout (E-120) : tables, rôles et droits SQL, matrice des 69 droits.
-- À exécuter une fois, par l'administrateur du serveur, sur une base vide.
-- Sources : récapitulatif consolidé (docs/Phoenix_Recap_v4.25.md),
--           user stories MVP V1, grille Orvaine ORV-BID-MOT-01.
--
-- Version 1.1 : corrige les 5 fragilités relevées le 19/10 :
--  1. l'auteur de chaque action est l'utilisateur connecté, imposé par la base ;
--  2. l'affectation à un projet (avec son rôle) conditionne chaque action ;
--  3. le statut d'une offre ne suit que les transitions autorisées ;
--  4. aucune donnée métier n'est supprimable, le dossier est figé après l'attribution ;
--  5. plus de DROP SCHEMA : le script refuse de s'exécuter si la base existe déjà.
-- Applique aussi C-01 (« composant »), C-05 (4 niveaux de classification) et
-- C-07 (rôle par affectation à un projet, rôles et droits comme données).
-- Version 1.2 (19/10/2026, soir) : pièces typées du dossier RFQ et du dossier d'offre,
-- RFQ non publiable si une pièce obligatoire manque, offre incomplète acceptée mais
-- signalée (dérogation écrite pour la retenir), prix normalisé (D1), journal complet
-- découpé par année, vues de qualité des données (D4) et 6 indicateurs (KPI).
-- Version 1.3 (20/10/2026) : modèle réconcilié complet, 45 tables. Ajoute les 8 listes
-- contrôlées (référentiels gérés par l'ADM), les alias de composant, les références
-- externes des documents, la validation des documents en 3 étapes (auteur, vérification,
-- approbation), les exigences par composant, les valeurs offertes, les écarts. La RFQ
-- n'est plus publiable si un composant n'a pas sa datasheet validée (D-18, P-02, C-09).
-- Un écart non levé sur une exigence non négociable rend l'offre « incomplète ».
-- Version 1.4 (26/10/2026) : convention de chemin dans le stockage objet (E-79).
--  - Chaque fichier a une adresse fixe, calculée par la base à partir du projet, du
--    package, de l'objet métier et de l'empreinte SHA-256 du fichier :
--      révision de document : <projet>/<package>/doc/<référence>/rev-<indice>/<sha256>.<ext>
--      version d'offre      : <projet>/<package>/offre/org-<fournisseur>/v<numéro>/<sha256>.<ext>
--      commande             : <projet>/<package>/commande/<numéro de commande>/<sha256>.<ext>
--      pièce jointe         : <projet>/<package>/message/m-<message>/<sha256>.<ext>
--    (<package> = « commun » pour un document rattaché au projet seul).
--  - fichier : empreinte en hexadécimal minuscule, chemin au format convenu, nom
--    physique = empreinte, 1 024 caractères au plus (limite Azure Blob et Amazon S3).
--  - Le rattachement d'un fichier (révision, version d'offre, pièce, commande, pièce
--    jointe) est refusé si son chemin ne correspond pas exactement à l'adresse attendue :
--    un fichier ne peut ni changer de projet, ni porter un autre indice de révision.
--  - Fonctions chemin_* : l'API demande l'adresse à la base avant le dépôt (une seule
--    règle, pas de copie dans le code NestJS). Vues v_revision_fichier (téléchargement
--    d'une révision, R-DEV-17) et v_fichier_orphelin (fichier déposé jamais rattaché).
-- Version 1.5 (26/10/2026) : ajouts E-71 et E-78.
--  - File de travaux (table travail, E-68, R-DEV-09) : chaque fichier déposé crée son
--    analyse antivirus ; un fichier déclaré sain crée son extraction (offre) ou son import
--    (datasheet remplie). Le service Python prend un travail par prendre_travail()
--    (FOR UPDATE SKIP LOCKED : deux instances ne prennent jamais le même), le termine par
--    terminer_travail() ; 3 essais au plus, puis « en erreur ».
--  - Quarantaine (R-DEV-10) : statut antivirus EN_ATTENTE → SAIN ou REJETE (motif
--    obligatoire), posé uniquement par le traitement automatique (resultat_antivirus) ;
--    une RFQ ne se publie pas si une pièce du dossier n'est pas « saine ».
--  - Journal pseudonymisé (E-70, R-DEV-04) : ni nom, ni prénom, ni e-mail dans le journal ;
--    anonymiser_utilisateur() (ADM) rend le journal non identifiant sans le modifier (RGPD).
--    Le journal porte le projet concerné (mesure de l'activité, archivage).
--  - Archivage (E-78) : date d'installation et de clôture du projet ; un projet clôturé
--    sans activité depuis le délai paramétré (36 mois [HYPOTHÈSE]) passe « archivé » par
--    archiver_projets() (tâche planifiée) : lecture seule, verrouillage du stockage demandé
--    (travail VERROUILLAGE_ARCHIVE) ; le PM peut le reprendre (retour à « clôturé »).
--  - Comptes de la base (E-69) : script séparé Phoenix_Comptes_v1.0.sql.
-- Version 1.6 (27/10/2026) : recherche universelle d'un composant (E-85, US-24, US-28).
--  - Le SAV, l'ingénieur ou le PM tape n'importe quelle écriture liée à un composant :
--    tag de la convention maîtresse du projet, tag MARSA (client), tag Orvaine, tag EPC,
--    référence fournisseur, ancien tag, numéro de série, référence d'un document qui le
--    décrit (Orvaine ou externe), numéro de commande, ou un mot de sa désignation.
--  - normaliser_code() : la comparaison ignore casse, espaces, tirets, points et accents
--    (« 42pmp fan 001 » = « 42PMP-FAN-001 ») ; d'abord les correspondances exactes, puis
--    les partielles (au moins 3 caractères).
--  - Forme normalisée stockée (colonnes calculées *_norm) sur composant, alias, document,
--    référence externe et commande : la recherche ne recalcule rien (mesuré : ≈ 40 ms
--    pour 60 000 composants et 180 000 alias).
--  - Unicité contrôlée sur la forme normalisée : « M-201A » et « M201A » ne peuvent plus
--    désigner deux composants d'un même projet (tag ou alias).
--  - Nouveau type d'alias SERIE (numéro de série du fabricant, saisi à la livraison).
--  - rechercher_composant() : limitée aux projets du compte connecté, journalisée ;
--    vues v_composant_identifiants (toutes les écritures d'un composant) et
--    v_projet_avancement (avancement d'un projet, calculé, A7 de l'analyse de la maquette).
-- Limite connue : les marqueurs de session (utilisateur, traitement automatique) sont posés
-- par l'API ; la base lui fait confiance. Les droits des comptes (Phoenix_Comptes_v1.0)
-- empêchent l'API de poser un résultat antivirus ou de terminer un travail.
--
-- Convention pour l'API (pôle Dev) : après l'authentification SSO, au début de
-- chaque transaction :   SET LOCAL phoenix.utilisateur_id = '<id du compte connecté>';
-- Sans cette ligne, toute écriture est refusée (sauf installation et traitements
-- automatiques explicitement autorisés).
--
-- Limite : la base fait confiance à l'API pour l'identité transmise. Seuls l'API et
-- le compte technique de l'API peuvent écrire ; ce compte ne doit être ni
-- propriétaire des tables ni super-utilisateur (question au pôle Cyber).
--
-- Version 1.7 (03/11/2026) : décisions d'Axel du 03/11 (Phoenix_Analyse_Ecarts_v1.0, partie 5) et
-- compte rendu client du 26/10 :
--  E-96  Nature (équipement, composant, instrument) déduite du type du composant ;
--        l'écran ne la demande plus. La distinction d’Orvaine (D-16) reste en base.
--  E-97  Identifiants générés par Phoenix, sans saisie (D-19, P-03, DV-02, CR du 26/10) :
--          projet     ORV-2026-001              (préfixe, année, numéro remis à 1 chaque année)
--          package    MOT-01                    (type du package, rang dans le projet)
--          composant  ORV-2026-001-MOT-01-003   (nouvelle colonne composant.reference)
--          document   ORV-2026-001-MOT-01-007-DS (famille EN FIN, demande du client)
--        Préfixe et nombre de chiffres : paramètres gérés par l'ADM (table parametre).
--        Un identifiant n'est jamais réutilisé ni modifié. Une valeur fournie explicitement
--        reste acceptée pour le projet, le package et le document (reprise de l'existant,
--        E-52, et jeux de test) ; l'application ne la propose pas.
--  E-98  Tag client facultatif à la création ; ajouté plus tard (alias, recherche E-85).
--  E-99  Poids de la grille verrouillés à la PREMIÈRE NOTATION, et non plus au premier
--        dépôt : la grille se construit surtout après réception des offres (CR du 26/10).
--        La somme des poids = 1 est exigée à la première note, plus au dépôt d'une offre.
--  E-100 Phase des pièces exigées : OFFRE, ATTRIBUTION, COMMANDE. Seules les pièces de
--        phase OFFRE rendent une offre « incomplète » (dossier fournisseur souple, CR 26/10).
--  G6    Identifiant d'annuaire (Entra « oid ») sur le compte, facultatif et unique
--        (modèle adopté E-27, partie 4.1) ; jamais écrit dans le journal (E-70).
--
-- Version 1.8 (05/11/2026) : un seul script propre, et les corrections de la réunion du 04/11.
--  Script : la v1.7 empilait le modèle v1.6 (partie 1) et ses ajouts (partie 2, qui
--        redéfinissait des fonctions et modifiait des tables). Chaque objet n'est plus
--        défini qu'une fois, à sa place ; il n'y a plus de script de mise à jour
--        (Phoenix_BDD_Migration_v1.7.sql archivé, décision d'Axel du 05/11 : on repart
--        d'une base neuve). Contrôle du 05/11 : la structure obtenue est identique à celle
--        de la v1.7 (pg_dump --schema=phoenix comparé), à une différence près, voulue :
--        les 5 paramètres des identifiants sont posés à l'installation, sans ligne de journal.
--  E-109 Affectation par le PM (A1, réunion du 04/11) : le PM d'un projet affecte et retire
--        les ingénieurs et les SAV de ce projet. Il ne touche ni à un autre PM ni à sa propre
--        affectation ; l'ADM garde la gestion complète. Droit AFFECTATION_GERER donné au PM
--        (Phoenix_Droits_v1.2.sql).
--  E-110 Nom d'un projet modifiable avec un motif (A3) : le motif est obligatoire et le
--        journal garde l'ancien nom, le nouveau et le motif (action RENOMMAGE). Le code du
--        projet ne change jamais (E-97).
--  E-111 Types de composant par type de package (A5) : table type_package_composant, gérée
--        par l'ADM. Un composant n'entre que dans un package dont le type l'admet. Quatre
--        types de composant ajoutés (arbre, accouplement, actionneur, capteur de vibrations).
--        [HYPOTHÈSE] liste de départ à valider avec les ingénieurs d’Orvaine.
--  E-106 Exigence supprimable tant que la RFQ n'est pas publiée (A6), avec un motif tracé
--        au journal (action SUPPRESSION) ; après la publication, on la désactive seulement.
--  Convention pour l'API : une action qui exige un motif le pose dans la même transaction,
--        SET LOCAL phoenix.motif = '<motif>' (comme phoenix.utilisateur_id). 5 caractères
--        au moins, sinon la base refuse.
--
-- Version 1.9 (05/11/2026) : E-104, réviser une RFQ déjà publiée (validée par Axel le 05/11).
--  Comme l'indice d'un plan : entre la publication et l'attribution, l'ING ou le PM ouvre une
--  révision (rfq.revision_en_cours), ajoute des pièces au dossier, remplace une pièce par sa
--  révision en vigueur, ajoute une pièce demandée ; rien n'est retiré (une pièce remplacée garde
--  l'indice où elle l'a été). publier_revision_rfq() contrôle le dossier comme une publication,
--  exige un motif (10 caractères au moins), une date limite au moins égale à l'ancienne, écrit
--  l'indice dans rfq_revision et prévient tous les fournisseurs dans le canal général.
--  abandonner_revision_rfq() défait une révision non publiée. Les fournisseurs ne voient que
--  l'état publié (vues v_dossier_rfq_publie et v_piece_exigee_publiee) ; chaque version d'offre
--  garde l'indice de la RFQ auquel elle répond (version_offre.indice_rfq).
--
-- Version 1.10 (07/11/2026) : un seul script (E-120). Les anciens fichiers Phoenix_Comptes_v1.2 et
-- Phoenix_Droits_v1.2 sont repris à la fin de celui-ci. Le script crée le rôle phoenix_migration,
-- s'exécute sous ce rôle et lui laisse tous les objets, avec ou sans superutilisateur (Azure).
-- Aucune table, règle ni donnée ne change par rapport à la v1.9.
--
-- Version 1.11 (07/11/2026) : un ADM ne se donne pas accès au contenu (E-07, E-121). Il ne change pas le
-- rôle de son propre compte ; un compte affecté à un projet ne devient pas ADM ; role_sur_projet()
-- ignore les comptes ADM et FOU.
--
-- Version 1.12 (07/11/2026, pôle Cyber) : est_auto() vaut « faux », et non NULL, sur une connexion
-- qui n'a jamais posé phoenix.auto. Avant, « IF NOT est_auto() » valait NULL et les règles qu'il
-- garde étaient sautées pour tout client autre que l'API (outil de requête, VM d'administration du
-- flux R8, script) : un PM pouvait affecter à un projet qui n'est pas le sien, une révision validée
-- devenait modifiable. L'API posait déjà phoenix.auto à chaque transaction : le portail n'était
-- pas exposé. Aucune table, règle ni donnée ne change (R3, R5, R6 ; « la base prime sur l'API »).
--
-- Tout s'exécute dans UNE transaction (BEGIN ... COMMIT) : une erreur au milieu ne laisse
-- pas de base à moitié installée.
--
-- Exécution : psql -v ON_ERROR_STOP=1 -f Phoenix_BDD_v1.12.sql
-- =============================================================================

\set ON_ERROR_STOP 1
BEGIN;

-- v1.10 · E-120 · Le rôle propriétaire existe avant le schéma, et tout s'exécute sous ce rôle.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'phoenix_migration') THEN
    CREATE ROLE phoenix_migration NOLOGIN;
  END IF;
  EXECUTE format('GRANT CREATE, TEMP ON DATABASE %I TO phoenix_migration', current_database());
END $$;
GRANT phoenix_migration TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
SET LOCAL ROLE phoenix_migration;

CREATE SCHEMA phoenix;          -- échoue volontairement si le schéma existe déjà
SET search_path = phoenix;
SET check_function_bodies = false;   -- fonctions déclarées avant les tables qu'elles lisent

-- -----------------------------------------------------------------------------
-- 0. Fonctions utilitaires
-- -----------------------------------------------------------------------------

CREATE FUNCTION utilisateur_courant() RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('phoenix.utilisateur_id', true), '')::bigint
$$;

CREATE FUNCTION refuser(msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'PHOENIX : %', msg USING ERRCODE = 'P0001';
END $$;

-- Marqueur des changements faits par la base elle-même (statuts automatiques)
-- v1.12 : COALESCE, sinon NULL sur une connexion qui n'a jamais posé phoenix.auto (règles sautées)
CREATE FUNCTION est_auto() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('phoenix.auto', true) = 'on', false)
$$;
CREATE FUNCTION auto(etat boolean) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('phoenix.auto', CASE WHEN etat THEN 'on' ELSE '' END, true)
$$;
-- v1.8 · Motif d'une action sensible (renommage d'un projet, suppression d'une exigence) :
-- posé par l'API dans la transaction (SET LOCAL phoenix.motif), 5 caractères au moins.
CREATE FUNCTION exiger_motif(quoi text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE m text := trim(COALESCE(current_setting('phoenix.motif', true), ''));
BEGIN
  IF length(m) < 5 THEN
    PERFORM refuser(quoi || ' : motif obligatoire (5 caractères au moins), il est gardé au journal');
  END IF;
  RETURN left(m, 500);
END $$;

-- v1.4 · Segment de chemin : minuscules, lettres, chiffres, point, tiret, souligné.
-- Tout autre caractère (espace, barre oblique, accent) devient « - ». Un segment commence
-- et finit par une lettre ou un chiffre : « .. » (remonter d'un dossier) est impossible.
CREATE FUNCTION segment_chemin(t text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE s text;
BEGIN
  s := lower(regexp_replace(trim(COALESCE(t, '')), '[^A-Za-z0-9._-]+', '-', 'g'));
  s := regexp_replace(s, '^[._-]+|[._-]+$', '', 'g');
  IF s = '' THEN
    PERFORM refuser('chemin : segment vide après normalisation (« ' || COALESCE(t, '') || ' »)');
  END IF;
  RETURN s;
END $$;

-- v1.6 · Forme de comparaison d'un code (tag, alias, référence, numéro de commande) :
-- majuscules, sans accent, lettres et chiffres seulement. « 42cws mtr-040 A » → « 42CWSMTR040A ».
-- Sert à la recherche et à l'unicité ; l'écriture d'origine est toujours conservée telle quelle.
CREATE FUNCTION normaliser_code(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT upper(regexp_replace(translate(COALESCE(t, ''),
           'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ',
           'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'), '[^A-Za-z0-9]', '', 'g'))
$$;

-- v1.4 · Nom physique d'un fichier : son empreinte SHA-256 et l'extension d'origine
-- (« Offre WENDAR v2.PDF » → « 3f9a…c1.pdf »). Le nom d'origine reste dans fichier.nom_origine.
CREATE FUNCTION nom_physique(sha text, nom text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(sha) || COALESCE('.' || lower(substring(nom FROM '\.([A-Za-z0-9]{1,10})$')), '')
$$;

-- =============================================================================
-- 1. ACTEURS, RÔLES ET ACCÈS · D-09, D-12, D-13 · US-07, US-25 · C-07
-- =============================================================================

-- Rôles comme données (D-09) : la V2 ajoute des lignes, pas des tables
CREATE TABLE role (
  role_code text PRIMARY KEY,
  libelle   text NOT NULL,
  portee    text NOT NULL CHECK (portee IN ('PROJET','GLOBAL','RFQ'))
);
INSERT INTO role VALUES
  ('ING','Ingénieur','PROJET'), ('PM','Project Manager (rôle acheteur)','PROJET'),
  ('SAV','Service après-vente (lecture seule)','PROJET'),
  ('ADM','Administrateur technique (sans accès au contenu métier)','GLOBAL'),
  ('FOU','Fournisseur (portail, limité à ses RFQ)','RFQ');

-- -----------------------------------------------------------------------------
-- RÉFÉRENTIELS · 8 listes contrôlées (volet Data du 17/10, partie 6) · gérées par l'ADM
-- Une valeur n'est jamais supprimée : elle est désactivée (actif = faux).
-- -----------------------------------------------------------------------------
CREATE FUNCTION trg_referentiel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF utilisateur_courant() IS NULL THEN
    IF EXISTS (SELECT 1 FROM utilisateur) THEN PERFORM refuser('référentiel : écriture sans utilisateur connecté'); END IF;
    RETURN NEW;                                  -- installation
  END IF;
  IF role_defaut_de(utilisateur_courant()) <> 'ADM' THEN
    PERFORM refuser('référentiel ' || TG_TABLE_NAME || ' : géré par l''ADM uniquement');
  END IF;
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) ->> 'code' <> to_jsonb(OLD) ->> 'code' THEN
    PERFORM refuser('référentiel : un code n''est jamais modifié (désactiver et en créer un autre)');
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE niveau_classification (
  code text PRIMARY KEY, libelle text NOT NULL, rang smallint NOT NULL UNIQUE,
  actif boolean NOT NULL DEFAULT true
);
INSERT INTO niveau_classification VALUES
  ('PUBLIC','Public',1,true), ('RESTRICTED','Restreint',2,true),
  ('CONFIDENTIAL','Confidentiel (données clients)',3,true), ('SECRET','Secret (savoir-faire Orvaine)',4,true);

CREATE TABLE type_package (code text PRIMARY KEY, libelle text NOT NULL, actif boolean NOT NULL DEFAULT true);
INSERT INTO type_package VALUES ('FAN','Ventilateur',true), ('MOT','Moteur',true), ('GBX','Réducteur',true),
  ('VLV','Vanne',true), ('PMP','Pompe',true), ('INST','Instruments',true);

CREATE TABLE type_composant (
  code text PRIMARY KEY, libelle text NOT NULL,
  nature text NOT NULL CHECK (nature IN ('EQUIPEMENT','COMPOSANT','INSTRUMENT')),
  actif boolean NOT NULL DEFAULT true
);
INSERT INTO type_composant VALUES
  ('TOUR','Tour de refroidissement','EQUIPEMENT',true), ('VENTILATEUR','Ventilateur','EQUIPEMENT',true),
  ('MOTEUR','Moteur','EQUIPEMENT',true), ('REDUCTEUR','Réducteur','EQUIPEMENT',true),
  ('POMPE','Pompe','EQUIPEMENT',true), ('FILTRE','Filtre','EQUIPEMENT',true),
  ('VANNE','Vanne','COMPOSANT',true), ('INSTRUMENT','Instrument','INSTRUMENT',true),
  ('AUTRE','Autre','COMPOSANT',true),
  -- v1.8 · E-111 : sous-ensembles courants d'un package [HYPOTHÈSE, à valider par Orvaine]
  ('ARBRE','Arbre de transmission','COMPOSANT',true), ('ACCOUPLEMENT','Accouplement','COMPOSANT',true),
  ('ACTIONNEUR','Actionneur de vanne','COMPOSANT',true), ('CAPTEUR_VIBRATION','Capteur de vibrations','INSTRUMENT',true);

-- v1.8 · E-111 (A5, réunion du 04/11) : types de composant admis par type de package. Le
-- package regroupe des composants ; un package « Moteur » ne propose plus un « Ventilateur ».
-- Géré par l'ADM : ajout et retrait (un retrait ne touche pas les composants déjà créés).
-- [HYPOTHÈSE] liste de départ à valider avec les ingénieurs d’Orvaine ; TOUR n'est admis
-- dans aucun package (une tour est un ensemble de packages, pas un composant d'achat).
CREATE TABLE type_package_composant (
  type_package   text NOT NULL REFERENCES type_package,
  type_composant text NOT NULL REFERENCES type_composant,
  PRIMARY KEY (type_package, type_composant)
);
INSERT INTO type_package_composant VALUES
  ('FAN','VENTILATEUR'), ('FAN','ARBRE'), ('FAN','ACCOUPLEMENT'), ('FAN','CAPTEUR_VIBRATION'), ('FAN','INSTRUMENT'), ('FAN','AUTRE'),
  ('MOT','MOTEUR'), ('MOT','CAPTEUR_VIBRATION'), ('MOT','INSTRUMENT'), ('MOT','AUTRE'),
  ('GBX','REDUCTEUR'), ('GBX','ARBRE'), ('GBX','ACCOUPLEMENT'), ('GBX','CAPTEUR_VIBRATION'), ('GBX','INSTRUMENT'), ('GBX','AUTRE'),
  ('VLV','VANNE'), ('VLV','ACTIONNEUR'), ('VLV','INSTRUMENT'), ('VLV','AUTRE'),
  ('PMP','POMPE'), ('PMP','MOTEUR'), ('PMP','ACCOUPLEMENT'), ('PMP','FILTRE'), ('PMP','INSTRUMENT'), ('PMP','AUTRE'),
  ('INST','INSTRUMENT'), ('INST','CAPTEUR_VIBRATION'), ('INST','AUTRE');
CREATE FUNCTION trg_type_package_composant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF utilisateur_courant() IS NULL THEN
    IF EXISTS (SELECT 1 FROM utilisateur) THEN PERFORM refuser('référentiel : écriture sans utilisateur connecté'); END IF;
  ELSIF role_defaut_de(utilisateur_courant()) <> 'ADM' THEN
    PERFORM refuser('référentiel type_package_composant : géré par l''ADM uniquement');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON type_package_composant
  FOR EACH ROW EXECUTE FUNCTION trg_type_package_composant();

CREATE TABLE famille_document (code text PRIMARY KEY, libelle text NOT NULL, actif boolean NOT NULL DEFAULT true);
INSERT INTO famille_document VALUES
  ('SPEC','Spécification',true), ('CALC','Note de calcul',true), ('DS','Datasheet',true),
  ('CKL','Checklist',true), ('ITP','Plan d''inspection et d''essais',true), ('BID','Tabulation des offres et budget',true),
  ('RFQ','Demande de prix',true), ('GA','Plan d''encombrement (GA)',true), ('PID','P&ID',true),
  ('HAZ','HAZOP',true), ('LST','Liste (équipements, alarmes)',true), ('DEC','Décision',true),
  ('SAL','Conditions vendues',true), ('PROC','Procédure',true), ('OM','Manuel O&M',true),
  ('PDR','Pièces de rechange',true), ('LIVRABLES','Livrables',true),
  ('CMT','Offre commentée historique (E-36)',true), ('AUTRE','Autre',true);

CREATE TABLE statut_documentaire (code text PRIMARY KEY, libelle text NOT NULL, ordre smallint NOT NULL UNIQUE, actif boolean NOT NULL DEFAULT true);
INSERT INTO statut_documentaire VALUES
  ('DFT','Brouillon',1,true), ('IFE','Émis pour consultation',2,true), ('IFA','Émis pour approbation',3,true),
  ('IFC','Émis pour construction',4,true), ('FIN','Final',5,true), ('SUP','Remplacé',6,true);

CREATE TABLE devise (code char(3) PRIMARY KEY, libelle text NOT NULL, actif boolean NOT NULL DEFAULT true);   -- ISO 4217
INSERT INTO devise VALUES ('EUR','Euro',true), ('USD','Dollar des États-Unis',true),
  ('GBP','Livre sterling',true), ('AZN','Manat azerbaïdjanais',true);

CREATE TABLE unite (code text PRIMARY KEY, libelle text NOT NULL, grandeur text NOT NULL, actif boolean NOT NULL DEFAULT true);
INSERT INTO unite VALUES
  ('kW','kilowatt','puissance',true), ('V','volt','tension',true), ('A','ampère','courant',true),
  ('Hz','hertz','fréquence',true), ('rpm','tour par minute','vitesse',true), ('°C','degré Celsius','température',true),
  ('bar','bar','pression',true), ('m3/h','mètre cube par heure','débit',true), ('mm','millimètre','longueur',true),
  ('µm','micromètre','épaisseur',true), ('kg','kilogramme','masse',true), ('dB(A)','décibel pondéré A','bruit',true),
  ('%','pour cent','rapport',true), ('semaine','semaine','durée',true), ('mois','mois','durée',true);

-- Caractéristique technique : la liste des lignes d'une datasheet (volet Data du 17/10).
-- La valeur exigée et la valeur offerte sont des données métier (EXIGENCE, VALEUR_OFFRE).
CREATE TABLE caracteristique (
  code        text PRIMARY KEY,
  libelle     text NOT NULL,
  type_valeur text NOT NULL CHECK (type_valeur IN ('NUMERIQUE','TEXTE')),
  unite       text REFERENCES unite,
  actif       boolean NOT NULL DEFAULT true,
  CHECK (type_valeur = 'NUMERIQUE' OR unite IS NULL)
);
INSERT INTO caracteristique VALUES
  ('PUISSANCE_NOMINALE','Puissance nominale','NUMERIQUE','kW',true),
  ('TENSION','Tension d''alimentation','NUMERIQUE','V',true),
  ('FREQUENCE','Fréquence','NUMERIQUE','Hz',true),
  ('VITESSE','Vitesse de rotation','NUMERIQUE','rpm',true),
  ('NOMBRE_POLES','Nombre de pôles','NUMERIQUE',NULL,true),
  ('CLASSE_RENDEMENT','Classe de rendement (IE)','TEXTE',NULL,true),
  ('INDICE_PROTECTION','Indice de protection (IP)','TEXTE',NULL,true),
  ('SYSTEME_PEINTURE','Système de peinture (ISO 12944)','TEXTE',NULL,true),
  ('EPAISSEUR_PEINTURE','Épaisseur du système de peinture','NUMERIQUE','µm',true),
  ('CLASSE_ISOLATION','Classe d''isolation','TEXTE',NULL,true),
  ('ATEX','Zone ATEX','TEXTE',NULL,true),
  ('NIVEAU_SONORE','Niveau sonore','NUMERIQUE','dB(A)',true),
  ('TEMPERATURE_AMBIANTE_MAX','Température ambiante maximale','NUMERIQUE','°C',true),
  ('DEBIT','Débit','NUMERIQUE','m3/h',true),
  ('PRESSION','Pression','NUMERIQUE','bar',true),
  ('MASSE','Masse','NUMERIQUE','kg',true),
  ('DELAI_LIVRAISON','Délai de livraison','NUMERIQUE','semaine',true);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['niveau_classification','type_package','type_composant','famille_document',
                           'statut_documentaire','devise','unite','caracteristique']
  LOOP
    EXECUTE format('CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.%I
                    FOR EACH ROW EXECUTE FUNCTION phoenix.trg_referentiel()', t);
  END LOOP;
END $$;

-- Droits par rôle : chargés depuis la matrice RBAC (Phoenix_RBAC_permission.sql).
-- L'API lit cette table pour afficher et autoriser ; la base garde les règles métier.
CREATE TABLE permission (
  role_code      text NOT NULL REFERENCES role,
  action         text NOT NULL,
  niveau_max     text REFERENCES niveau_classification,
  PRIMARY KEY (role_code, action)
);

CREATE TABLE organisation (
  organisation_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nom               text NOT NULL,
  type_organisation text NOT NULL CHECK (type_organisation IN ('ORVAINE','FOURNISSEUR','CLIENT','EPC')),
  pays              char(2),
  numero_tva        text,
  actif             boolean NOT NULL DEFAULT true,
  cree_par          bigint,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (nom, type_organisation)
);

-- Compte nominatif. role_defaut = groupe RBAC du compte ; le rôle effectif sur un
-- projet est celui de l'affectation (C-07). FOU : comptes externes, MFA obligatoire.
CREATE TABLE utilisateur (
  utilisateur_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organisation_id bigint NOT NULL REFERENCES organisation,
  email           text NOT NULL,
  nom             text NOT NULL,
  prenom          text,
  role_defaut     text NOT NULL REFERENCES role,
  mfa_active      boolean NOT NULL DEFAULT false,
  actif           boolean NOT NULL DEFAULT true,
  cree_par        bigint REFERENCES utilisateur,
  cree_le         timestamptz NOT NULL DEFAULT now(),
  id_annuaire     text CHECK (id_annuaire IS NULL OR length(trim(id_annuaire)) > 0),
  CONSTRAINT fou_mfa_obligatoire CHECK (role_defaut <> 'FOU' OR mfa_active OR NOT actif)
);
CREATE UNIQUE INDEX utilisateur_email_uq ON utilisateur (lower(email));
CREATE UNIQUE INDEX utilisateur_id_annuaire ON utilisateur (id_annuaire) WHERE id_annuaire IS NOT NULL;
ALTER TABLE organisation ADD FOREIGN KEY (cree_par) REFERENCES utilisateur;

-- Affectation : un rôle (ING, PM ou SAV) par personne et par projet
CREATE TABLE projet (
  projet_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_projet     text NOT NULL UNIQUE,
  nom             text NOT NULL,
  client_id       bigint REFERENCES organisation,
  classification  text NOT NULL DEFAULT 'CONFIDENTIAL'
                  CHECK (classification IN ('PUBLIC','RESTRICTED','CONFIDENTIAL','SECRET')),
  statut          text NOT NULL DEFAULT 'EN_COURS' CHECK (statut IN ('EN_COURS','CLOTURE','ARCHIVE')),
  date_installation date,                    -- v1.5 : mise en service chez le client (E-78)
  date_cloture    date,                      -- v1.5 : posée par Phoenix à la clôture
  archive_le      timestamptz,               -- v1.5 : posée par Phoenix à l'archivage
  cree_par        bigint NOT NULL REFERENCES utilisateur,
  cree_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (statut = 'EN_COURS' OR (date_installation IS NOT NULL AND date_cloture IS NOT NULL)),
  CHECK ((statut = 'ARCHIVE') = (archive_le IS NOT NULL))
);

CREATE TABLE affectation (
  projet_id      bigint NOT NULL REFERENCES projet,
  utilisateur_id bigint NOT NULL REFERENCES utilisateur,
  role_code      text NOT NULL REFERENCES role CHECK (role_code IN ('ING','PM','SAV')),
  actif          boolean NOT NULL DEFAULT true,       -- retrait = désactivation, jamais suppression
  affecte_par    bigint REFERENCES utilisateur,
  affecte_le     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (projet_id, utilisateur_id)
);

CREATE FUNCTION role_defaut_de(uid bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT role_defaut FROM phoenix.utilisateur WHERE utilisateur_id = uid AND actif
$$;
-- Rôle effectif d'un utilisateur interne sur un projet (NULL = aucun accès)
CREATE FUNCTION role_sur_projet(uid bigint, p bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT a.role_code FROM phoenix.affectation a JOIN phoenix.utilisateur u USING (utilisateur_id)
   WHERE a.utilisateur_id = uid AND a.projet_id = p AND a.actif AND u.actif
     AND u.role_defaut NOT IN ('ADM','FOU')   -- v1.11 · E-121
$$;
-- Le compte connecté doit avoir l'un des rôles demandés sur le projet
-- v1.5 · Un projet archivé est en lecture seule (E-78) ; le PM peut le reprendre
CREATE FUNCTION exiger_projet_modifiable(p bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT est_auto() AND (SELECT statut FROM projet WHERE projet_id = p) = 'ARCHIVE' THEN
    PERFORM refuser('projet archivé : lecture seule (le PM peut le reprendre, statut « clôturé »)');
  END IF;
END $$;
CREATE FUNCTION exiger_role(p bigint, roles text[], quoi text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_projet_modifiable(p);
  IF NOT COALESCE(role_sur_projet(utilisateur_courant(), p) = ANY (roles), false) THEN
    PERFORM refuser(quoi || ' : réservé à ' || array_to_string(roles, ' ou ') || ' affecté au projet');
  END IF;
END $$;
-- Le compte connecté est un fournisseur de cette organisation, invité sur la RFQ
CREATE FUNCTION est_fournisseur_invite(r bigint, fou bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM phoenix.utilisateur u
                  JOIN phoenix.invitation i ON i.utilisateur_id = u.utilisateur_id
                 WHERE u.utilisateur_id = phoenix.utilisateur_courant() AND u.actif
                   AND u.role_defaut = 'FOU' AND u.organisation_id = fou
                   AND i.rfq_id = r AND i.fournisseur_id = fou AND i.statut = 'ACTIVEE')
$$;

-- -----------------------------------------------------------------------------
-- Auteur imposé par la base (fragilité 1) : la colonne « *_par » reçoit toujours
-- l'utilisateur connecté, quelle que soit la valeur envoyée par l'API.
-- Argument 2 = 'auto' : écriture sans utilisateur permise (traitement automatique).
-- Argument 2 = 'installation' : permise tant qu'aucun compte n'existe.
-- -----------------------------------------------------------------------------
CREATE FUNCTION trg_auteur() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); col text := TG_ARGV[0]; mode text := COALESCE(TG_ARGV[1], '');
BEGIN
  IF uid IS NULL THEN
    IF mode = 'auto' OR (mode = 'installation' AND NOT EXISTS (SELECT 1 FROM utilisateur)) THEN
      RETURN NEW;
    END IF;
    PERFORM refuser('écriture sans utilisateur connecté (' || TG_TABLE_NAME || ')');
  END IF;
  IF role_defaut_de(uid) IS NULL THEN PERFORM refuser('compte inconnu ou désactivé'); END IF;
  NEW := jsonb_populate_record(NEW, jsonb_build_object(col, uid));
  RETURN NEW;
END $$;

-- Organisation : ADM ou PM (création d'un fournisseur pour le panel) ; installation
CREATE FUNCTION trg_organisation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF utilisateur_courant() IS NOT NULL AND role_defaut_de(utilisateur_courant()) NOT IN ('ADM','PM') THEN
    PERFORM refuser('organisation : création par ADM ou PM');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON organisation FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par','installation');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON organisation FOR EACH ROW EXECUTE FUNCTION trg_organisation();

-- Utilisateur : comptes internes par l'ADM ; comptes FOU par ING ou PM au moment de
-- l'invitation (sans ADM, US-07) ; cohérence rôle / organisation
CREATE FUNCTION trg_utilisateur() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t text; moi text := role_defaut_de(utilisateur_courant());
BEGIN
  SELECT type_organisation INTO t FROM organisation WHERE organisation_id = NEW.organisation_id;
  IF (NEW.role_defaut = 'FOU') <> (t = 'FOURNISSEUR') THEN
    PERFORM refuser('un compte FOU appartient à un fournisseur, un compte interne à Orvaine');
  END IF;
  IF NEW.role_defaut <> 'FOU' AND t <> 'ORVAINE' THEN PERFORM refuser('compte interne hors Orvaine'); END IF;
  -- v1.11 · E-121 : le rôle ne sert pas à contourner E-07
  IF TG_OP = 'UPDATE' AND NEW.role_defaut IS DISTINCT FROM OLD.role_defaut AND utilisateur_courant() IS NOT NULL THEN
    IF NEW.utilisateur_id = utilisateur_courant() THEN
      PERFORM refuser('un compte ne change pas son propre rôle');
    END IF;
    IF NEW.role_defaut = 'ADM' AND EXISTS (SELECT 1 FROM affectation a WHERE a.utilisateur_id = NEW.utilisateur_id AND a.actif) THEN
      PERFORM refuser('compte affecté à un projet : retirer ses affectations avant de lui donner le rôle ADM');
    END IF;
  END IF;
  IF utilisateur_courant() IS NOT NULL THEN
    IF NEW.role_defaut = 'FOU' AND moi NOT IN ('ING','PM','ADM') THEN
      PERFORM refuser('compte fournisseur : créé par ING, PM ou ADM');
    ELSIF NEW.role_defaut <> 'FOU' AND moi <> 'ADM' THEN
      PERFORM refuser('compte interne : créé ou modifié par l''ADM uniquement');
    END IF;
  ELSIF NEW.role_defaut <> 'ADM' THEN
    PERFORM refuser('installation : le premier compte est un ADM');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON utilisateur FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par','installation');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON utilisateur FOR EACH ROW EXECUTE FUNCTION trg_utilisateur();

-- Affectation : par l'ADM, ou par le PM du projet pour ses ING et SAV (v1.8, E-109) ;
-- un ADM n'est jamais affecté (pas d'accès au contenu)
CREATE FUNCTION trg_affectation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE moi bigint := utilisateur_courant();
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.projet_id <> OLD.projet_id OR NEW.utilisateur_id <> OLD.utilisateur_id) THEN
    PERFORM refuser('affectation : projet et personne non modifiables (retirer puis affecter)');
  END IF;
  IF NOT est_auto() AND role_defaut_de(moi) IS DISTINCT FROM 'ADM' THEN
    IF NOT COALESCE(role_sur_projet(moi, NEW.projet_id) = 'PM', false) THEN
      PERFORM refuser('affectation : gérée par l''ADM ou par le PM du projet');
    END IF;
    PERFORM exiger_projet_modifiable(NEW.projet_id);
    IF NEW.utilisateur_id = moi THEN
      PERFORM refuser('affectation : un PM ne modifie pas sa propre affectation (demander à l''ADM)');
    END IF;
    IF NEW.role_code NOT IN ('ING','SAV') OR (TG_OP = 'UPDATE' AND OLD.role_code NOT IN ('ING','SAV')) THEN
      PERFORM refuser('affectation : le PM affecte des ingénieurs et des SAV ; un autre PM est affecté par l''ADM');
    END IF;
  END IF;
  IF role_defaut_de(NEW.utilisateur_id) IN ('ADM','FOU') THEN
    PERFORM refuser('ADM et fournisseurs ne sont pas affectés à un projet');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON affectation FOR EACH ROW EXECUTE FUNCTION trg_auteur('affecte_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON affectation FOR EACH ROW EXECUTE FUNCTION trg_affectation();

-- Projet : créé par un compte de groupe PM, qui en devient automatiquement le PM
-- v1.5 · Statuts : EN_COURS → CLOTURE (PM, date d'installation connue) ; CLOTURE → EN_COURS
-- (PM, réouverture) ; CLOTURE → ARCHIVE (Phoenix uniquement, archiver_projets) ;
-- ARCHIVE → CLOTURE (PM, reprise pour le SAV). Dates de clôture et d'archivage posées par la base.
CREATE FUNCTION trg_projet() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF role_defaut_de(utilisateur_courant()) <> 'PM' THEN PERFORM refuser('projet : créé par un PM'); END IF;
    NEW.statut := 'EN_COURS'; NEW.date_cloture := NULL; NEW.archive_le := NULL;
    RETURN NEW;
  END IF;
  IF est_auto() THEN RETURN NEW; END IF;
  IF NOT COALESCE(role_sur_projet(utilisateur_courant(), NEW.projet_id) = 'PM', false) THEN
    PERFORM refuser('projet : réservé au PM affecté au projet');
  END IF;
  -- v1.8 · E-110 : nom modifiable avec un motif, gardé au journal avec l'ancien et le nouveau nom
  IF NEW.nom IS DISTINCT FROM OLD.nom THEN
    IF OLD.statut = 'ARCHIVE' THEN PERFORM refuser('projet archivé : lecture seule (le reprendre d''abord)'); END IF;
    INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
    VALUES (utilisateur_courant(), NEW.projet_id, 'RENOMMAGE', 'projet', NEW.projet_id::text,
            jsonb_build_object('ancien', OLD.nom, 'nouveau', NEW.nom, 'motif', exiger_motif('nom du projet')));
  END IF;
  IF NEW.statut = OLD.statut THEN
    IF OLD.statut = 'ARCHIVE' THEN PERFORM refuser('projet archivé : lecture seule (le reprendre d''abord)'); END IF;
    NEW.date_cloture := OLD.date_cloture; NEW.archive_le := OLD.archive_le;
  ELSIF OLD.statut = 'EN_COURS' AND NEW.statut = 'CLOTURE' THEN
    IF NEW.date_installation IS NULL THEN PERFORM refuser('clôture : date d''installation obligatoire'); END IF;
    NEW.date_cloture := current_date;
  ELSIF OLD.statut = 'CLOTURE' AND NEW.statut = 'EN_COURS' THEN
    NEW.date_cloture := NULL;
  ELSIF OLD.statut = 'ARCHIVE' AND NEW.statut = 'CLOTURE' THEN
    NEW.archive_le := NULL; NEW.date_cloture := OLD.date_cloture;
    NEW.date_installation := OLD.date_installation;
  ELSE
    PERFORM refuser('projet : transition ' || OLD.statut || ' → ' || NEW.statut
                    || ' interdite (l''archivage est posé par Phoenix)');
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION trg_projet_apres() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM auto(true);
  INSERT INTO affectation (projet_id, utilisateur_id, role_code) VALUES (NEW.projet_id, NEW.cree_par, 'PM');
  PERFORM auto(false);
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON projet FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON projet FOR EACH ROW EXECUTE FUNCTION trg_projet();
CREATE TRIGGER c_apres  AFTER INSERT ON projet FOR EACH ROW EXECUTE FUNCTION trg_projet_apres();

-- =============================================================================
-- 2. STRUCTURE · Projet → Package → Composant · D-16 à D-20, C-01, C-02
-- =============================================================================

CREATE TABLE package (
  package_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  projet_id      bigint NOT NULL REFERENCES projet,
  code_package   text NOT NULL,                     -- ex. MOT-01
  type_package   text REFERENCES type_package,       -- ex. MOT
  nom            text NOT NULL,
  budget_min_eur numeric(14,2) CHECK (budget_min_eur >= 0),
  budget_max_eur numeric(14,2) CHECK (budget_max_eur >= 0),
  statut         text NOT NULL DEFAULT 'EN_PREPARATION'
                 CHECK (statut IN ('EN_PREPARATION','EN_CONSULTATION','ATTRIBUE','COMMANDE','CLOTURE')),
  cree_par       bigint NOT NULL REFERENCES utilisateur,
  cree_le        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (projet_id, code_package),
  UNIQUE (package_id, projet_id),
  CHECK (budget_min_eur IS NULL OR budget_max_eur IS NULL OR budget_min_eur <= budget_max_eur)
);
CREATE FUNCTION trg_package() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT est_auto() THEN PERFORM exiger_role(NEW.projet_id, ARRAY['PM'], 'package'); END IF;
  IF TG_OP = 'UPDATE' AND NEW.statut <> OLD.statut AND NOT est_auto() THEN
    PERFORM refuser('statut du package : mis à jour par Phoenix uniquement');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON package FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON package FOR EACH ROW EXECUTE FUNCTION trg_package();

-- Composant : une ligne par tag physique (C-02) ; tag client unique dans le projet
CREATE TABLE composant (
  composant_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  package_id   bigint NOT NULL,
  projet_id    bigint NOT NULL,
  nature       text NOT NULL DEFAULT 'EQUIPEMENT' CHECK (nature IN ('EQUIPEMENT','COMPOSANT','INSTRUMENT')),
  tag          text,                                                     -- facultatif à la création (E-98)
  designation  text NOT NULL,
  tag_norm     text GENERATED ALWAYS AS (phoenix.normaliser_code(tag)) STORED,          -- v1.6 · recherche
  designation_norm text GENERATED ALWAYS AS (phoenix.normaliser_code(designation)) STORED,
  type_composant text REFERENCES type_composant,
  cree_par     bigint NOT NULL REFERENCES utilisateur,
  cree_le      timestamptz NOT NULL DEFAULT now(),
  reference    text NOT NULL,                                            -- générée par Phoenix (E-97)
  reference_norm text GENERATED ALWAYS AS (phoenix.normaliser_code(reference)) STORED,
  FOREIGN KEY (package_id, projet_id) REFERENCES package (package_id, projet_id),
  UNIQUE (projet_id, tag),
  UNIQUE (composant_id, projet_id),
  CONSTRAINT composant_reference_unique UNIQUE (reference)
);
-- v1.6 · « M-201A » et « M201A » sont le même tag : unicité sur la forme normalisée
CREATE UNIQUE INDEX composant_tag_normalise ON composant (projet_id, tag_norm) WHERE tag IS NOT NULL;
CREATE INDEX composant_reference_norm ON composant (reference_norm);
CREATE FUNCTION trg_composant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'composant');
  IF NEW.tag IS NOT NULL THEN
    IF normaliser_code(NEW.tag) = '' THEN
      PERFORM refuser('tag vide : il doit contenir au moins une lettre ou un chiffre');
    END IF;
    IF EXISTS (SELECT 1 FROM alias_composant a WHERE a.projet_id = NEW.projet_id AND a.actif
                 AND a.valeur_norm = normaliser_code(NEW.tag)
                 AND a.composant_id IS DISTINCT FROM NEW.composant_id) THEN
      PERFORM refuser('tag ambigu : « ' || NEW.tag || ' » est déjà l''alias d''un autre composant du projet');
    END IF;
  END IF;
  -- v1.8 · E-111 : le type du composant doit faire partie de ceux admis par le type du package
  IF NEW.type_composant IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.type_composant IS DISTINCT FROM OLD.type_composant) THEN
    DECLARE tp text := (SELECT type_package FROM package WHERE package_id = NEW.package_id);
    BEGIN
      IF tp IS NOT NULL AND NOT EXISTS (SELECT 1 FROM type_package_composant x
                                         WHERE x.type_package = tp AND x.type_composant = NEW.type_composant) THEN
        PERFORM refuser('type de composant ' || NEW.type_composant || ' hors du package ' || tp || ' (admis : '
          || COALESCE((SELECT string_agg(type_composant, ', ' ORDER BY type_composant)
                         FROM type_package_composant WHERE type_package = tp), 'aucun') || ')');
      END IF;
    END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON composant FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON composant FOR EACH ROW EXECUTE FUNCTION trg_composant();

CREATE TABLE panel (
  package_id     bigint NOT NULL REFERENCES package,
  fournisseur_id bigint NOT NULL REFERENCES organisation,
  ajoute_par     bigint NOT NULL REFERENCES utilisateur,
  ajoute_le      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (package_id, fournisseur_id)
);
CREATE FUNCTION trg_panel() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r panel%ROWTYPE := COALESCE(NEW, OLD); p bigint; st text;
BEGIN
  SELECT projet_id INTO p FROM package WHERE package_id = r.package_id;
  PERFORM exiger_role(p, ARRAY['PM'], 'panel');
  IF TG_OP <> 'DELETE' AND (SELECT type_organisation FROM organisation WHERE organisation_id = r.fournisseur_id) <> 'FOURNISSEUR' THEN
    PERFORM refuser('le panel ne contient que des fournisseurs');
  END IF;
  SELECT statut INTO st FROM rfq WHERE package_id = r.package_id;
  IF TG_OP = 'DELETE' AND st IS NOT NULL AND st <> 'BROUILLON' THEN
    PERFORM refuser('panel : retrait impossible après la publication de la RFQ');
  END IF;
  IF st IN ('ATTRIBUEE','ANNULEE') THEN PERFORM refuser('dossier figé'); END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

-- =============================================================================
-- 3. DOCUMENTS ET FICHIERS · D-18, D-22, D-25, P-05 · US-03, US-22, US-23
-- =============================================================================

-- v1.4 : le chemin suit la convention (partie 8 bis) ; le nom physique est l'empreinte.
CREATE TABLE fichier (
  fichier_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nom_origine      text NOT NULL,
  type_mime        text NOT NULL,
  taille_octets    bigint NOT NULL CHECK (taille_octets > 0),
  empreinte_sha256 char(64) NOT NULL,
  chemin_stockage  text NOT NULL UNIQUE,
  statut_antivirus text NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut_antivirus IN ('EN_ATTENTE','SAIN','REJETE')),
  moteur_antivirus text,                      -- v1.5 : ClamAV ou Defender for Storage (arbitrage Cyber)
  analyse_le       timestamptz,
  motif_rejet      text,                      -- v1.5 : virus, type réel interdit, macro, fichier chiffré, taille
  depose_par       bigint NOT NULL REFERENCES utilisateur,
  depose_le        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quarantaine_coherente CHECK (
       (statut_antivirus = 'EN_ATTENTE' AND analyse_le IS NULL AND motif_rejet IS NULL)
    OR (statut_antivirus = 'SAIN'   AND analyse_le IS NOT NULL AND moteur_antivirus IS NOT NULL AND motif_rejet IS NULL)
    OR (statut_antivirus = 'REJETE' AND analyse_le IS NOT NULL AND moteur_antivirus IS NOT NULL AND motif_rejet IS NOT NULL)),
  CONSTRAINT empreinte_hexadecimale CHECK (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT chemin_format CHECK (length(chemin_stockage) <= 1024
    AND chemin_stockage ~ '^[a-z0-9]([a-z0-9._-]*[a-z0-9])?(/[a-z0-9]([a-z0-9._-]*[a-z0-9])?){4,}$'),
  CONSTRAINT chemin_nom_empreinte CHECK (chemin_stockage ~ ('/' || empreinte_sha256 || '(\.[a-z0-9]{1,10})?$'))
);
CREATE TRIGGER a_auteur BEFORE INSERT ON fichier FOR EACH ROW EXECUTE FUNCTION trg_auteur('depose_par');

CREATE TABLE document (
  document_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  projet_id         bigint NOT NULL REFERENCES projet,
  package_id        bigint,
  reference         text NOT NULL,
  reference_norm    text GENERATED ALWAYS AS (phoenix.normaliser_code(reference)) STORED,  -- v1.6 · recherche
  titre             text NOT NULL,
  famille           text NOT NULL REFERENCES famille_document,
  classification    text NOT NULL DEFAULT 'CONFIDENTIAL' REFERENCES niveau_classification,
  origine           text NOT NULL DEFAULT 'INTERNE' CHECK (origine IN ('INTERNE','CLIENT','EPC','FOURNISSEUR')),
  commande_id       bigint,
  statut_validation text NOT NULL DEFAULT 'VALIDE' CHECK (statut_validation IN ('A_VERIFIER','VALIDE','REFUSE')),
  valide_par        bigint REFERENCES utilisateur,
  valide_le         timestamptz,
  motif_refus       text,
  cree_par          bigint NOT NULL REFERENCES utilisateur,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (package_id, projet_id) REFERENCES package (package_id, projet_id),
  UNIQUE (projet_id, reference),
  UNIQUE (document_id, projet_id),
  CHECK (origine <> 'FOURNISSEUR' OR commande_id IS NOT NULL),
  CHECK (statut_validation <> 'REFUSE' OR motif_refus IS NOT NULL)
);

CREATE TABLE revision_document (
  revision_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id     bigint NOT NULL REFERENCES document,
  indice_revision text NOT NULL,
  statut_doc      text NOT NULL DEFAULT 'IFE' REFERENCES statut_documentaire,
  fichier_id      bigint NOT NULL UNIQUE REFERENCES fichier,
  en_vigueur      boolean NOT NULL DEFAULT true,
  commentaire     text,
  deposee_par     bigint NOT NULL REFERENCES utilisateur,
  deposee_le      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, indice_revision)
);
CREATE UNIQUE INDEX revision_une_seule_en_vigueur ON revision_document (document_id) WHERE en_vigueur;

CREATE TABLE document_composant (
  document_id  bigint NOT NULL,
  composant_id bigint NOT NULL,
  projet_id    bigint NOT NULL,
  lie_par      bigint NOT NULL REFERENCES utilisateur,
  lie_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, composant_id),
  FOREIGN KEY (document_id, projet_id)  REFERENCES document (document_id, projet_id),
  FOREIGN KEY (composant_id, projet_id) REFERENCES composant (composant_id, projet_id)
);
CREATE FUNCTION trg_document_composant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'lien document-composant');
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON document_composant FOR EACH ROW EXECUTE FUNCTION trg_auteur('lie_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON document_composant FOR EACH ROW EXECUTE FUNCTION trg_document_composant();

-- -----------------------------------------------------------------------------
-- ALIAS, RÉFÉRENCES EXTERNES, VALIDATION · D-19, D-25, P-03, DV-05, C-04, C-09
-- -----------------------------------------------------------------------------

-- Alias d'un composant : les autres écritures de son tag (client, EPC, fournisseur,
-- historiques). Une écriture désigne un seul composant dans le projet.
CREATE TABLE alias_composant (
  alias_id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  composant_id       bigint NOT NULL,
  projet_id          bigint NOT NULL,
  valeur             text NOT NULL CHECK (length(trim(valeur)) > 0),
  valeur_norm        text GENERATED ALWAYS AS (phoenix.normaliser_code(valeur)) STORED,  -- v1.6 · recherche
  type_alias         text NOT NULL CHECK (type_alias IN ('CLIENT','EPC','ORVAINE','FOURNISSEUR','HISTORIQUE','SERIE')),
  statut             text NOT NULL DEFAULT 'A_CONTROLER' CHECK (statut IN ('A_CONTROLER','VALIDE')),
  actif              boolean NOT NULL DEFAULT true,
  source_document_id bigint,
  cree_par           bigint NOT NULL REFERENCES utilisateur,
  cree_le            timestamptz NOT NULL DEFAULT now(),
  valide_par         bigint REFERENCES utilisateur,
  valide_le          timestamptz,
  FOREIGN KEY (composant_id, projet_id)       REFERENCES composant (composant_id, projet_id),
  FOREIGN KEY (source_document_id, projet_id) REFERENCES document (document_id, projet_id),
  CHECK (statut = 'A_CONTROLER' OR valide_par IS NOT NULL)
);
CREATE UNIQUE INDEX alias_unique_actif ON alias_composant (projet_id, type_alias, valeur_norm) WHERE actif;
CREATE INDEX alias_norm ON alias_composant (valeur_norm) WHERE actif;
CREATE FUNCTION trg_alias_composant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'alias de composant');
    IF normaliser_code(NEW.valeur) = '' THEN
      PERFORM refuser('alias vide : il doit contenir au moins une lettre ou un chiffre');
    END IF;
    IF EXISTS (SELECT 1 FROM composant c WHERE c.projet_id = NEW.projet_id
                 AND c.tag_norm = normaliser_code(NEW.valeur) AND c.composant_id <> NEW.composant_id)
       OR EXISTS (SELECT 1 FROM alias_composant a WHERE a.projet_id = NEW.projet_id AND a.actif
                    AND a.valeur_norm = normaliser_code(NEW.valeur) AND a.composant_id <> NEW.composant_id) THEN
      PERFORM refuser('alias ambigu : « ' || NEW.valeur || ' » désigne déjà un autre composant du projet');
    END IF;
    NEW.statut := 'A_CONTROLER'; NEW.valide_par := NULL; NEW.valide_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','actif','valide_par','valide_le','valeur_norm'])
     <> (to_jsonb(OLD) - ARRAY['statut','actif','valide_par','valide_le','valeur_norm']) THEN
    PERFORM refuser('alias : seuls le statut et l''activité évoluent (créer un nouvel alias)');
  END IF;
  IF NEW.statut <> OLD.statut THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING'], 'validation d''un alias');
    NEW.valide_par := utilisateur_courant(); NEW.valide_le := now();
  ELSE
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'alias de composant');
    NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON alias_composant FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON alias_composant FOR EACH ROW EXECUTE FUNCTION trg_alias_composant();

-- Correspondance exacte tag ou alias → composant, tous projets (P-03). v1.6 : comparaison
-- sur la forme normalisée, une ligne par composant. Réservée au diagnostic (compte de
-- lecture) ; l'application utilise rechercher_composant() (partie 10 bis), qui applique
-- les droits du compte connecté et journalise la recherche.
CREATE FUNCTION trouver_composant(p_texte text)
RETURNS TABLE (composant_id bigint, projet_id bigint, tag text, trouve_par text, statut_alias text)
LANGUAGE sql STABLE AS $$
  SELECT DISTINCT ON (x.composant_id) x.composant_id, x.projet_id, x.tag, x.trouve_par, x.statut_alias
    FROM (SELECT c.composant_id, c.projet_id, c.tag, 'REFERENCE PHOENIX' AS trouve_par, 'VALIDE' AS statut_alias, 0 AS prio
            FROM phoenix.composant c WHERE c.reference_norm = phoenix.normaliser_code(p_texte)
          UNION ALL
          SELECT c.composant_id, c.projet_id, c.tag, 'TAG', 'VALIDE', 1
            FROM phoenix.composant c WHERE c.tag IS NOT NULL AND c.tag_norm = phoenix.normaliser_code(p_texte)
          UNION ALL
          SELECT c.composant_id, c.projet_id, c.tag, 'ALIAS ' || a.type_alias, a.statut, 2
            FROM phoenix.alias_composant a JOIN phoenix.composant c USING (composant_id)
           WHERE a.actif AND a.valeur_norm = phoenix.normaliser_code(p_texte)) x
   WHERE phoenix.normaliser_code(p_texte) <> ''
   ORDER BY x.composant_id, x.prio
$$;

-- Références externes d'un document (client, EPC, fournisseur, historique) : une
-- référence désigne un seul document dans le projet (D-25 ; cas TECH-SPEC-A3).
CREATE TABLE reference_externe (
  ref_id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id     bigint NOT NULL,
  projet_id       bigint NOT NULL,
  valeur          text NOT NULL CHECK (length(trim(valeur)) > 0),
  valeur_norm     text GENERATED ALWAYS AS (phoenix.normaliser_code(valeur)) STORED,  -- v1.6 · recherche
  type_reference  text NOT NULL CHECK (type_reference IN ('CLIENT','EPC','FOURNISSEUR','HISTORIQUE')),
  organisation_id bigint REFERENCES organisation,
  cree_par        bigint NOT NULL REFERENCES utilisateur,
  cree_le         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (document_id, projet_id) REFERENCES document (document_id, projet_id)
);
CREATE UNIQUE INDEX reference_externe_unique ON reference_externe (projet_id, type_reference, upper(valeur));
CREATE FUNCTION trg_reference_externe() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'référence externe');
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON reference_externe FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON reference_externe FOR EACH ROW EXECUTE FUNCTION trg_reference_externe();

-- Validation d'une révision en 3 étapes, comme le cartouche Orvaine : auteur, vérification,
-- approbation (DV-05). Trois personnes distinctes ; un refus arrête la révision.
CREATE TABLE validation (
  validation_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  revision_id    bigint NOT NULL REFERENCES revision_document,
  etape          text NOT NULL CHECK (etape IN ('AUTEUR','VERIFICATION','APPROBATION')),
  decision       text NOT NULL DEFAULT 'APPROUVE' CHECK (decision IN ('APPROUVE','REFUSE')),
  commentaire    text,
  utilisateur_id bigint NOT NULL REFERENCES utilisateur,
  le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (revision_id, etape),
  CHECK (decision = 'APPROUVE' OR commentaire IS NOT NULL)
);
CREATE FUNCTION trg_validation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint; vig boolean; st text; prec text;
BEGIN
  SELECT d.projet_id, rv.en_vigueur, rv.statut_doc INTO p, vig, st
    FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = NEW.revision_id;
  PERFORM exiger_role(p, CASE NEW.etape WHEN 'VERIFICATION' THEN ARRAY['ING'] ELSE ARRAY['ING','PM'] END,
                      'validation (' || lower(NEW.etape) || ')');
  IF NOT vig OR st = 'SUP' THEN PERFORM refuser('validation : seule la révision en vigueur se valide'); END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND decision = 'REFUSE') THEN
    PERFORM refuser('révision refusée : déposer une nouvelle révision');
  END IF;
  prec := CASE NEW.etape WHEN 'VERIFICATION' THEN 'AUTEUR' WHEN 'APPROBATION' THEN 'VERIFICATION' END;
  IF prec IS NOT NULL AND NOT EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id
                                         AND etape = prec AND decision = 'APPROUVE') THEN
    PERFORM refuser('validation : l''étape ' || prec || ' doit précéder l''étape ' || NEW.etape);
  END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND utilisateur_id = utilisateur_courant()) THEN
    PERFORM refuser('validation : trois personnes distinctes (auteur, vérificateur, approbateur)');
  END IF;
  NEW.le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON validation FOR EACH ROW EXECUTE FUNCTION trg_auteur('utilisateur_id');
CREATE TRIGGER b_regle  BEFORE INSERT ON validation FOR EACH ROW EXECUTE FUNCTION trg_validation();
CREATE FUNCTION revision_validee(rev bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM phoenix.validation WHERE revision_id = rev AND etape = 'APPROBATION' AND decision = 'APPROUVE')
$$;

-- Exigence : valeur exigée par caractéristique et par composant, lue dans la datasheet
-- (import Python) ou saisie par l'ING / le PM. Figée dès la publication de la RFQ.
CREATE TABLE exigence (
  exigence_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  composant_id       bigint NOT NULL,
  projet_id          bigint NOT NULL,
  caracteristique    text NOT NULL REFERENCES caracteristique,
  operateur          text NOT NULL CHECK (operateur IN ('EGAL','MIN','MAX','PLAGE')),
  valeur_texte       text,
  valeur_min         numeric,
  valeur_max         numeric,
  unite              text REFERENCES unite,
  critique           boolean NOT NULL DEFAULT false,   -- non négociable : un écart non levé rend l'offre incomplète
  source_revision_id bigint REFERENCES revision_document,
  methode            text NOT NULL DEFAULT 'SAISIE' CHECK (methode IN ('SAISIE','IMPORT_EXCEL')),
  actif              boolean NOT NULL DEFAULT true,
  cree_par           bigint REFERENCES utilisateur,
  cree_le            timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (composant_id, projet_id) REFERENCES composant (composant_id, projet_id),
  CHECK ((operateur = 'EGAL'  AND (valeur_texte IS NOT NULL OR valeur_min IS NOT NULL))
      OR (operateur = 'MIN'   AND valeur_min IS NOT NULL)
      OR (operateur = 'MAX'   AND valeur_max IS NOT NULL)
      OR (operateur = 'PLAGE' AND valeur_min IS NOT NULL AND valeur_max IS NOT NULL AND valeur_min <= valeur_max))
);
CREATE UNIQUE INDEX exigence_unique_active ON exigence (composant_id, caracteristique) WHERE actif;
CREATE FUNCTION trg_exigence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c caracteristique%ROWTYPE; st text;
BEGIN
  -- v1.8 · E-106 (A6) : suppression tant que la RFQ n'est pas publiée, motif gardé au journal ;
  -- après la publication, l'exigence fait partie du dossier envoyé : on la désactive seulement.
  IF TG_OP = 'DELETE' THEN
    PERFORM exiger_role(OLD.projet_id, ARRAY['ING','PM'], 'exigence');
    SELECT r.statut INTO st FROM rfq r JOIN composant k ON k.package_id = r.package_id
     WHERE k.composant_id = OLD.composant_id;
    IF st IS NOT NULL AND st <> 'BROUILLON' THEN
      PERFORM refuser('exigence : suppression impossible après la publication de la RFQ (la désactiver)');
    END IF;
    INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
    VALUES (utilisateur_courant(), OLD.projet_id, 'SUPPRESSION', 'exigence', OLD.exigence_id::text,
            jsonb_build_object('caracteristique', OLD.caracteristique, 'composant_id', OLD.composant_id,
                               'motif', exiger_motif('suppression d''une exigence')));
    RETURN OLD;
  END IF;
  IF utilisateur_courant() IS NULL THEN
    IF TG_OP <> 'INSERT' OR NEW.methode <> 'IMPORT_EXCEL' THEN
      PERFORM refuser('exigence : seul l''import automatique de la datasheet écrit sans utilisateur');
    END IF;
  ELSE
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'exigence');
    IF TG_OP = 'INSERT' THEN NEW.cree_par := utilisateur_courant(); END IF;
  END IF;
  SELECT r.statut INTO st FROM rfq r JOIN composant k ON k.package_id = r.package_id
   WHERE k.composant_id = NEW.composant_id;
  IF st IS NOT NULL AND st <> 'BROUILLON' THEN
    PERFORM refuser('exigences figées depuis la publication de la RFQ : publier une révision');
  END IF;
  SELECT * INTO c FROM caracteristique WHERE code = NEW.caracteristique;
  IF c.type_valeur = 'TEXTE' AND (NEW.operateur <> 'EGAL' OR NEW.valeur_texte IS NULL) THEN
    PERFORM refuser('caractéristique texte : opérateur EGAL et valeur texte');
  END IF;
  IF c.type_valeur = 'NUMERIQUE' AND NEW.valeur_texte IS NOT NULL THEN
    PERFORM refuser('caractéristique numérique : valeur chiffrée attendue');
  END IF;
  NEW.unite := COALESCE(NEW.unite, c.unite);
  IF TG_OP = 'UPDATE' AND (NEW.composant_id <> OLD.composant_id OR NEW.caracteristique <> OLD.caracteristique) THEN
    PERFORM refuser('exigence : composant et caractéristique non modifiables');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON exigence FOR EACH ROW EXECUTE FUNCTION trg_exigence();

-- =============================================================================
-- 4. CONSULTATION · RFQ, dossier, grille, invitations · P-02 · US-05 à US-08
-- =============================================================================

CREATE TABLE rfq (
  rfq_id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  package_id           bigint NOT NULL UNIQUE REFERENCES package,
  numero_rfq           text NOT NULL UNIQUE,
  indice_revision      integer NOT NULL DEFAULT 0 CHECK (indice_revision >= 0),
  statut               text NOT NULL DEFAULT 'BROUILLON'
                       CHECK (statut IN ('BROUILLON','PUBLIEE','CLOTUREE','ATTRIBUEE','ANNULEE')),
  date_limite          timestamptz,
  publiee_par          bigint REFERENCES utilisateur,
  publiee_le           timestamptz,
  poids_verrouilles_le timestamptz,
  cree_par             bigint NOT NULL REFERENCES utilisateur,
  cree_le              timestamptz NOT NULL DEFAULT now(),
  revision_en_cours    boolean NOT NULL DEFAULT false,   -- v1.9 · E-104 : indice suivant en préparation
  CHECK (statut = 'BROUILLON' OR (date_limite IS NOT NULL AND publiee_le IS NOT NULL)),
  CONSTRAINT rfq_revision_avant_attribution CHECK (NOT revision_en_cours OR statut IN ('PUBLIEE','CLOTUREE'))
);
CREATE FUNCTION projet_de_rfq(r bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT pk.projet_id FROM phoenix.rfq JOIN phoenix.package pk USING (package_id) WHERE rfq.rfq_id = r
$$;
CREATE FUNCTION exiger_rfq_ouverte(r bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT statut FROM rfq WHERE rfq_id = r) IN ('ATTRIBUEE','ANNULEE') THEN
    PERFORM refuser('dossier figé après l''attribution : modification impossible');
  END IF;
END $$;

-- Dossier RFQ complet et au bon format, sinon publication refusée (liste des manques)
CREATE FUNCTION verifier_dossier_rfq(r bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE manque text;
BEGIN
  SELECT string_agg(pe.type_piece, ', ' ORDER BY pe.type_piece) INTO manque
    FROM piece_exigee pe JOIN type_piece tp USING (type_piece)
   WHERE pe.rfq_id = r AND pe.obligatoire AND tp.sens = 'ENVOYEE'
     AND NOT EXISTS (SELECT 1 FROM rfq_document rd
                       JOIN revision_document rv USING (revision_id)
                       JOIN fichier f ON f.fichier_id = rv.fichier_id
                      WHERE rd.rfq_id = r AND rd.type_piece = pe.type_piece
                        AND rd.remplacee_a_indice IS NULL               -- v1.9 · état à publier
                        AND (pe.formats_admis IS NULL OR f.type_mime = ANY (pe.formats_admis)));
  IF manque IS NOT NULL THEN
    PERFORM refuser('dossier RFQ incomplet ou au mauvais format, publication impossible : ' || manque);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM piece_exigee pe JOIN type_piece tp USING (type_piece)
                  WHERE pe.rfq_id = r AND tp.sens = 'DEMANDEE') THEN
    PERFORM refuser('aucune pièce demandée au fournisseur : compléter la liste des pièces');
  END IF;
  -- D-18, P-02, C-09 : chaque composant du package a sa datasheet validée
  IF NOT EXISTS (SELECT 1 FROM composant k JOIN rfq ON rfq.package_id = k.package_id WHERE rfq.rfq_id = r) THEN
    PERFORM refuser('package sans composant : publication impossible');
  END IF;
  SELECT string_agg(COALESCE(k.tag, k.reference), ', ' ORDER BY COALESCE(k.tag, k.reference)) INTO manque
    FROM composant k JOIN rfq ON rfq.package_id = k.package_id
   WHERE rfq.rfq_id = r
     AND NOT EXISTS (SELECT 1 FROM document_composant dc
                       JOIN document d ON d.document_id = dc.document_id AND d.famille = 'DS'
                       JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
                      WHERE dc.composant_id = k.composant_id AND revision_validee(rv.revision_id));
  IF manque IS NOT NULL THEN
    PERFORM refuser('datasheet non validée (auteur, vérification, approbation) pour : ' || manque);
  END IF;
  -- v1.5 · R-DEV-10 : les fournisseurs ne reçoivent que des fichiers déclarés sains
  SELECT string_agg(rd.type_piece || ' (' || f.statut_antivirus || ')', ', ' ORDER BY rd.type_piece) INTO manque
    FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
   WHERE rd.rfq_id = r AND rd.remplacee_a_indice IS NULL AND f.statut_antivirus <> 'SAIN';
  IF manque IS NOT NULL THEN
    PERFORM refuser('pièce du dossier RFQ non déclarée saine par l''antivirus : ' || manque);
  END IF;
END $$;

-- RFQ : ING ou PM ; publication tracée ; figée après l'attribution
CREATE FUNCTION trg_rfq() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint;
BEGIN
  SELECT projet_id INTO p FROM package WHERE package_id = NEW.package_id;
  IF est_auto() THEN RETURN NEW; END IF;
  PERFORM exiger_role(p, ARRAY['ING','PM'], 'RFQ');
  IF TG_OP = 'UPDATE' THEN
    IF OLD.statut IN ('ATTRIBUEE','ANNULEE') THEN PERFORM refuser('dossier figé après l''attribution'); END IF;
    IF NEW.statut IN ('ATTRIBUEE') OR NEW.poids_verrouilles_le IS DISTINCT FROM OLD.poids_verrouilles_le THEN
      PERFORM refuser('attribution et verrou des poids : posés par Phoenix uniquement');
    END IF;
    -- v1.9 · E-104 : l'indice ne change que par publier_revision_rfq() ; une révision s'ouvre
    -- sur une RFQ publiée et se referme seulement en la publiant ou en l'abandonnant.
    IF NEW.indice_revision IS DISTINCT FROM OLD.indice_revision THEN
      PERFORM refuser('indice de révision : posé par Phoenix à la publication d''une révision');
    END IF;
    IF NEW.revision_en_cours AND NOT OLD.revision_en_cours AND OLD.statut NOT IN ('PUBLIEE','CLOTUREE') THEN
      PERFORM refuser('révision : seulement sur une RFQ publiée, avant l''attribution');
    END IF;
    IF OLD.revision_en_cours AND NOT NEW.revision_en_cours THEN
      PERFORM refuser('révision en cours : la publier (publier_revision_rfq) ou l''abandonner (abandonner_revision_rfq)');
    END IF;
    IF OLD.statut = 'BROUILLON' AND NEW.statut = 'PUBLIEE' THEN
      PERFORM verifier_dossier_rfq(NEW.rfq_id);
      NEW.publiee_par := utilisateur_courant(); NEW.publiee_le := now();
      PERFORM auto(true);
      UPDATE package SET statut = 'EN_CONSULTATION' WHERE package_id = NEW.package_id;
      PERFORM auto(false);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON rfq FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON rfq FOR EACH ROW EXECUTE FUNCTION trg_rfq();

-- Types de pièces d'un dossier RFQ (envoyées par Orvaine) et d'un dossier d'offre (demandées)
CREATE TABLE type_piece (
  type_piece text PRIMARY KEY,
  libelle    text NOT NULL,
  sens       text NOT NULL CHECK (sens IN ('ENVOYEE','DEMANDEE'))
);
INSERT INTO type_piece VALUES
  ('LETTRE_RFQ','Lettre RFQ (10 sections)','ENVOYEE'),
  ('DATASHEET','Datasheet à remplir (annexe A)','ENVOYEE'),
  ('SPECIFICATION','Spécification technique (annexe B)','ENVOYEE'),
  ('GA','Plan d''ensemble GA (annexe C)','ENVOYEE'),
  ('PID_TAGS','P&ID et liste des tags (annexe D)','ENVOYEE'),
  ('ITP','Plan d''inspection et d''essais (annexe E)','ENVOYEE'),
  ('AUTRE_ENVOYEE','Autre pièce envoyée','ENVOYEE'),
  ('OFFRE','Offre technique et commerciale','DEMANDEE'),
  ('DATASHEET_REMPLIE','Datasheet remplie par le fournisseur','DEMANDEE'),
  ('GA_FOURNISSEUR','Plan GA du fournisseur (PDF / DWG)','DEMANDEE'),
  ('ITP_ANNOTE','ITP annoté (accord du fournisseur)','DEMANDEE'),
  ('MATRICE_CONFORMITE','Matrice de conformité','DEMANDEE'),
  ('DECLARATION_CE','Déclaration CE','DEMANDEE'),
  ('GARANTIE','Conditions de garantie','DEMANDEE'),
  ('AUTRE_DEMANDEE','Autre pièce du fournisseur','DEMANDEE');

-- Liste des pièces d'une RFQ, dans les deux sens. ENVOYEE obligatoire : la RFQ ne part
-- pas sans elle. DEMANDEE obligatoire : son absence rend l'offre « incomplète » (signalée,
-- jamais bloquée : le format de l'offre reste libre, D-24).
CREATE TABLE piece_exigee (
  rfq_id         bigint NOT NULL REFERENCES rfq,
  type_piece     text NOT NULL REFERENCES type_piece,
  obligatoire    boolean NOT NULL DEFAULT true,
  formats_admis  text[],                      -- types MIME admis ; NULL = format libre
  fixe_par       bigint NOT NULL REFERENCES utilisateur,
  fixe_le        timestamptz NOT NULL DEFAULT now(),
  phase          text NOT NULL DEFAULT 'OFFRE' CHECK (phase IN ('OFFRE','ATTRIBUTION','COMMANDE')),
  indice_rfq     integer NOT NULL DEFAULT 0 CHECK (indice_rfq >= 0),   -- v1.9 · indice où la pièce est demandée
  PRIMARY KEY (rfq_id, type_piece)
);

CREATE TABLE rfq_document (
  rfq_id      bigint NOT NULL REFERENCES rfq,
  revision_id bigint NOT NULL REFERENCES revision_document,
  type_piece  text NOT NULL DEFAULT 'AUTRE_ENVOYEE' REFERENCES type_piece,
  ajoute_par  bigint NOT NULL REFERENCES utilisateur,
  ajoute_le   timestamptz NOT NULL DEFAULT now(),
  indice_rfq  integer NOT NULL DEFAULT 0 CHECK (indice_rfq >= 0),      -- v1.9 · indice où la pièce entre
  remplacee_a_indice integer CHECK (remplacee_a_indice > indice_rfq),  -- v1.9 · indice où elle est remplacée
  PRIMARY KEY (rfq_id, revision_id)
);
CREATE FUNCTION trg_rfq_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rfq_document%ROWTYPE := COALESCE(NEW, OLD); vig boolean; p_doc bigint; st text; orig text; q rfq%ROWTYPE;
BEGIN
  PERFORM exiger_role(projet_de_rfq(r.rfq_id), ARRAY['ING','PM'], 'dossier RFQ');
  PERFORM exiger_rfq_ouverte(r.rfq_id);
  SELECT * INTO q FROM rfq WHERE rfq_id = r.rfq_id;
  -- v1.9 · E-104 : après publication, on ne touche au dossier que pendant une révision ouverte
  IF q.statut <> 'BROUILLON' AND NOT q.revision_en_cours THEN
    PERFORM refuser('dossier RFQ publié : ouvrir une révision de la RFQ pour le modifier');
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF q.statut <> 'BROUILLON' AND OLD.indice_rfq <> q.indice_revision + 1 THEN
      PERFORM refuser('dossier RFQ publié : une pièce envoyée aux fournisseurs ne se retire pas, la remplacer par sa révision');
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'remplacee_a_indice') <> (to_jsonb(OLD) - 'remplacee_a_indice')
       OR COALESCE(NEW.remplacee_a_indice, q.indice_revision + 1) <> q.indice_revision + 1
       OR COALESCE(OLD.remplacee_a_indice, q.indice_revision + 1) <> q.indice_revision + 1 THEN
      PERFORM refuser('dossier RFQ : seul le remplacement d''une pièce, dans la révision en cours, est permis');
    END IF;
    RETURN NEW;
  END IF;
  NEW.indice_rfq := CASE WHEN q.statut = 'BROUILLON' THEN 0 ELSE q.indice_revision + 1 END;
  NEW.remplacee_a_indice := NULL;
  SELECT rv.en_vigueur, d.projet_id, rv.statut_doc, d.origine INTO vig, p_doc, st, orig
    FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = r.revision_id;
  IF NOT vig OR st = 'SUP' THEN PERFORM refuser('révision périmée : seule la révision en vigueur entre dans la RFQ'); END IF;
  IF p_doc <> projet_de_rfq(r.rfq_id) THEN PERFORM refuser('document d''un autre projet'); END IF;
  IF orig = 'FOURNISSEUR' THEN PERFORM refuser('document fournisseur exclu du dossier RFQ'); END IF;
  IF (SELECT sens FROM type_piece WHERE type_piece = r.type_piece) <> 'ENVOYEE' THEN
    PERFORM refuser('le dossier RFQ ne contient que des pièces envoyées par Orvaine');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON rfq_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('ajoute_par');

CREATE FUNCTION trg_piece_exigee() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r piece_exigee%ROWTYPE := COALESCE(NEW, OLD); q rfq%ROWTYPE;
BEGIN
  PERFORM exiger_role(projet_de_rfq(r.rfq_id), ARRAY['ING','PM'], 'liste des pièces');
  SELECT * INTO q FROM rfq WHERE rfq_id = r.rfq_id;
  IF q.statut <> 'BROUILLON' THEN
    -- v1.9 · E-104 : pendant une révision, on ajoute une pièce ; on ne retire que ses propres ajouts
    PERFORM exiger_rfq_ouverte(r.rfq_id);
    IF NOT q.revision_en_cours OR TG_OP = 'UPDATE'
       OR (TG_OP = 'DELETE' AND OLD.indice_rfq <> q.indice_revision + 1) THEN
      PERFORM refuser('liste des pièces figée après la publication : publier une révision de la RFQ');
    END IF;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.indice_rfq := CASE WHEN q.statut = 'BROUILLON' THEN 0 ELSE q.indice_revision + 1 END;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.phase <> 'OFFRE'
     AND (SELECT sens FROM type_piece WHERE type_piece = NEW.type_piece) = 'ENVOYEE' THEN
    PERFORM refuser('pièce envoyée par Orvaine : elle fait partie du dossier RFQ (phase OFFRE)');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT OR UPDATE ON piece_exigee FOR EACH ROW EXECUTE FUNCTION trg_auteur('fixe_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE OR DELETE ON piece_exigee FOR EACH ROW EXECUTE FUNCTION trg_piece_exigee();
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE OR DELETE ON rfq_document FOR EACH ROW EXECUTE FUNCTION trg_rfq_document();

-- v1.9 · E-104 · Ce que les fournisseurs voient : l'état publié, jamais une révision en préparation
CREATE VIEW v_dossier_rfq_publie AS
SELECT rd.* FROM rfq_document rd JOIN rfq r USING (rfq_id)
 WHERE rd.indice_rfq <= r.indice_revision
   AND (rd.remplacee_a_indice IS NULL OR rd.remplacee_a_indice > r.indice_revision);
CREATE VIEW v_piece_exigee_publiee AS
SELECT pe.* FROM piece_exigee pe JOIN rfq r USING (rfq_id) WHERE pe.indice_rfq <= r.indice_revision;

-- Historique des indices publiés (l'indice 0 est la publication initiale : rfq.publiee_le)
CREATE TABLE rfq_revision (
  rfq_id      bigint NOT NULL REFERENCES rfq,
  indice      integer NOT NULL CHECK (indice >= 1),
  motif       text NOT NULL CHECK (length(trim(motif)) >= 10),
  date_limite timestamptz NOT NULL,
  publiee_par bigint NOT NULL REFERENCES utilisateur,
  publiee_le  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rfq_id, indice)
);
CREATE FUNCTION trg_rfq_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT est_auto() THEN PERFORM refuser('révision de RFQ : écrite par publier_revision_rfq() uniquement'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON rfq_revision FOR EACH ROW EXECUTE FUNCTION trg_auteur('publiee_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON rfq_revision FOR EACH ROW EXECUTE FUNCTION trg_rfq_revision();

-- Remplacer une pièce du dossier par la révision en vigueur du même document (révision ouverte)
CREATE FUNCTION remplacer_piece_rfq(p_rfq bigint, p_revision bigint) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE q rfq%ROWTYPE; ancienne rfq_document%ROWTYPE; nouvelle bigint;
BEGIN
  SELECT * INTO q FROM rfq WHERE rfq_id = p_rfq;
  SELECT * INTO ancienne FROM rfq_document WHERE rfq_id = p_rfq AND revision_id = p_revision;
  IF NOT FOUND THEN PERFORM refuser('remplacement : cette pièce n''est pas dans le dossier de la RFQ'); END IF;
  IF ancienne.remplacee_a_indice IS NOT NULL THEN PERFORM refuser('remplacement : pièce déjà remplacée'); END IF;
  SELECT rv2.revision_id INTO nouvelle
    FROM revision_document rv JOIN revision_document rv2 ON rv2.document_id = rv.document_id AND rv2.en_vigueur
   WHERE rv.revision_id = p_revision AND rv2.revision_id <> p_revision;
  IF nouvelle IS NULL THEN
    PERFORM refuser('remplacement : aucune révision plus récente en vigueur pour ce document (déposer d''abord la nouvelle révision)');
  END IF;
  UPDATE rfq_document SET remplacee_a_indice = q.indice_revision + 1 WHERE rfq_id = p_rfq AND revision_id = p_revision;
  INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par) VALUES (p_rfq, nouvelle, ancienne.type_piece, 0);
  RETURN nouvelle;
END $$;

-- Publier la révision ouverte : mêmes contrôles qu'une publication, motif, nouvelle date limite,
-- message à tous les fournisseurs dans le canal général. Renvoie le nouvel indice.
CREATE FUNCTION publier_revision_rfq(p_rfq bigint, p_motif text, p_date_limite timestamptz) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE q rfq%ROWTYPE; n integer; changes text; avant boolean := est_auto();
BEGIN
  SELECT * INTO q FROM rfq WHERE rfq_id = p_rfq FOR UPDATE;
  PERFORM exiger_role(projet_de_rfq(p_rfq), ARRAY['ING','PM'], 'révision de la RFQ');
  PERFORM exiger_rfq_ouverte(p_rfq);
  IF NOT q.revision_en_cours THEN PERFORM refuser('révision : aucune révision ouverte sur cette RFQ'); END IF;
  IF length(trim(COALESCE(p_motif, ''))) < 10 THEN
    PERFORM refuser('révision : motif obligatoire (10 caractères au moins), il est montré aux fournisseurs');
  END IF;
  IF p_date_limite IS NULL OR p_date_limite <= now() OR p_date_limite < q.date_limite THEN
    PERFORM refuser('révision : nouvelle date limite dans le futur et au moins égale à l''actuelle');
  END IF;
  n := q.indice_revision + 1;
  IF NOT EXISTS (SELECT 1 FROM rfq_document WHERE rfq_id = p_rfq AND (indice_rfq = n OR remplacee_a_indice = n))
     AND NOT EXISTS (SELECT 1 FROM piece_exigee WHERE rfq_id = p_rfq AND indice_rfq = n)
     AND p_date_limite = q.date_limite THEN
    PERFORM refuser('révision vide : aucune pièce changée et date limite inchangée');
  END IF;
  PERFORM verifier_dossier_rfq(p_rfq);
  SELECT string_agg(x, ' ; ' ORDER BY x) INTO changes FROM (
    SELECT 'pièce ajoutée : ' || d.reference || ' rév. ' || rv.indice_revision AS x
      FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN document d USING (document_id)
     WHERE rd.rfq_id = p_rfq AND rd.indice_rfq = n
    UNION ALL
    SELECT 'pièce remplacée : ' || d.reference || ' rév. ' || rv.indice_revision
      FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN document d USING (document_id)
     WHERE rd.rfq_id = p_rfq AND rd.remplacee_a_indice = n
    UNION ALL
    SELECT 'pièce demandée : ' || tp.libelle
      FROM piece_exigee pe JOIN type_piece tp USING (type_piece) WHERE pe.rfq_id = p_rfq AND pe.indice_rfq = n) c;
  PERFORM auto(true);
  INSERT INTO rfq_revision (rfq_id, indice, motif, date_limite, publiee_par)
    VALUES (p_rfq, n, trim(p_motif), p_date_limite, 0);
  UPDATE rfq SET indice_revision = n, revision_en_cours = false, date_limite = p_date_limite,
         statut = CASE WHEN statut = 'CLOTUREE' THEN 'PUBLIEE' ELSE statut END
   WHERE rfq_id = p_rfq;
  PERFORM auto(avant);
  INSERT INTO message (rfq_id, canal, auteur_id, contenu)
  VALUES (p_rfq, 'GENERAL', 0, 'RFQ révisée, indice ' || n || ' : ' || trim(p_motif)
          || '. ' || COALESCE(changes || '. ', '') || 'Nouvelle date limite : '
          || to_char(p_date_limite AT TIME ZONE 'Europe/Brussels', 'DD/MM/YYYY HH24:MI') || ' (heure de Bruxelles).'
          || ' Les offres déjà déposées restent valables ; elles répondent à l''indice ' || q.indice_revision || '.');
  RETURN n;
END $$;

-- Abandonner une révision non publiée : retire ses ajouts, annule ses remplacements
CREATE FUNCTION abandonner_revision_rfq(p_rfq bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE q rfq%ROWTYPE; avant boolean := est_auto();
BEGIN
  SELECT * INTO q FROM rfq WHERE rfq_id = p_rfq FOR UPDATE;
  PERFORM exiger_role(projet_de_rfq(p_rfq), ARRAY['ING','PM'], 'révision de la RFQ');
  IF NOT q.revision_en_cours THEN PERFORM refuser('révision : aucune révision ouverte sur cette RFQ'); END IF;
  DELETE FROM rfq_document WHERE rfq_id = p_rfq AND indice_rfq = q.indice_revision + 1;
  UPDATE rfq_document SET remplacee_a_indice = NULL WHERE rfq_id = p_rfq AND remplacee_a_indice = q.indice_revision + 1;
  DELETE FROM piece_exigee WHERE rfq_id = p_rfq AND indice_rfq = q.indice_revision + 1;
  PERFORM auto(true);
  UPDATE rfq SET revision_en_cours = false WHERE rfq_id = p_rfq;
  PERFORM auto(avant);
END $$;

CREATE TABLE critere (
  critere_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id        bigint NOT NULL REFERENCES rfq,
  ordre         smallint NOT NULL,
  libelle       text NOT NULL,
  poids         numeric(5,4) NOT NULL CHECK (poids > 0 AND poids <= 1),
  eliminatoire  boolean NOT NULL DEFAULT false,
  mode_notation text NOT NULL DEFAULT 'MANUELLE' CHECK (mode_notation IN ('MANUELLE','PRIX_RELATIF')),
  fixe_par      bigint NOT NULL REFERENCES utilisateur,
  fixe_le       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rfq_id, libelle),
  UNIQUE (rfq_id, ordre)
);
CREATE FUNCTION trg_critere() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := COALESCE(NEW.rfq_id, OLD.rfq_id);
BEGIN
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['PM'], 'poids de la grille');
  IF (SELECT poids_verrouilles_le FROM rfq WHERE rfq_id = r) IS NOT NULL THEN
    PERFORM refuser('poids verrouillés depuis la première notation : modification impossible');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT OR UPDATE ON critere FOR EACH ROW EXECUTE FUNCTION trg_auteur('fixe_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE OR DELETE ON critere FOR EACH ROW EXECUTE FUNCTION trg_critere();

CREATE TABLE invitation (
  invitation_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id         bigint NOT NULL REFERENCES rfq,
  fournisseur_id bigint NOT NULL REFERENCES organisation,
  email_invite   text NOT NULL,
  utilisateur_id bigint REFERENCES utilisateur,
  statut         text NOT NULL DEFAULT 'ENVOYEE' CHECK (statut IN ('ENVOYEE','ACTIVEE','DECLINEE')),
  invitee_par    bigint NOT NULL REFERENCES utilisateur,
  invitee_le     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rfq_id, email_invite),
  CHECK (statut <> 'ACTIVEE' OR utilisateur_id IS NOT NULL)
);
CREATE FUNCTION trg_invitation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND est_auto() THEN RETURN NEW; END IF;   -- v1.5 : anonymisation (RGPD)
  PERFORM exiger_rfq_ouverte(NEW.rfq_id);
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(projet_de_rfq(NEW.rfq_id), ARRAY['ING','PM'], 'invitation');
    IF NOT EXISTS (SELECT 1 FROM rfq JOIN panel USING (package_id)
                    WHERE rfq.rfq_id = NEW.rfq_id AND panel.fournisseur_id = NEW.fournisseur_id) THEN
      PERFORM refuser('fournisseur hors panel du package : invitation impossible');
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT (NEW.utilisateur_id = utilisateur_courant()
       OR COALESCE(role_sur_projet(utilisateur_courant(), projet_de_rfq(NEW.rfq_id)) IN ('ING','PM'), false)) THEN
    PERFORM refuser('invitation : modifiée par le compte invité ou l''ING / PM du projet');
  END IF;
  IF NEW.utilisateur_id IS NOT NULL AND
     (SELECT organisation_id FROM utilisateur WHERE utilisateur_id = NEW.utilisateur_id) <> NEW.fournisseur_id THEN
    PERFORM refuser('le compte invité n''appartient pas à ce fournisseur');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON invitation FOR EACH ROW EXECUTE FUNCTION trg_auteur('invitee_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON invitation FOR EACH ROW EXECUTE FUNCTION trg_invitation();

-- =============================================================================
-- 5. OFFRES · US-10 à US-14, US-18 · E-13, E-15, E-24
-- =============================================================================

CREATE TABLE offre (
  offre_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id         bigint NOT NULL REFERENCES rfq,
  fournisseur_id bigint NOT NULL REFERENCES organisation,
  statut         text NOT NULL DEFAULT 'DEPOSEE' CHECK (statut IN (
                   'DEPOSEE','EN_CLARIFICATION','PRESELECTIONNEE','EN_NEGOCIATION',
                   'FINALE_SOUMISE','ATTRIBUEE','COMMANDEE','NON_RETENUE')),
  cree_par       bigint NOT NULL REFERENCES utilisateur,
  cree_le        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rfq_id, fournisseur_id),
  UNIQUE (offre_id, rfq_id)
);
CREATE FUNCTION projet_de_offre(o bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT phoenix.projet_de_rfq(rfq_id) FROM phoenix.offre WHERE offre_id = o
$$;
-- Le compte connecté agit pour cette offre : le fournisseur invité lui-même, ou
-- l'ING / le PM du projet (repli si un fournisseur refuse le portail, V-12)
CREATE FUNCTION exiger_acces_offre(r bigint, fou bigint, quoi text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (est_fournisseur_invite(r, fou)
          OR COALESCE(role_sur_projet(utilisateur_courant(), projet_de_rfq(r)) IN ('ING','PM'), false)) THEN
    PERFORM refuser(quoi || ' : réservé au fournisseur invité ou à l''ING / PM du projet');
  END IF;
END $$;

-- Transitions de statut autorisées (fragilité 3)
CREATE TABLE transition_offre (
  de        text NOT NULL,
  vers      text NOT NULL,
  par       text NOT NULL CHECK (par IN ('ING_PM','AUTO')),   -- AUTO = posée par Phoenix uniquement
  PRIMARY KEY (de, vers)
);
INSERT INTO transition_offre VALUES
  ('DEPOSEE','EN_CLARIFICATION','ING_PM'), ('EN_CLARIFICATION','DEPOSEE','ING_PM'),
  ('DEPOSEE','PRESELECTIONNEE','AUTO'),    ('EN_CLARIFICATION','PRESELECTIONNEE','AUTO'),
  ('PRESELECTIONNEE','EN_NEGOCIATION','ING_PM'),
  ('PRESELECTIONNEE','DEPOSEE','AUTO'),    ('EN_NEGOCIATION','DEPOSEE','AUTO'),      -- repli : présélection abandonnée
  ('EN_NEGOCIATION','FINALE_SOUMISE','AUTO'),
  ('FINALE_SOUMISE','EN_NEGOCIATION','ING_PM'),                                       -- version finale à reprendre
  ('FINALE_SOUMISE','ATTRIBUEE','AUTO'),   ('ATTRIBUEE','COMMANDEE','AUTO'),
  ('DEPOSEE','NON_RETENUE','AUTO'), ('EN_CLARIFICATION','NON_RETENUE','AUTO'),
  ('PRESELECTIONNEE','NON_RETENUE','AUTO'), ('EN_NEGOCIATION','NON_RETENUE','AUTO'),
  ('FINALE_SOUMISE','NON_RETENUE','AUTO');

CREATE FUNCTION trg_offre() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rfq%ROWTYPE; t transition_offre%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO r FROM rfq WHERE rfq_id = NEW.rfq_id;
    PERFORM exiger_acces_offre(NEW.rfq_id, NEW.fournisseur_id, 'dépôt d''offre');
    IF r.statut <> 'PUBLIEE' THEN PERFORM refuser('RFQ non publiée ou close : dépôt impossible'); END IF;
    IF now() > r.date_limite THEN PERFORM refuser('date limite dépassée : nouvelle offre impossible'); END IF;
    IF NOT EXISTS (SELECT 1 FROM invitation WHERE rfq_id = NEW.rfq_id AND fournisseur_id = NEW.fournisseur_id) THEN
      PERFORM refuser('fournisseur non invité sur cette RFQ');
    END IF;
    NEW.statut := 'DEPOSEE';
    RETURN NEW;
  END IF;
  -- UPDATE : seul le statut évolue, selon les transitions autorisées
  IF (to_jsonb(NEW) - 'statut') <> (to_jsonb(OLD) - 'statut') THEN
    PERFORM refuser('offre : seul le statut peut évoluer');
  END IF;
  IF NEW.statut = OLD.statut THEN RETURN NEW; END IF;
  SELECT * INTO t FROM transition_offre WHERE de = OLD.statut AND vers = NEW.statut;
  IF NOT FOUND THEN PERFORM refuser('transition de statut interdite : ' || OLD.statut || ' → ' || NEW.statut); END IF;
  IF t.par = 'AUTO' AND NOT est_auto() THEN
    PERFORM refuser('transition ' || OLD.statut || ' → ' || NEW.statut || ' : posée par Phoenix (décision, version finale ou commande)');
  END IF;
  IF t.par = 'ING_PM' AND NOT est_auto() THEN
    PERFORM exiger_role(projet_de_rfq(NEW.rfq_id), ARRAY['ING','PM'], 'statut d''offre');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON offre FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON offre FOR EACH ROW EXECUTE FUNCTION trg_offre();

CREATE TABLE version_offre (
  version_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offre_id    bigint NOT NULL REFERENCES offre,
  numero      integer NOT NULL CHECK (numero >= 0),
  fichier_id  bigint NOT NULL UNIQUE REFERENCES fichier,
  est_finale  boolean NOT NULL DEFAULT false,
  deposee_par bigint NOT NULL REFERENCES utilisateur,
  deposee_le  timestamptz NOT NULL DEFAULT now(),
  indice_rfq  integer,                                -- v1.9 · indice de la RFQ auquel la version répond
  UNIQUE (offre_id, numero)
);
CREATE UNIQUE INDEX version_une_seule_finale ON version_offre (offre_id) WHERE est_finale;

CREATE FUNCTION trg_version_offre() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o offre%ROWTYPE; r rfq%ROWTYPE;
BEGIN
  SELECT * INTO o FROM offre WHERE offre_id = NEW.offre_id;
  SELECT * INTO r FROM rfq   WHERE rfq_id   = o.rfq_id;
  PERFORM exiger_acces_offre(o.rfq_id, o.fournisseur_id, 'dépôt de version');
  IF o.statut IN ('ATTRIBUEE','COMMANDEE','NON_RETENUE','FINALE_SOUMISE') THEN
    PERFORM refuser('offre au statut ' || o.statut || ' : plus de nouvelle version');
  END IF;
  IF NEW.est_finale AND o.statut <> 'EN_NEGOCIATION' THEN
    PERFORM refuser('version finale réservée à l''offre en négociation');
  END IF;
  IF now() > r.date_limite AND o.statut NOT IN ('EN_CLARIFICATION','EN_NEGOCIATION') THEN
    PERFORM refuser('date limite dépassée : révision possible seulement sur demande (clarification ou négociation)');
  END IF;
  NEW.numero := COALESCE((SELECT max(numero) + 1 FROM version_offre WHERE offre_id = NEW.offre_id), 0);
  NEW.indice_rfq := r.indice_revision;                 -- v1.9 · E-104
  RETURN NEW;
END $$;
CREATE FUNCTION trg_version_offre_apres() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.est_finale THEN
    PERFORM auto(true);
    UPDATE offre SET statut = 'FINALE_SOUMISE' WHERE offre_id = NEW.offre_id;
    PERFORM auto(false);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_auteur('deposee_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_version_offre();
CREATE TRIGGER c_apres  AFTER INSERT ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_version_offre_apres();

CREATE FUNCTION rfq_de_version(v bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT o.rfq_id FROM phoenix.version_offre vo JOIN phoenix.offre o USING (offre_id) WHERE vo.version_id = v
$$;

-- Pièces d'une version d'offre (le PDF principal est version_offre.fichier_id, type OFFRE)
CREATE TABLE piece_offre (
  version_id  bigint NOT NULL REFERENCES version_offre,
  fichier_id  bigint NOT NULL UNIQUE REFERENCES fichier,
  type_piece  text NOT NULL REFERENCES type_piece,
  deposee_par bigint NOT NULL REFERENCES utilisateur,
  deposee_le  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version_id, fichier_id)
);
CREATE FUNCTION trg_piece_offre() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o offre%ROWTYPE;
BEGIN
  SELECT o2.* INTO o FROM version_offre v JOIN offre o2 USING (offre_id) WHERE v.version_id = NEW.version_id;
  PERFORM exiger_acces_offre(o.rfq_id, o.fournisseur_id, 'pièce d''offre');
  IF o.statut IN ('ATTRIBUEE','COMMANDEE','NON_RETENUE') THEN PERFORM refuser('offre close : plus de pièce ajoutée'); END IF;
  IF NEW.version_id <> (SELECT max(version_id) FROM version_offre WHERE offre_id = o.offre_id) THEN
    PERFORM refuser('les pièces s''ajoutent à la dernière version de l''offre');
  END IF;
  IF now() > (SELECT date_limite FROM rfq WHERE rfq_id = o.rfq_id)
     AND o.statut NOT IN ('EN_CLARIFICATION','EN_NEGOCIATION','FINALE_SOUMISE') THEN
    PERFORM refuser('date limite dépassée : pièces acceptées seulement avec une révision demandée');
  END IF;
  IF (SELECT sens FROM type_piece WHERE type_piece = NEW.type_piece) <> 'DEMANDEE' THEN
    PERFORM refuser('type de pièce réservé au dossier RFQ');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON piece_offre FOR EACH ROW EXECUTE FUNCTION trg_auteur('deposee_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON piece_offre FOR EACH ROW EXECUTE FUNCTION trg_piece_offre();

-- Valeur extraite par le programme Python (traitement automatique), validée par l'ING
CREATE TABLE valeur_extraite (
  valeur_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id     bigint NOT NULL REFERENCES version_offre,
  champ          text NOT NULL CHECK (champ IN (
                   'FOURNISSEUR','REFERENCE','DATE_OFFRE','PRIX_TOTAL','DEVISE','INCOTERM','DELAI')),
  trouve         boolean NOT NULL,
  valeur_brute   text,
  page_source    integer CHECK (page_source > 0),
  valeur_validee text,
  statut         text NOT NULL DEFAULT 'A_VALIDER' CHECK (statut IN ('A_VALIDER','VALIDEE','CORRIGEE')),
  validee_par    bigint REFERENCES utilisateur,
  validee_le     timestamptz,
  extrait_le     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version_id, champ),
  CHECK (trouve OR (valeur_brute IS NULL AND page_source IS NULL)),
  CHECK (statut = 'A_VALIDER' OR validee_par IS NOT NULL)
);
CREATE FUNCTION trg_valeur_extraite() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  IF TG_OP = 'INSERT' THEN
    IF utilisateur_courant() IS NOT NULL THEN
      PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'extraction');
    END IF;
    NEW.statut := 'A_VALIDER'; NEW.validee_par := NULL; NEW.validee_le := NULL;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['valeur_validee','statut','validee_par','validee_le'])
       <> (to_jsonb(OLD) - ARRAY['valeur_validee','statut','validee_par','validee_le']) THEN
      PERFORM refuser('valeur extraite : seule la validation de l''ING modifie la ligne');
    END IF;
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'validation des valeurs extraites');
    NEW.validee_par := utilisateur_courant(); NEW.validee_le := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_valeur_extraite();

-- Valeur offerte : réponse du fournisseur à une exigence, lue dans la datasheet remplie
-- (import Python) ou saisie par l'ING ; validée ou corrigée par l'ING.
CREATE TABLE valeur_offre (
  valeur_id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id           bigint NOT NULL REFERENCES version_offre,
  exigence_id          bigint NOT NULL REFERENCES exigence,
  trouve               boolean NOT NULL,
  valeur_texte         text,
  valeur_num           numeric,
  unite                text REFERENCES unite,
  source               text,                     -- cellule de la datasheet ou page du PDF
  methode              text NOT NULL CHECK (methode IN ('SAISIE','IMPORT_EXCEL','EXTRACTION_PDF')),
  statut               text NOT NULL DEFAULT 'A_VALIDER' CHECK (statut IN ('A_VALIDER','VALIDEE','CORRIGEE')),
  valeur_validee_texte text,
  valeur_validee_num   numeric,
  validee_par          bigint REFERENCES utilisateur,
  validee_le           timestamptz,
  extrait_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version_id, exigence_id),
  CHECK (trouve OR (valeur_texte IS NULL AND valeur_num IS NULL)),
  CHECK (statut = 'A_VALIDER' OR validee_par IS NOT NULL)
);
CREATE FUNCTION trg_valeur_offre() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  IF NOT EXISTS (SELECT 1 FROM exigence e JOIN composant k USING (composant_id) JOIN rfq ON rfq.package_id = k.package_id
                  WHERE e.exigence_id = NEW.exigence_id AND rfq.rfq_id = r) THEN
    PERFORM refuser('valeur offerte : exigence d''un autre package');
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF utilisateur_courant() IS NULL THEN
      IF NEW.methode = 'SAISIE' THEN PERFORM refuser('saisie manuelle : utilisateur connecté requis'); END IF;
    ELSE
      PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'valeur offerte');
    END IF;
    NEW.statut := 'A_VALIDER'; NEW.validee_par := NULL; NEW.validee_le := NULL;
    NEW.valeur_validee_texte := NULL; NEW.valeur_validee_num := NULL;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['statut','valeur_validee_texte','valeur_validee_num','validee_par','validee_le'])
       <> (to_jsonb(OLD) - ARRAY['statut','valeur_validee_texte','valeur_validee_num','validee_par','validee_le']) THEN
      PERFORM refuser('valeur offerte : seule la validation de l''ING modifie la ligne');
    END IF;
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'validation des valeurs offertes');
    NEW.validee_par := utilisateur_courant(); NEW.validee_le := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON valeur_offre FOR EACH ROW EXECUTE FUNCTION trg_valeur_offre();

-- Écart : remplace l'offre « commentée » (E-36). L'ING l'enregistre sur la version d'offre,
-- l'envoie au fournisseur dans son canal privé ; le fournisseur répond par une révision.
CREATE TABLE ecart (
  ecart_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id  bigint NOT NULL REFERENCES version_offre,
  exigence_id bigint REFERENCES exigence,
  clause      text NOT NULL,                 -- ex. « RFQ art. 3 — IP protection »
  description text NOT NULL,
  gravite     text NOT NULL CHECK (gravite IN ('BLOQUANT','MAJEUR','MINEUR')),
  statut      text NOT NULL DEFAULT 'OUVERT' CHECK (statut IN ('OUVERT','ENVOYE','LEVE','ACCEPTE','REFUSE')),
  message_id  bigint,
  commentaire text,
  cree_par    bigint NOT NULL REFERENCES utilisateur,
  cree_le     timestamptz NOT NULL DEFAULT now(),
  traite_par  bigint REFERENCES utilisateur,
  traite_le   timestamptz
);
CREATE FUNCTION trg_ecart() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id); o bigint;
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'écart (le PM commente dans le canal interne)');
  IF TG_OP = 'INSERT' THEN
    IF NEW.exigence_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM exigence e JOIN composant k USING (composant_id) JOIN rfq ON rfq.package_id = k.package_id
          WHERE e.exigence_id = NEW.exigence_id AND rfq.rfq_id = r) THEN
      PERFORM refuser('écart : exigence d''un autre package');
    END IF;
    NEW.statut := 'OUVERT'; NEW.message_id := NULL; NEW.traite_par := NULL; NEW.traite_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','message_id','commentaire','traite_par','traite_le'])
     <> (to_jsonb(OLD) - ARRAY['statut','message_id','commentaire','traite_par','traite_le']) THEN
    PERFORM refuser('écart : seuls le statut, le message d''envoi et le commentaire évoluent');
  END IF;
  IF NOT ((OLD.statut = 'OUVERT' AND NEW.statut IN ('ENVOYE','LEVE','ACCEPTE'))
       OR (OLD.statut = 'ENVOYE' AND NEW.statut IN ('LEVE','ACCEPTE','REFUSE'))
       OR (OLD.statut = 'REFUSE' AND NEW.statut = 'ACCEPTE')) THEN
    PERFORM refuser('écart : transition interdite ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  IF NEW.statut = 'ENVOYE' THEN
    SELECT offre_id INTO o FROM version_offre WHERE version_id = NEW.version_id;
    IF NOT EXISTS (SELECT 1 FROM message m WHERE m.message_id = NEW.message_id AND m.canal = 'PRIVE' AND m.offre_id = o) THEN
      PERFORM refuser('écart envoyé : indiquer le message du canal privé de ce fournisseur');
    END IF;
  ELSE
    NEW.message_id := OLD.message_id;
  END IF;
  IF NEW.statut IN ('LEVE','ACCEPTE','REFUSE') AND NEW.commentaire IS NULL THEN
    PERFORM refuser('écart : commentaire obligatoire pour le clore');
  END IF;
  NEW.traite_par := utilisateur_courant(); NEW.traite_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON ecart FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON ecart FOR EACH ROW EXECUTE FUNCTION trg_ecart();

-- =============================================================================
-- 6. ANALYSE ET DÉCISION · D-04, E-11, E-12, E-14 · US-16, US-17, US-19
-- =============================================================================

CREATE TABLE note (
  version_id    bigint NOT NULL REFERENCES version_offre,
  critere_id    bigint NOT NULL REFERENCES critere,
  note          numeric(4,2) NOT NULL CHECK (note BETWEEN 0 AND 5),
  origine       text NOT NULL CHECK (origine IN ('SAISIE_ING','CALCULEE')),
  justification text,
  saisie_par    bigint REFERENCES utilisateur,
  saisie_le     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version_id, critere_id),
  CHECK (origine = 'CALCULEE' OR (saisie_par IS NOT NULL AND justification IS NOT NULL))
);
CREATE FUNCTION trg_note() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id); somme numeric; avant boolean;
BEGIN
  IF r <> (SELECT rfq_id FROM critere WHERE critere_id = NEW.critere_id) THEN PERFORM refuser('critère d''une autre RFQ'); END IF;
  PERFORM exiger_rfq_ouverte(r);
  IF NEW.origine = 'SAISIE_ING' OR utilisateur_courant() IS NOT NULL THEN
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'notation (le PM commente dans le canal interne)');
    NEW.saisie_par := utilisateur_courant();
  END IF;
  IF (SELECT poids_verrouilles_le FROM rfq WHERE rfq_id = r) IS NULL THEN
    SELECT COALESCE(sum(poids), 0) INTO somme FROM critere WHERE rfq_id = r;
    IF somme <> 1 THEN
      PERFORM refuser('grille incomplète (somme des poids = ' || somme || ', attendu 1) : notation impossible');
    END IF;
    avant := est_auto();
    PERFORM auto(true);
    UPDATE rfq SET poids_verrouilles_le = now() WHERE rfq_id = r;
    PERFORM auto(avant);
  END IF;
  NEW.saisie_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON note FOR EACH ROW EXECUTE FUNCTION trg_note();

-- Prix normalisé (D1) : prix annoncé + transport, droits, options obligatoires manquantes,
-- pour comparer les offres sur une même base (ex. EXW usine contre DDP Bakou). Saisi par l'ING.
CREATE TABLE prix_normalise (
  version_id    bigint PRIMARY KEY REFERENCES version_offre,
  montant_eur   numeric(14,2) NOT NULL CHECK (montant_eur > 0),
  justification text NOT NULL CHECK (length(trim(justification)) > 0),
  saisi_par     bigint NOT NULL REFERENCES utilisateur,
  saisi_le      timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION trg_prix_normalise() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING'], 'prix normalisé');
  NEW.saisi_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT OR UPDATE ON prix_normalise FOR EACH ROW EXECUTE FUNCTION trg_auteur('saisi_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON prix_normalise FOR EACH ROW EXECUTE FUNCTION trg_prix_normalise();

-- Complétude d'une version d'offre : pièces demandées obligatoires absentes et
-- informations obligatoires (7 champs d'en-tête) ni trouvées ni saisies par l'ING,
-- écarts non levés qui sont bloquants ou portent sur une exigence non négociable.
-- Résultat vide = offre complète. Ce n'est pas un statut : l'offre n'est jamais bloquée.
CREATE FUNCTION manques_version(v bigint) RETURNS text[] LANGUAGE sql STABLE AS $$
  WITH vo AS (SELECT v2.version_id, o.rfq_id FROM phoenix.version_offre v2 JOIN phoenix.offre o USING (offre_id)
               WHERE v2.version_id = v)
  SELECT COALESCE(array_agg(m ORDER BY m), '{}') FROM (
    SELECT 'pièce : ' || pe.type_piece AS m
      FROM vo JOIN phoenix.v_piece_exigee_publiee pe ON pe.rfq_id = vo.rfq_id
      JOIN phoenix.type_piece tp USING (type_piece)
     WHERE tp.sens = 'DEMANDEE' AND pe.obligatoire AND pe.type_piece <> 'OFFRE'
       AND pe.phase = 'OFFRE'                                   -- v1.7 · E-100
       AND NOT EXISTS (SELECT 1 FROM phoenix.piece_offre po WHERE po.version_id = vo.version_id AND po.type_piece = pe.type_piece)
    UNION ALL
    SELECT 'information : ' || c
      FROM vo, unnest(ARRAY['FOURNISSEUR','REFERENCE','DATE_OFFRE','PRIX_TOTAL','DEVISE','INCOTERM','DELAI']) c
     WHERE NOT EXISTS (SELECT 1 FROM phoenix.valeur_extraite ve WHERE ve.version_id = vo.version_id AND ve.champ = c
                         AND (ve.trouve OR ve.valeur_validee IS NOT NULL))
    UNION ALL
    SELECT 'écart non levé : ' || ec.clause
      FROM vo JOIN phoenix.version_offre v1 ON v1.version_id = vo.version_id
      JOIN phoenix.version_offre v2 ON v2.offre_id = v1.offre_id
      JOIN phoenix.ecart ec ON ec.version_id = v2.version_id
      LEFT JOIN phoenix.exigence e ON e.exigence_id = ec.exigence_id
     WHERE ec.statut NOT IN ('LEVE','ACCEPTE') AND (ec.gravite = 'BLOQUANT' OR COALESCE(e.critique, false))
  ) x
$$;
CREATE FUNCTION derniere_version(o bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT max(version_id) FROM phoenix.version_offre WHERE offre_id = o
$$;

-- Décision : PROPOSEE (ING) → VALIDEE (PM) pour une présélection ;
--            PROPOSEE (ING) → VALIDEE_ING (ING) → VALIDEE (PM) pour une attribution.
-- Les auteurs des validations sont imposés par la base (utilisateur connecté).
CREATE TABLE decision (
  decision_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id          bigint NOT NULL,
  offre_id        bigint NOT NULL,
  type_decision   text NOT NULL CHECK (type_decision IN ('PRESELECTION','ATTRIBUTION')),
  statut          text NOT NULL DEFAULT 'PROPOSEE'
                  CHECK (statut IN ('PROPOSEE','VALIDEE_ING','REVISION_DEMANDEE','VALIDEE','ABANDONNEE')),
  justification   text NOT NULL,
  proposee_par    bigint NOT NULL REFERENCES utilisateur,
  proposee_le     timestamptz NOT NULL DEFAULT now(),
  validee_ing_par bigint REFERENCES utilisateur,
  validee_ing_le  timestamptz,
  validee_pm_par  bigint REFERENCES utilisateur,
  validee_pm_le   timestamptz,
  commentaire_pm  text,
  derogation_incompletude text,          -- obligatoire si l'offre retenue est incomplète
  FOREIGN KEY (offre_id, rfq_id) REFERENCES offre (offre_id, rfq_id),
  CHECK (statut <> 'REVISION_DEMANDEE' OR commentaire_pm IS NOT NULL),
  CHECK (validee_pm_par IS NULL OR validee_ing_par IS NULL OR validee_pm_par <> validee_ing_par)
);
CREATE UNIQUE INDEX decision_une_attribution ON decision (rfq_id)
  WHERE type_decision = 'ATTRIBUTION' AND statut = 'VALIDEE';
CREATE UNIQUE INDEX decision_une_preselection_active ON decision (rfq_id)
  WHERE type_decision = 'PRESELECTION' AND statut = 'VALIDEE';

CREATE FUNCTION trg_decision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint := projet_de_rfq(NEW.rfq_id); uid bigint := utilisateur_courant(); st_offre text;
BEGIN
  PERFORM exiger_rfq_ouverte(NEW.rfq_id);
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(p, ARRAY['ING'], 'proposition de décision');
    IF cardinality(manques_version(derniere_version(NEW.offre_id))) > 0 AND NEW.derogation_incompletude IS NULL THEN
      PERFORM refuser('offre incomplète (' || array_to_string(manques_version(derniere_version(NEW.offre_id)), ', ')
                      || ') : justifier par écrit la dérogation pour la retenir');
    END IF;
    NEW.statut := 'PROPOSEE'; NEW.proposee_par := uid; NEW.proposee_le := now();
    NEW.validee_ing_par := NULL; NEW.validee_ing_le := NULL; NEW.validee_pm_par := NULL; NEW.validee_pm_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','commentaire_pm','validee_ing_par','validee_ing_le','validee_pm_par','validee_pm_le'])
     <> (to_jsonb(OLD) - ARRAY['statut','commentaire_pm','validee_ing_par','validee_ing_le','validee_pm_par','validee_pm_le']) THEN
    PERFORM refuser('décision : seuls le statut et le commentaire du PM évoluent');
  END IF;
  IF OLD.statut IN ('VALIDEE','ABANDONNEE') AND NOT (OLD.type_decision = 'PRESELECTION'
       AND OLD.statut = 'VALIDEE' AND NEW.statut = 'ABANDONNEE') THEN
    PERFORM refuser('décision close : non modifiable');
  END IF;
  -- remettre les validations imposées par la base
  NEW.validee_ing_par := OLD.validee_ing_par; NEW.validee_ing_le := OLD.validee_ing_le;
  NEW.validee_pm_par  := OLD.validee_pm_par;  NEW.validee_pm_le  := OLD.validee_pm_le;

  IF NEW.statut = 'VALIDEE_ING' THEN
    IF NEW.type_decision <> 'ATTRIBUTION' OR OLD.statut <> 'PROPOSEE' THEN PERFORM refuser('validation ING : attribution proposée uniquement'); END IF;
    PERFORM exiger_role(p, ARRAY['ING'], 'validation ING de la version finale');
    SELECT statut INTO st_offre FROM offre WHERE offre_id = NEW.offre_id;
    IF st_offre <> 'FINALE_SOUMISE' THEN PERFORM refuser('attribution : pas de version finale déposée (statut ' || st_offre || ')'); END IF;
    IF cardinality(manques_version(derniere_version(NEW.offre_id))) > 0 AND NEW.derogation_incompletude IS NULL THEN
      PERFORM refuser('version finale incomplète (' || array_to_string(manques_version(derniere_version(NEW.offre_id)), ', ')
                      || ') : dérogation écrite requise');
    END IF;
    NEW.validee_ing_par := uid; NEW.validee_ing_le := now();
  ELSIF NEW.statut = 'VALIDEE' AND OLD.statut <> 'VALIDEE' THEN
    PERFORM exiger_role(p, ARRAY['PM'], 'validation PM');
    IF NEW.type_decision = 'ATTRIBUTION' AND OLD.statut <> 'VALIDEE_ING' THEN
      PERFORM refuser('attribution : validation de l''ING requise avant celle du PM');
    END IF;
    IF NEW.type_decision = 'PRESELECTION' AND OLD.statut <> 'PROPOSEE' THEN PERFORM refuser('présélection non proposée'); END IF;
    IF uid IN (OLD.proposee_par, OLD.validee_ing_par) THEN
      PERFORM refuser('la validation du PM doit venir d''une autre personne que l''ING (D-04)');
    END IF;
    NEW.validee_pm_par := uid; NEW.validee_pm_le := now();
  ELSIF NEW.statut = 'REVISION_DEMANDEE' THEN
    PERFORM exiger_role(p, ARRAY['PM'], 'demande de révision');
  ELSIF NEW.statut = 'ABANDONNEE' THEN
    PERFORM exiger_role(p, ARRAY['ING','PM'], 'abandon');
  ELSIF NEW.statut = 'PROPOSEE' AND OLD.statut = 'REVISION_DEMANDEE' THEN
    PERFORM exiger_role(p, ARRAY['ING'], 'nouvelle proposition');
  ELSIF NEW.statut <> OLD.statut THEN
    PERFORM refuser('transition de décision interdite : ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON decision FOR EACH ROW EXECUTE FUNCTION trg_auteur('proposee_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON decision FOR EACH ROW EXECUTE FUNCTION trg_decision();

CREATE FUNCTION trg_decision_effets() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.statut = OLD.statut THEN RETURN NEW; END IF;
  PERFORM auto(true);
  IF NEW.type_decision = 'PRESELECTION' AND NEW.statut = 'VALIDEE' THEN
    UPDATE offre SET statut = 'PRESELECTIONNEE' WHERE offre_id = NEW.offre_id;
  ELSIF NEW.type_decision = 'PRESELECTION' AND NEW.statut = 'ABANDONNEE' AND OLD.statut = 'VALIDEE' THEN
    UPDATE offre SET statut = 'DEPOSEE' WHERE offre_id = NEW.offre_id AND statut IN ('PRESELECTIONNEE','EN_NEGOCIATION');
  ELSIF NEW.type_decision = 'ATTRIBUTION' AND NEW.statut = 'VALIDEE' THEN
    UPDATE offre SET statut = 'ATTRIBUEE'   WHERE offre_id = NEW.offre_id;
    UPDATE offre SET statut = 'NON_RETENUE' WHERE rfq_id = NEW.rfq_id AND offre_id <> NEW.offre_id;
    UPDATE rfq SET statut = 'ATTRIBUEE' WHERE rfq_id = NEW.rfq_id;
    UPDATE package SET statut = 'ATTRIBUE' WHERE package_id = (SELECT package_id FROM rfq WHERE rfq_id = NEW.rfq_id);
  END IF;
  PERFORM auto(false);
  RETURN NEW;
END $$;
CREATE TRIGGER c_apres AFTER UPDATE ON decision FOR EACH ROW EXECUTE FUNCTION trg_decision_effets();

-- =============================================================================
-- 7. COMMANDE · E-16 · US-20, US-21
-- =============================================================================

CREATE TABLE commande (
  commande_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offre_id        bigint NOT NULL REFERENCES offre,
  numero_commande text NOT NULL UNIQUE,
  numero_norm     text GENERATED ALWAYS AS (phoenix.normaliser_code(numero_commande)) STORED,  -- v1.6 · recherche
  montant         numeric(14,2) NOT NULL CHECK (montant > 0),
  devise          char(3) NOT NULL DEFAULT 'EUR' REFERENCES devise,
  date_commande   date NOT NULL,
  fichier_id      bigint NOT NULL UNIQUE REFERENCES fichier,
  enregistree_par bigint NOT NULL REFERENCES utilisateur,
  enregistree_le  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE document ADD FOREIGN KEY (commande_id) REFERENCES commande;

CREATE FUNCTION trg_commande() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_role(projet_de_offre(NEW.offre_id), ARRAY['PM'], 'commande (rôle acheteur)');
  IF (SELECT statut FROM offre WHERE offre_id = NEW.offre_id) NOT IN ('ATTRIBUEE','COMMANDEE') THEN
    PERFORM refuser('commande impossible sans attribution validée');
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION trg_commande_apres() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM auto(true);
  UPDATE offre SET statut = 'COMMANDEE' WHERE offre_id = NEW.offre_id AND statut = 'ATTRIBUEE';
  UPDATE package SET statut = 'COMMANDE'
   WHERE package_id = (SELECT r.package_id FROM offre o JOIN rfq r USING (rfq_id) WHERE o.offre_id = NEW.offre_id);
  PERFORM auto(false);
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON commande FOR EACH ROW EXECUTE FUNCTION trg_auteur('enregistree_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON commande FOR EACH ROW EXECUTE FUNCTION trg_commande();
CREATE TRIGGER c_apres  AFTER INSERT ON commande FOR EACH ROW EXECUTE FUNCTION trg_commande_apres();

-- Documents : internes par ING / PM ; documents finaux par le seul fournisseur
-- commandé (statut « à vérifier »), validés par l'ING
CREATE FUNCTION trg_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fou bigint; r bigint; uid bigint := utilisateur_courant();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origine = 'FOURNISSEUR' THEN
      PERFORM exiger_projet_modifiable(NEW.projet_id);
      SELECT o.fournisseur_id, o.rfq_id INTO fou, r FROM commande c JOIN offre o USING (offre_id) WHERE c.commande_id = NEW.commande_id;
      IF NOT (est_fournisseur_invite(r, fou)
              OR COALESCE(role_sur_projet(uid, NEW.projet_id) IN ('ING','PM'), false)) THEN
        PERFORM refuser('documents finaux : réservé au fournisseur de cette commande');
      END IF;
      NEW.statut_validation := 'A_VERIFIER'; NEW.valide_par := NULL; NEW.valide_le := NULL;
    ELSE
      PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'document');
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['titre','classification','statut_validation','motif_refus','valide_par','valide_le','reference_norm'])
     <> (to_jsonb(OLD) - ARRAY['titre','classification','statut_validation','motif_refus','valide_par','valide_le','reference_norm']) THEN
    PERFORM refuser('document : identité non modifiable (référence, famille, rattachement)');
  END IF;
  PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'document');
  IF NEW.statut_validation <> OLD.statut_validation THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING'], 'validation d''un document final');
    NEW.valide_par := uid; NEW.valide_le := now();
  ELSE
    NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON document FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON document FOR EACH ROW EXECUTE FUNCTION trg_document();

-- Révisions : même droit que le document ; la nouvelle devient la révision en vigueur
CREATE FUNCTION trg_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d document%ROWTYPE; fou bigint; r bigint;
BEGIN
  SELECT * INTO d FROM document WHERE document_id = NEW.document_id;
  IF TG_OP = 'UPDATE' THEN
    IF NOT est_auto() THEN PERFORM refuser('révision non modifiable (en publier une nouvelle)'); END IF;
    RETURN NEW;
  END IF;
  IF d.origine = 'FOURNISSEUR' THEN
    PERFORM exiger_projet_modifiable(d.projet_id);
    SELECT o.fournisseur_id, o.rfq_id INTO fou, r FROM commande c JOIN offre o USING (offre_id) WHERE c.commande_id = d.commande_id;
    IF NOT (est_fournisseur_invite(r, fou) OR COALESCE(role_sur_projet(utilisateur_courant(), d.projet_id) IN ('ING','PM'), false)) THEN
      PERFORM refuser('révision d''un document final : réservée au fournisseur commandé');
    END IF;
  ELSE
    PERFORM exiger_role(d.projet_id, ARRAY['ING','PM'], 'révision de document');
  END IF;
  IF NEW.en_vigueur THEN
    PERFORM auto(true);
    UPDATE revision_document SET en_vigueur = false WHERE document_id = NEW.document_id AND en_vigueur;
    PERFORM auto(false);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON revision_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('deposee_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON revision_document FOR EACH ROW EXECUTE FUNCTION trg_revision();

-- =============================================================================
-- 8. MESSAGERIE · E-10 · US-09, US-13 à US-15
-- =============================================================================

CREATE TABLE message (
  message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id     bigint NOT NULL REFERENCES rfq,
  offre_id   bigint,
  canal      text NOT NULL CHECK (canal IN ('GENERAL','PRIVE','INTERNE')),
  auteur_id  bigint NOT NULL REFERENCES utilisateur,
  contenu    text NOT NULL CHECK (length(trim(contenu)) > 0),
  envoye_le  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (offre_id, rfq_id) REFERENCES offre (offre_id, rfq_id),
  CHECK ((canal = 'GENERAL') = (offre_id IS NULL))
);
CREATE FUNCTION trg_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); r rfq%ROWTYPE; presel bigint; fou bigint;
        interne boolean := COALESCE(role_sur_projet(uid, projet_de_rfq(NEW.rfq_id)) IN ('ING','PM'), false);
BEGIN
  SELECT * INTO r FROM rfq WHERE rfq_id = NEW.rfq_id;
  IF NEW.canal = 'GENERAL' THEN
    IF NOT interne THEN PERFORM refuser('canal général : ING et PM du projet écrivent, fournisseurs lisent'); END IF;
    IF now() > r.date_limite THEN PERFORM refuser('canal général en lecture seule après la date limite'); END IF;
  ELSIF NEW.canal = 'INTERNE' THEN
    IF NOT interne THEN PERFORM refuser('canal interne réservé à l''ING et au PM du projet'); END IF;
  ELSE
    SELECT fournisseur_id INTO fou FROM offre WHERE offre_id = NEW.offre_id;
    IF NOT (interne OR est_fournisseur_invite(NEW.rfq_id, fou)) THEN
      PERFORM refuser('canal privé : ING, PM et ce fournisseur uniquement');
    END IF;
    SELECT offre_id INTO presel FROM decision
     WHERE rfq_id = NEW.rfq_id AND type_decision = 'PRESELECTION' AND statut = 'VALIDEE';
    IF presel IS NOT NULL AND presel <> NEW.offre_id THEN
      PERFORM refuser('après la présélection, seul le canal privé du fournisseur présélectionné reste ouvert');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON message FOR EACH ROW EXECUTE FUNCTION trg_auteur('auteur_id');
CREATE TRIGGER b_regle  BEFORE INSERT ON message FOR EACH ROW EXECUTE FUNCTION trg_message();

ALTER TABLE ecart ADD FOREIGN KEY (message_id) REFERENCES message;

CREATE TABLE piece_jointe (
  message_id bigint NOT NULL REFERENCES message,
  fichier_id bigint NOT NULL UNIQUE REFERENCES fichier,
  PRIMARY KEY (message_id, fichier_id)
);
CREATE FUNCTION trg_piece_jointe() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT auteur_id FROM message WHERE message_id = NEW.message_id) IS DISTINCT FROM utilisateur_courant() THEN
    PERFORM refuser('pièce jointe : ajoutée par l''auteur du message uniquement');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT ON piece_jointe FOR EACH ROW EXECUTE FUNCTION trg_piece_jointe();

-- Panel (déclencheurs posés ici car ils lisent la table rfq)
CREATE TRIGGER a_auteur BEFORE INSERT ON panel FOR EACH ROW EXECUTE FUNCTION trg_auteur('ajoute_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE OR DELETE ON panel FOR EACH ROW EXECUTE FUNCTION trg_panel();

-- =============================================================================
-- 8 bis. CHEMIN DE STOCKAGE · v1.4 · E-79 · R-DEV-17
-- La base calcule l'adresse de chaque fichier dans le stockage objet (Azure Blob ou
-- Amazon S3). Le nom du compte de stockage et du conteneur ne sont pas dans la base :
-- ils viennent de la configuration de l'API (pôle Cloud). Même chemin en quarantaine
-- et en zone saine : seul le conteneur change.
-- Déroulé côté API : 1) calcul du SHA-256 du fichier reçu ; 2) SELECT phoenix.chemin_…()
-- pour obtenir l'adresse ; 3) envoi du fichier à cette adresse ; 4) dans une même
-- transaction, INSERT fichier puis INSERT de la ligne qui le rattache.
-- =============================================================================

-- Début commun : <projet>/<package>, ou <projet>/commun pour un document de projet
CREATE FUNCTION chemin_base(p_projet bigint, p_package bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.segment_chemin(pr.code_projet) || '/' ||
         COALESCE((SELECT phoenix.segment_chemin(pk.code_package) FROM phoenix.package pk
                    WHERE pk.package_id = p_package AND pk.projet_id = p_projet), 'commun')
    FROM phoenix.projet pr WHERE pr.projet_id = p_projet
$$;

-- Révision de document : <projet>/<package>/doc/<référence>/rev-<indice>/<sha256>.<ext>
CREATE FUNCTION chemin_revision(p_document bigint, p_indice text, p_sha text, p_nom text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.chemin_base(d.projet_id, d.package_id) || '/doc/' || phoenix.segment_chemin(d.reference)
         || '/rev-' || phoenix.segment_chemin(p_indice) || '/' || phoenix.nom_physique(p_sha, p_nom)
    FROM phoenix.document d WHERE d.document_id = p_document
$$;

-- Version d'offre et ses pièces : <projet>/<package>/offre/org-<fournisseur>/v<numéro>/<sha256>.<ext>
CREATE FUNCTION chemin_offre(p_offre bigint, p_numero integer, p_sha text, p_nom text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.chemin_base(pk.projet_id, pk.package_id) || '/offre/org-' || o.fournisseur_id
         || '/v' || p_numero || '/' || phoenix.nom_physique(p_sha, p_nom)
    FROM phoenix.offre o JOIN phoenix.rfq r USING (rfq_id) JOIN phoenix.package pk ON pk.package_id = r.package_id
   WHERE o.offre_id = p_offre
$$;
-- Numéro que recevra la prochaine version d'une offre (même calcul que trg_version_offre)
CREATE FUNCTION prochain_numero_version(p_offre bigint) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT COALESCE(max(numero) + 1, 0) FROM phoenix.version_offre WHERE offre_id = p_offre
$$;

-- Commande : <projet>/<package>/commande/<numéro de commande>/<sha256>.<ext>
CREATE FUNCTION chemin_commande(p_offre bigint, p_numero_commande text, p_sha text, p_nom text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.chemin_base(pk.projet_id, pk.package_id) || '/commande/'
         || phoenix.segment_chemin(p_numero_commande) || '/' || phoenix.nom_physique(p_sha, p_nom)
    FROM phoenix.offre o JOIN phoenix.rfq r USING (rfq_id) JOIN phoenix.package pk ON pk.package_id = r.package_id
   WHERE o.offre_id = p_offre
$$;

-- Pièce jointe d'un message : <projet>/<package>/message/m-<message>/<sha256>.<ext>
CREATE FUNCTION chemin_piece_jointe(p_message bigint, p_sha text, p_nom text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.chemin_base(pk.projet_id, pk.package_id) || '/message/m-' || m.message_id
         || '/' || phoenix.nom_physique(p_sha, p_nom)
    FROM phoenix.message m JOIN phoenix.rfq r USING (rfq_id) JOIN phoenix.package pk ON pk.package_id = r.package_id
   WHERE m.message_id = p_message
$$;

-- Contrôle au rattachement : le chemin du fichier doit être exactement l'adresse attendue.
-- Posé après les règles métier (ordre alphabétique « bz » > « b_regle ») : un refus métier
-- reste prioritaire, et le numéro de version d'offre est déjà calculé.
CREATE FUNCTION trg_chemin() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb := to_jsonb(NEW); f fichier%ROWTYPE; attendu text;
BEGIN
  SELECT * INTO f FROM fichier WHERE fichier_id = (j ->> 'fichier_id')::bigint;
  attendu := CASE TG_TABLE_NAME
    WHEN 'revision_document' THEN chemin_revision((j ->> 'document_id')::bigint, j ->> 'indice_revision',
                                                  f.empreinte_sha256, f.nom_origine)
    WHEN 'version_offre'     THEN chemin_offre((j ->> 'offre_id')::bigint, (j ->> 'numero')::integer,
                                               f.empreinte_sha256, f.nom_origine)
    WHEN 'piece_offre'       THEN (SELECT chemin_offre(v.offre_id, v.numero, f.empreinte_sha256, f.nom_origine)
                                     FROM version_offre v WHERE v.version_id = (j ->> 'version_id')::bigint)
    WHEN 'commande'          THEN chemin_commande((j ->> 'offre_id')::bigint, j ->> 'numero_commande',
                                                  f.empreinte_sha256, f.nom_origine)
    WHEN 'piece_jointe'      THEN chemin_piece_jointe((j ->> 'message_id')::bigint, f.empreinte_sha256, f.nom_origine)
  END;
  IF attendu IS NULL OR f.chemin_stockage IS DISTINCT FROM attendu THEN
    PERFORM refuser('chemin de stockage non conforme (' || TG_TABLE_NAME || ') : « '
                    || COALESCE(f.chemin_stockage, '?') || ' » au lieu de « ' || COALESCE(attendu, '?') || ' »');
  END IF;
  RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['revision_document','version_offre','piece_offre','commande','piece_jointe'] LOOP
    EXECUTE format('CREATE TRIGGER bz_chemin BEFORE INSERT ON phoenix.%I
                    FOR EACH ROW EXECUTE FUNCTION phoenix.trg_chemin()', t);
  END LOOP;
END $$;

-- =============================================================================
-- 8 ter. FILE DE TRAVAUX, QUARANTAINE, ANONYMISATION, ARCHIVAGE · v1.5
-- E-68, E-70, E-71, E-78 · R-DEV-04, R-DEV-09, R-DEV-10
-- =============================================================================

-- Paramètres gérés par l'ADM (mêmes règles que les référentiels : code jamais modifié)
CREATE TABLE parametre (
  code    text PRIMARY KEY,
  valeur  text NOT NULL,
  libelle text NOT NULL,
  CHECK (code <> 'ARCHIVAGE_DELAI_MOIS' OR valeur ~ '^[0-9]{1,3}$'),
  CONSTRAINT parametre_reference_format CHECK (
    (code <> 'REF_PREFIXE_PROJET' OR valeur ~ '^[A-Z][A-Z0-9]{1,9}$')
    AND (code NOT IN ('REF_CHIFFRES_PROJET','REF_CHIFFRES_PACKAGE','REF_CHIFFRES_COMPOSANT','REF_CHIFFRES_DOCUMENT')
         OR valeur ~ '^[1-6]$'))
);
INSERT INTO parametre VALUES
  ('ARCHIVAGE_DELAI_MOIS', '36',
   'Mois sans activité après l''installation et la clôture avant archivage automatique (E-78 : 2 à 3 ans) [HYPOTHÈSE 36, à valider par Orvaine]');
INSERT INTO parametre (code, valeur, libelle) VALUES
  ('REF_PREFIXE_PROJET', 'ORV', 'Préfixe des codes projet générés (E-97) : ORV-2026-001'),
  ('REF_CHIFFRES_PROJET', '3', 'Chiffres du numéro de projet dans l''année (E-97) : 001'),
  ('REF_CHIFFRES_PACKAGE', '2', 'Chiffres du rang d''un package de même type (E-97) : MOT-01'),
  ('REF_CHIFFRES_COMPOSANT', '3', 'Chiffres du numéro de composant dans son package (E-97) : ORV-2026-001-MOT-01-003'),
  ('REF_CHIFFRES_DOCUMENT', '3', 'Chiffres du numéro de document dans son package (E-97) : ORV-2026-001-MOT-01-007-DS');
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON parametre FOR EACH ROW EXECUTE FUNCTION trg_referentiel();

-- =============================================================================
-- 9 bis. IDENTIFIANTS GÉNÉRÉS PAR PHOENIX · E-97 (v1.7) · tag facultatif E-98 · nature E-96
-- =============================================================================
-- Un compteur par portée (année du projet, type de package dans un projet, package pour les
-- composants, package ou « GEN » pour les documents). L'incrément est atomique : deux
-- créations simultanées n'obtiennent jamais le même numéro. Un numéro n'est jamais rendu.
CREATE TABLE compteur_reference (
  cle     text PRIMARY KEY,
  dernier integer NOT NULL CHECK (dernier >= 0)
);
COMMENT ON TABLE compteur_reference IS 'Derniers numéros attribués par portée, pour les identifiants générés (E-97)';

CREATE FUNCTION prochain_numero(p_cle text) RETURNS integer LANGUAGE sql AS $$
  INSERT INTO phoenix.compteur_reference AS c (cle, dernier) VALUES (p_cle, 1)
  ON CONFLICT (cle) DO UPDATE SET dernier = c.dernier + 1
  RETURNING dernier
$$;

CREATE FUNCTION parametre_texte(p_code text, p_defaut text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT valeur FROM phoenix.parametre WHERE code = p_code), p_defaut)
$$;

-- Numéro sur n chiffres, sans jamais le tronquer (1000 reste 1000, même sur 3 chiffres)
CREATE FUNCTION numero_formate(n integer, chiffres integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(n::text) >= chiffres THEN n::text ELSE lpad(n::text, chiffres, '0') END
$$;

CREATE FUNCTION chiffres_reference(p_code text, p_defaut integer) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT phoenix.parametre_texte(p_code, p_defaut::text)::integer
$$;

-- Projet et package : code généré, puis non modifiable.
-- Les colonnes restent NOT NULL : PostgreSQL vérifie cette contrainte après les déclencheurs
-- BEFORE, qui remplissent le code quand il n'est pas fourni.
CREATE FUNCTION trg_identifiant_projet() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prefixe text; annee text := to_char(current_date, 'YYYY'); ch integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.code_projet IS NULL OR trim(NEW.code_projet) = '' THEN
      prefixe := parametre_texte('REF_PREFIXE_PROJET', 'ORV');
      ch := chiffres_reference('REF_CHIFFRES_PROJET', 3);
      LOOP
        NEW.code_projet := prefixe || '-' || annee || '-'
                           || numero_formate(prochain_numero('PROJET:' || prefixe || ':' || annee), ch);
        EXIT WHEN NOT EXISTS (SELECT 1 FROM projet WHERE code_projet = NEW.code_projet);
      END LOOP;
    END IF;
  ELSIF NEW.code_projet IS DISTINCT FROM OLD.code_projet THEN
    PERFORM refuser('projet : code non modifiable (identifiant, E-97)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON projet FOR EACH ROW EXECUTE FUNCTION trg_identifiant_projet();

CREATE FUNCTION trg_identifiant_package() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ch integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.code_package IS NULL OR trim(NEW.code_package) = '' THEN
      IF NEW.type_package IS NULL THEN
        PERFORM refuser('package : type obligatoire pour générer son code (E-97)');
      END IF;
      ch := chiffres_reference('REF_CHIFFRES_PACKAGE', 2);
      LOOP
        NEW.code_package := NEW.type_package || '-'
                            || numero_formate(prochain_numero('PACKAGE:' || NEW.projet_id || ':' || NEW.type_package), ch);
        EXIT WHEN NOT EXISTS (SELECT 1 FROM package WHERE projet_id = NEW.projet_id AND code_package = NEW.code_package);
      END LOOP;
    END IF;
  ELSIF NEW.code_package IS DISTINCT FROM OLD.code_package THEN
    PERFORM refuser('package : code non modifiable (identifiant, E-97)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON package FOR EACH ROW EXECUTE FUNCTION trg_identifiant_package();

-- Composant : référence générée (ORV-2026-001-MOT-01-003), nature déduite du type (E-96).
CREATE FUNCTION trg_identifiant_composant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cp text; ck text; ch integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT pr.code_projet, pk.code_package INTO cp, ck
      FROM package pk JOIN projet pr ON pr.projet_id = pk.projet_id WHERE pk.package_id = NEW.package_id;
    ch := chiffres_reference('REF_CHIFFRES_COMPOSANT', 3);
    LOOP                                           -- toute valeur fournie est remplacée
      NEW.reference := cp || '-' || ck || '-' || numero_formate(prochain_numero('COMPOSANT:' || NEW.package_id), ch);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM composant WHERE reference = NEW.reference);
    END LOOP;
  ELSIF NEW.reference IS DISTINCT FROM OLD.reference THEN
    PERFORM refuser('composant : référence non modifiable (identifiant, E-97)');
  END IF;
  -- E-96 : la nature vient du type (Équipement, Composant, Instrument), jamais d'une saisie
  IF NEW.type_composant IS NOT NULL THEN
    NEW.nature := (SELECT t.nature FROM type_composant t WHERE t.code = NEW.type_composant);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON composant FOR EACH ROW EXECUTE FUNCTION trg_identifiant_composant();

-- Document : référence générée, famille en fin (ORV-2026-001-MOT-01-007-DS, DV-03 modifiée).
CREATE FUNCTION trg_identifiant_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cp text; ck text; portee text; ch integer;
BEGIN
  IF TG_OP = 'INSERT' AND (NEW.reference IS NULL OR trim(NEW.reference) = '') THEN
    SELECT code_projet INTO cp FROM projet WHERE projet_id = NEW.projet_id;
    ck := COALESCE((SELECT code_package FROM package WHERE package_id = NEW.package_id), 'GEN');
    portee := 'DOCUMENT:' || NEW.projet_id || ':' || COALESCE(NEW.package_id::text, 'GEN');
    ch := chiffres_reference('REF_CHIFFRES_DOCUMENT', 3);
    LOOP
      NEW.reference := cp || '-' || ck || '-' || numero_formate(prochain_numero(portee), ch) || '-' || NEW.famille;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM document WHERE projet_id = NEW.projet_id AND reference = NEW.reference);
    END LOOP;
  END IF;
  RETURN NEW;                                      -- modification refusée par trg_document
END $$;
CREATE TRIGGER b_identifiant BEFORE INSERT ON document FOR EACH ROW EXECUTE FUNCTION trg_identifiant_document();


-- Projet concerné par une ligne journalisée, déduit de ses colonnes (projet, RFQ, version
-- d'offre, offre, document, révision, package, message). NULL pour les comptes et fichiers.
CREATE FUNCTION projet_de_ligne(j jsonb) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN j ? 'projet_id'   THEN (j ->> 'projet_id')::bigint
    WHEN j ? 'rfq_id'      THEN phoenix.projet_de_rfq((j ->> 'rfq_id')::bigint)
    WHEN j ? 'version_id'  THEN phoenix.projet_de_rfq(phoenix.rfq_de_version((j ->> 'version_id')::bigint))
    WHEN j ? 'offre_id'    THEN phoenix.projet_de_offre((j ->> 'offre_id')::bigint)
    WHEN j ? 'document_id' THEN (SELECT projet_id FROM phoenix.document WHERE document_id = (j ->> 'document_id')::bigint)
    WHEN j ? 'revision_id' THEN (SELECT d.projet_id FROM phoenix.revision_document r JOIN phoenix.document d USING (document_id)
                                  WHERE r.revision_id = (j ->> 'revision_id')::bigint)
    WHEN j ? 'package_id'  THEN (SELECT projet_id FROM phoenix.package WHERE package_id = (j ->> 'package_id')::bigint)
    WHEN j ? 'message_id'  THEN (SELECT phoenix.projet_de_rfq(rfq_id) FROM phoenix.message WHERE message_id = (j ->> 'message_id')::bigint)
  END
$$;

-- -----------------------------------------------------------------------------
-- File de travaux (R-DEV-09) : tout ce qui se fait en arrière-plan, sans utilisateur
-- -----------------------------------------------------------------------------
CREATE TABLE travail (
  travail_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type_travail text NOT NULL CHECK (type_travail IN
                 ('ANTIVIRUS','EXTRACTION_OFFRE','IMPORT_DATASHEET','VERROUILLAGE_ARCHIVE')),
  fichier_id   bigint REFERENCES fichier,
  projet_id    bigint REFERENCES projet,
  statut       text NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut IN ('EN_ATTENTE','EN_COURS','TERMINE','EN_ERREUR')),
  nb_essais    smallint NOT NULL DEFAULT 0 CHECK (nb_essais BETWEEN 0 AND 3),
  executant    text,                         -- instance du service qui traite (ex. python-1)
  cree_le      timestamptz NOT NULL DEFAULT now(),
  pris_le      timestamptz,
  termine_le   timestamptz,
  message      text,                         -- dernier message d'erreur ou résultat
  CHECK ((type_travail = 'VERROUILLAGE_ARCHIVE' AND projet_id IS NOT NULL AND fichier_id IS NULL)
      OR (type_travail <> 'VERROUILLAGE_ARCHIVE' AND fichier_id IS NOT NULL))
);
CREATE INDEX travail_a_faire ON travail (type_travail, cree_le) WHERE statut = 'EN_ATTENTE';
CREATE UNIQUE INDEX travail_un_seul_actif ON travail (type_travail, fichier_id)
  WHERE statut IN ('EN_ATTENTE','EN_COURS') AND fichier_id IS NOT NULL;

CREATE FUNCTION trg_travail() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE suivi text[] := ARRAY['statut','nb_essais','executant','pris_le','termine_le','message'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (est_auto() OR utilisateur_courant() IS NULL) THEN
      PERFORM refuser('travail : créé par Phoenix uniquement');
    END IF;
    IF NEW.type_travail IN ('EXTRACTION_OFFRE','IMPORT_DATASHEET')
       AND (SELECT statut_antivirus FROM fichier WHERE fichier_id = NEW.fichier_id) <> 'SAIN' THEN
      PERFORM refuser('extraction : fichier non déclaré sain par l''antivirus (R-DEV-10)');
    END IF;
    NEW.statut := 'EN_ATTENTE'; NEW.nb_essais := 0; NEW.executant := NULL; NEW.cree_le := now();
    NEW.pris_le := NULL; NEW.termine_le := NULL; NEW.message := NULL;
    RETURN NEW;
  END IF;
  IF utilisateur_courant() IS NOT NULL THEN
    PERFORM refuser('travail : mis à jour par le traitement automatique uniquement');
  END IF;
  IF (to_jsonb(NEW) - suivi) <> (to_jsonb(OLD) - suivi) THEN
    PERFORM refuser('travail : type et objet non modifiables');
  END IF;
  IF NEW.statut <> OLD.statut AND NOT ((OLD.statut = 'EN_ATTENTE' AND NEW.statut = 'EN_COURS')
       OR (OLD.statut = 'EN_COURS' AND NEW.statut IN ('TERMINE','EN_ERREUR','EN_ATTENTE'))) THEN
    PERFORM refuser('travail : transition interdite ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON travail FOR EACH ROW EXECUTE FUNCTION trg_travail();

-- Création d'un travail par la base (garde l'état « automatique » de l'appelant)
CREATE FUNCTION creer_travail(p_type text, p_fichier bigint, p_projet bigint DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto();
BEGIN
  IF p_fichier IS NOT NULL AND EXISTS (SELECT 1 FROM travail WHERE type_travail = p_type AND fichier_id = p_fichier) THEN
    RETURN;                                       -- jamais deux fois le même travail sur un fichier
  END IF;
  PERFORM auto(true);
  INSERT INTO travail (type_travail, fichier_id, projet_id) VALUES (p_type, p_fichier, p_projet);
  PERFORM auto(avant);
END $$;

-- Suite d'un fichier sain : extraction de l'offre (PDF principal) ou import de la datasheet remplie
CREATE FUNCTION creer_travaux_suite(p_fichier bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT statut_antivirus FROM fichier WHERE fichier_id = p_fichier) <> 'SAIN' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM version_offre WHERE fichier_id = p_fichier) THEN
    PERFORM creer_travail('EXTRACTION_OFFRE', p_fichier);
  END IF;
  IF EXISTS (SELECT 1 FROM piece_offre WHERE fichier_id = p_fichier AND type_piece = 'DATASHEET_REMPLIE') THEN
    PERFORM creer_travail('IMPORT_DATASHEET', p_fichier);
  END IF;
END $$;

-- Tout fichier déposé part en analyse antivirus ; un fichier déclaré sain lance la suite
CREATE FUNCTION trg_fichier_travaux() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM creer_travail('ANTIVIRUS', NEW.fichier_id);
  ELSIF NEW.statut_antivirus = 'SAIN' AND OLD.statut_antivirus <> 'SAIN' THEN
    PERFORM creer_travaux_suite(NEW.fichier_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER c_travaux AFTER INSERT OR UPDATE ON fichier FOR EACH ROW EXECUTE FUNCTION trg_fichier_travaux();
-- Fichier déjà sain au moment du rattachement (antivirus plus rapide que l'enregistrement)
CREATE FUNCTION trg_rattachement_travaux() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM creer_travaux_suite(NEW.fichier_id);
  RETURN NULL;
END $$;
CREATE TRIGGER c_travaux AFTER INSERT ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_rattachement_travaux();
CREATE TRIGGER c_travaux AFTER INSERT ON piece_offre   FOR EACH ROW EXECUTE FUNCTION trg_rattachement_travaux();

-- Prendre le plus ancien travail en attente d'un type. FOR UPDATE SKIP LOCKED : une ligne
-- déjà prise par une autre instance est sautée, deux instances ne traitent jamais le même.
CREATE FUNCTION prendre_travail(p_type text, p_executant text) RETURNS SETOF travail LANGUAGE sql AS $$
  UPDATE phoenix.travail t
     SET statut = 'EN_COURS', pris_le = now(), nb_essais = t.nb_essais + 1, executant = p_executant
   WHERE t.travail_id = (SELECT travail_id FROM phoenix.travail
                          WHERE statut = 'EN_ATTENTE' AND type_travail = p_type
                          ORDER BY cree_le, travail_id
                          FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING t.*
$$;

-- Terminer un travail : réussi → TERMINE ; échec → nouvel essai, ou EN_ERREUR au 3e échec
-- (l'ingénieur saisit alors à la main). Renvoie le nouveau statut.
CREATE FUNCTION terminer_travail(p_travail bigint, p_reussi boolean, p_message text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE t travail%ROWTYPE; nouveau text;
BEGIN
  SELECT * INTO t FROM travail WHERE travail_id = p_travail FOR UPDATE;
  IF NOT FOUND OR t.statut <> 'EN_COURS' THEN PERFORM refuser('travail ' || p_travail || ' : pas en cours'); END IF;
  nouveau := CASE WHEN p_reussi THEN 'TERMINE' WHEN t.nb_essais >= 3 THEN 'EN_ERREUR' ELSE 'EN_ATTENTE' END;
  UPDATE travail SET statut = nouveau, message = p_message,
         termine_le = CASE WHEN nouveau IN ('TERMINE','EN_ERREUR') THEN now() END,
         executant = CASE WHEN nouveau = 'EN_ATTENTE' THEN NULL ELSE executant END
   WHERE travail_id = p_travail;
  RETURN nouveau;
END $$;

-- Travaux « en cours » depuis trop longtemps (service arrêté en plein traitement) :
-- comptés comme un échec. À appeler par la tâche planifiée toutes les 5 minutes.
CREATE FUNCTION relancer_travaux_bloques(p_minutes integer DEFAULT 15) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE t bigint; n integer := 0;
BEGIN
  FOR t IN SELECT travail_id FROM travail WHERE statut = 'EN_COURS' AND pris_le < now() - make_interval(mins => p_minutes) LOOP
    PERFORM terminer_travail(t, false, 'délai de ' || p_minutes || ' min dépassé');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Résultat de l'antivirus (ClamAV ou Defender for Storage), posé par le traitement automatique
CREATE FUNCTION resultat_antivirus(p_fichier bigint, p_sain boolean, p_moteur text, p_motif text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE fichier
     SET statut_antivirus = CASE WHEN p_sain THEN 'SAIN' ELSE 'REJETE' END,
         moteur_antivirus = p_moteur, analyse_le = now(),
         motif_rejet = CASE WHEN p_sain THEN NULL ELSE p_motif END
   WHERE fichier_id = p_fichier;
  IF NOT FOUND THEN PERFORM refuser('résultat antivirus : fichier ' || p_fichier || ' inconnu'); END IF;
END $$;

-- Supervision de la file (alerte si un travail attend plus de 15 min ou finit en erreur)
CREATE VIEW v_travail_suivi AS
SELECT type_travail, statut, count(*) AS nombre, min(cree_le) AS plus_ancien
  FROM travail GROUP BY type_travail, statut;

-- -----------------------------------------------------------------------------
-- Anonymisation d'un compte (RGPD, R-DEV-04) : le journal ne contient que l'identifiant ;
-- effacer nom et e-mail de la fiche suffit à le rendre non identifiant, sans le modifier.
-- -----------------------------------------------------------------------------
CREATE FUNCTION anonymiser_utilisateur(p_uid bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto();
BEGIN
  IF role_defaut_de(utilisateur_courant()) IS DISTINCT FROM 'ADM' THEN
    PERFORM refuser('anonymisation : réservée à l''ADM');
  END IF;
  UPDATE utilisateur SET nom = 'Compte anonymisé', prenom = NULL,
         email = 'anonyme-' || p_uid || '@invalid', id_annuaire = NULL, actif = false
   WHERE utilisateur_id = p_uid;
  IF NOT FOUND THEN PERFORM refuser('anonymisation : compte ' || p_uid || ' inconnu'); END IF;
  PERFORM auto(true);
  UPDATE invitation SET email_invite = 'anonyme-' || p_uid || '-' || invitation_id || '@invalid'
   WHERE utilisateur_id = p_uid;
  PERFORM auto(avant);
END $$;

-- -----------------------------------------------------------------------------
-- Archivage (E-78) : règle métier de Phoenix, jamais une règle du stockage
-- -----------------------------------------------------------------------------
-- Vue v_projet_archivable : partie 10 (elle lit le journal, créé en partie 9).
-- Tâche planifiée quotidienne (sans utilisateur) : archive les projets échus et demande au
-- stockage le verrouillage non effaçable de leurs fichiers (travail VERROUILLAGE_ARCHIVE).
CREATE FUNCTION archiver_projets(p_date date DEFAULT current_date) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE p bigint; n integer := 0; avant boolean := est_auto();
BEGIN
  IF utilisateur_courant() IS NOT NULL THEN
    PERFORM refuser('archivage : tâche planifiée de Phoenix uniquement');
  END IF;
  FOR p IN SELECT projet_id FROM v_projet_archivable WHERE archivable_le <= p_date LOOP
    PERFORM auto(true);
    UPDATE projet SET statut = 'ARCHIVE', archive_le = now() WHERE projet_id = p;
    PERFORM creer_travail('VERROUILLAGE_ARCHIVE', NULL, p);
    PERFORM auto(avant);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- =============================================================================
-- 9. JOURNAL ET PROTECTION CONTRE LA SUPPRESSION (fragilité 4)
-- =============================================================================

-- Journal complet (avant et après chaque écriture), découpé par année : les années
-- anciennes se détachent et s'archivent en stockage froid sans rien perdre.
CREATE TABLE journal (
  journal_id     bigint GENERATED ALWAYS AS IDENTITY,
  horodatage     timestamptz NOT NULL DEFAULT clock_timestamp(),
  utilisateur_id bigint REFERENCES utilisateur,     -- identifiant seul, jamais nom ni e-mail (E-70)
  projet_id      bigint,                            -- v1.5 : projet concerné (activité, archivage)
  action         text NOT NULL,
  objet_type     text NOT NULL,
  objet_id       text,
  details        jsonb,
  PRIMARY KEY (journal_id, horodatage)
) PARTITION BY RANGE (horodatage);
DO $$
DECLARE a int;
BEGIN
  FOR a IN 2026..2030 LOOP
    EXECUTE format('CREATE TABLE phoenix.journal_%s PARTITION OF phoenix.journal
                    FOR VALUES FROM (%L) TO (%L)', a, a || '-01-01', (a + 1) || '-01-01');
  END LOOP;
END $$;
CREATE TABLE journal_hors_periode PARTITION OF journal DEFAULT;   -- filet de sécurité
CREATE INDEX journal_objet ON journal (objet_type, objet_id);
CREATE INDEX journal_utilisateur ON journal (utilisateur_id, horodatage);
CREATE INDEX journal_projet ON journal (projet_id, horodatage);

CREATE FUNCTION trg_non_modifiable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refuser(TG_TABLE_NAME || ' : enregistrement non modifiable et non supprimable (preuve en cas de litige)');
  RETURN NULL;
END $$;
CREATE FUNCTION trg_non_supprimable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refuser(TG_TABLE_NAME || ' : suppression interdite (conservation 10 à 25 ans, P-16) ; désactiver ou publier une nouvelle version');
  RETURN NULL;
END $$;

-- Jamais modifiés ni supprimés
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON journal       FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON message       FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON piece_jointe  FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON commande      FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON piece_offre   FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON reference_externe FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON validation    FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();

-- Fichier : seul le résultat de l'antivirus évolue
CREATE FUNCTION trg_fichier_fige() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE av text[] := ARRAY['statut_antivirus','moteur_antivirus','analyse_le','motif_rejet'];
BEGIN
  IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - av) <> (to_jsonb(OLD) - av) THEN
    PERFORM refuser('fichier non modifiable ; seul le résultat de l''antivirus évolue');
  END IF;
  IF utilisateur_courant() IS NOT NULL THEN
    PERFORM refuser('résultat antivirus : posé par le traitement automatique uniquement (R-DEV-10)');
  END IF;
  IF OLD.statut_antivirus <> 'EN_ATTENTE' THEN
    PERFORM refuser('résultat antivirus définitif (' || OLD.statut_antivirus || ') : déposer un nouveau fichier');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON fichier FOR EACH ROW EXECUTE FUNCTION trg_fichier_fige();

-- Jamais supprimés (les tables encore modifiables sous conditions)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['role','organisation','utilisateur','affectation','projet','package','composant',
                           'document','revision_document','document_composant','rfq','invitation','offre',
                           'valeur_extraite','note','decision','transition_offre','prix_normalise','type_piece',
                           'niveau_classification','type_package','type_composant','famille_document',
                           'statut_documentaire','devise','unite','caracteristique',
                           'alias_composant','valeur_offre','ecart','permission',
                           'travail','parametre','rfq_revision']
  LOOP
    EXECUTE format('CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.%I
                    FOR EACH ROW EXECUTE FUNCTION phoenix.trg_non_supprimable()', t);
  END LOOP;
END $$;
-- Suppression contrôlée seulement : critere (avant le verrou), panel, rfq_document,
-- piece_exigee et, depuis la v1.8, exigence (avant publication, avec un motif, E-106) ;
-- type_package_composant (ADM, référentiel de liens)
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
            WHERE i.inhparent = 'phoenix.journal'::regclass
  LOOP
    EXECUTE format('CREATE TRIGGER z_tronque BEFORE TRUNCATE ON phoenix.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION phoenix.trg_non_modifiable()', t);
  END LOOP;
END $$;
CREATE TRIGGER z_tronque BEFORE TRUNCATE ON journal FOR EACH STATEMENT EXECUTE FUNCTION trg_non_modifiable();

-- Journalisation automatique des écritures (avant / après en JSON)
-- v1.5 · Pseudonymisation (E-70, R-DEV-04) : les colonnes personnelles (nom, prénom,
-- e-mail) ne sont jamais recopiées dans le journal ; seul l'identifiant du compte y figure.
CREATE FUNCTION trg_journaliser() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE avant jsonb; apres jsonb; perso text[] := ARRAY['email','nom','prenom','email_invite','id_annuaire'];
BEGIN
  IF TG_OP <> 'INSERT' THEN avant := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN apres := to_jsonb(NEW); END IF;
  IF TG_TABLE_NAME IN ('utilisateur','invitation') THEN
    avant := avant - perso; apres := apres - perso;
  END IF;
  INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
  VALUES (utilisateur_courant(), projet_de_ligne(COALESCE(apres, avant)), TG_OP, TG_TABLE_NAME,
          COALESCE(apres, avant) ->> (TG_ARGV[0]),
          jsonb_strip_nulls(jsonb_build_object('avant', avant, 'apres', apres)));
  RETURN NULL;
END $$;
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('organisation','organisation_id'), ('utilisateur','utilisateur_id'), ('affectation','utilisateur_id'),
    ('projet','projet_id'), ('package','package_id'), ('composant','composant_id'), ('panel','fournisseur_id'),
    ('fichier','fichier_id'), ('document','document_id'), ('revision_document','revision_id'),
    ('document_composant','document_id'), ('rfq','rfq_id'), ('rfq_document','revision_id'),
    ('critere','critere_id'), ('invitation','invitation_id'), ('offre','offre_id'),
    ('version_offre','version_id'), ('valeur_extraite','valeur_id'), ('note','version_id'),
    ('decision','decision_id'), ('commande','commande_id'), ('message','message_id'),
    ('piece_jointe','message_id'), ('permission','action'), ('piece_exigee','type_piece'),
    ('piece_offre','fichier_id'), ('prix_normalise','version_id'),
    ('alias_composant','alias_id'), ('reference_externe','ref_id'), ('validation','validation_id'),
    ('exigence','exigence_id'), ('valeur_offre','valeur_id'), ('ecart','ecart_id'),
    ('niveau_classification','code'), ('type_package','code'), ('type_composant','code'),
    ('famille_document','code'), ('statut_documentaire','code'), ('devise','code'),
    ('unite','code'), ('caracteristique','code'), ('parametre','code'),
    ('type_package_composant','type_package'), ('rfq_revision','rfq_id')) AS v(tbl, cle)
  LOOP
    EXECUTE format('CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON phoenix.%I
                    FOR EACH ROW EXECUTE FUNCTION phoenix.trg_journaliser(%L)', t.tbl, t.cle);
  END LOOP;
END $$;

-- Lectures (R-DEV-03) ; v1.5 : le projet est passé par l'API, pour mesurer l'activité SAV
CREATE FUNCTION journaliser_lecture(p_action text, p_objet_type text, p_objet_id text, p_projet bigint DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO phoenix.journal (utilisateur_id, projet_id, action, objet_type, objet_id)
  VALUES (phoenix.utilisateur_courant(), p_projet, p_action, p_objet_type, p_objet_id)
$$;

-- =============================================================================
-- 10. VUES MÉTIER
-- =============================================================================

CREATE VIEW v_classement AS
WITH derniere AS (
  SELECT DISTINCT ON (v.offre_id) v.version_id, v.offre_id, v.numero, v.est_finale
    FROM version_offre v ORDER BY v.offre_id, v.numero DESC
), score AS (
  SELECT o.rfq_id, o.offre_id, org.nom AS fournisseur, o.statut, d.version_id, d.numero, d.est_finale,
         round(sum(n.note * c.poids), 2) AS score_sur_5,
         count(n.note) AS nb_notes,
         (SELECT count(*) FROM critere c2 WHERE c2.rfq_id = o.rfq_id) AS nb_criteres
    FROM offre o
    JOIN derniere d ON d.offre_id = o.offre_id
    JOIN organisation org ON org.organisation_id = o.fournisseur_id
    LEFT JOIN note n ON n.version_id = d.version_id
    LEFT JOIN critere c ON c.critere_id = n.critere_id
   WHERE o.statut <> 'NON_RETENUE'
   GROUP BY o.rfq_id, o.offre_id, org.nom, o.statut, d.version_id, d.numero, d.est_finale
)
SELECT s.*, (s.nb_notes = s.nb_criteres) AS notation_complete,
       CASE WHEN s.nb_notes = s.nb_criteres
            THEN rank() OVER (PARTITION BY s.rfq_id, (s.nb_notes = s.nb_criteres) ORDER BY s.score_sur_5 DESC)
       END AS rang
  FROM score s;

-- SAV (US-24, C-08) : tag → fournisseur, numéro et date de commande, sans montant
CREATE VIEW v_sav_composant AS
SELECT c.composant_id, c.tag, c.designation, c.nature, c.type_composant, pr.code_projet, pk.code_package,
       org.nom AS fournisseur, cmd.numero_commande, cmd.date_commande, c.reference
  FROM composant c
  JOIN package pk ON pk.package_id = c.package_id
  JOIN projet  pr ON pr.projet_id  = c.projet_id
  LEFT JOIN rfq r ON r.package_id = pk.package_id
  LEFT JOIN offre o ON o.rfq_id = r.rfq_id AND o.statut IN ('ATTRIBUEE','COMMANDEE')
  LEFT JOIN organisation org ON org.organisation_id = o.fournisseur_id
  LEFT JOIN commande cmd ON cmd.offre_id = o.offre_id;

CREATE VIEW v_sav_documents AS
SELECT dc.composant_id, d.document_id, d.reference, d.titre, d.famille, d.origine,
       rv.indice_revision, rv.fichier_id
  FROM document d
  JOIN document_composant dc ON dc.document_id = d.document_id
  JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
 WHERE d.statut_validation = 'VALIDE';

-- v1.4 · R-DEV-17 : de la référence et de l'indice de révision jusqu'à l'adresse du
-- fichier. Une ligne par révision ; l'API filtre sur projet_id + reference + indice
-- (ou en_vigueur), contrôle les droits, puis refuse si telechargeable est faux.
CREATE VIEW v_revision_fichier AS
SELECT d.projet_id, pr.code_projet, d.package_id, d.document_id, d.reference, d.titre, d.famille,
       d.classification, d.origine, d.statut_validation,
       rv.revision_id, rv.indice_revision, rv.statut_doc, rv.en_vigueur, rv.deposee_par, rv.deposee_le,
       f.fichier_id, f.nom_origine, f.type_mime, f.taille_octets, f.empreinte_sha256, f.chemin_stockage,
       f.statut_antivirus,
       (f.statut_antivirus = 'SAIN') AS telechargeable
  FROM document d
  JOIN projet pr ON pr.projet_id = d.projet_id
  JOIN revision_document rv ON rv.document_id = d.document_id
  JOIN fichier f ON f.fichier_id = rv.fichier_id;

-- v1.4 · Qualité : fichier enregistré mais jamais rattaché (dépôt interrompu entre
-- l'envoi au stockage et l'enregistrement, ou erreur de l'API). Contrôle quotidien :
-- au-delà d'une heure, alerte au pôle Dev ; le fichier n'est visible de personne.
CREATE VIEW v_fichier_orphelin AS
SELECT f.fichier_id, f.chemin_stockage, f.depose_par, f.depose_le, now() - f.depose_le AS depuis
  FROM fichier f
 WHERE NOT EXISTS (SELECT 1 FROM revision_document x WHERE x.fichier_id = f.fichier_id)
   AND NOT EXISTS (SELECT 1 FROM version_offre x     WHERE x.fichier_id = f.fichier_id)
   AND NOT EXISTS (SELECT 1 FROM piece_offre x       WHERE x.fichier_id = f.fichier_id)
   AND NOT EXISTS (SELECT 1 FROM commande x          WHERE x.fichier_id = f.fichier_id)
   AND NOT EXISTS (SELECT 1 FROM piece_jointe x      WHERE x.fichier_id = f.fichier_id);

-- v1.5 · E-78 · Date d'archivage = dernière date parmi installation, clôture et dernière activité
-- journalisée sur le projet (écriture ou consultation, SAV compris), plus le délai.
CREATE VIEW v_projet_archivable AS
SELECT p.projet_id, p.code_projet, p.date_installation, p.date_cloture, a.derniere_activite,
       (greatest(p.date_installation, p.date_cloture, a.derniere_activite::date)
        + make_interval(months => d.mois))::date AS archivable_le
  FROM projet p
  CROSS JOIN (SELECT valeur::integer AS mois FROM parametre WHERE code = 'ARCHIVAGE_DELAI_MOIS') d
  LEFT JOIN LATERAL (SELECT max(j.horodatage) AS derniere_activite FROM journal j WHERE j.projet_id = p.projet_id) a ON true
 WHERE p.statut = 'CLOTURE';

-- Complétude de la dernière version de chaque offre (signalée, jamais bloquante)
CREATE VIEW v_completude_offre AS
SELECT o.rfq_id, o.offre_id, org.nom AS fournisseur, v.version_id, v.numero,
       manques_version(v.version_id) AS manques,
       cardinality(manques_version(v.version_id)) = 0 AS complete
  FROM offre o
  JOIN organisation org ON org.organisation_id = o.fournisseur_id
  JOIN version_offre v ON v.version_id = derniere_version(o.offre_id);

-- Comparaison exigence ↔ valeur offerte, dernière version de chaque offre (P-04)
CREATE VIEW v_comparaison AS
WITH base AS (
  SELECT o.rfq_id, o.offre_id, org.nom AS fournisseur, v.version_id, v.numero, k.tag, e.exigence_id,
         e.caracteristique, e.operateur, e.valeur_texte AS exige_texte, e.valeur_min, e.valeur_max,
         e.unite AS unite_exigee, e.critique, vo.unite AS unite_offerte, vo.statut AS statut_validation,
         COALESCE(vo.valeur_validee_texte, vo.valeur_texte) AS offert_texte,
         COALESCE(vo.valeur_validee_num, vo.valeur_num)     AS offert_num
    FROM offre o
    JOIN organisation org ON org.organisation_id = o.fournisseur_id
    JOIN rfq ON rfq.rfq_id = o.rfq_id
    JOIN version_offre v ON v.version_id = derniere_version(o.offre_id)
    JOIN composant k ON k.package_id = rfq.package_id
    JOIN exigence e ON e.composant_id = k.composant_id AND e.actif
    LEFT JOIN valeur_offre vo ON vo.version_id = v.version_id AND vo.exigence_id = e.exigence_id
)
SELECT b.*,
  CASE
    WHEN b.offert_texte IS NULL AND b.offert_num IS NULL THEN 'NON_TROUVE'
    WHEN b.unite_offerte IS NOT NULL AND b.unite_offerte IS DISTINCT FROM b.unite_exigee THEN 'A_VERIFIER'
    WHEN b.operateur = 'EGAL' AND b.exige_texte IS NOT NULL THEN
         CASE WHEN upper(trim(b.offert_texte)) = upper(trim(b.exige_texte)) THEN 'CONFORME' ELSE 'NON_CONFORME' END
    WHEN b.offert_num IS NULL THEN 'A_VERIFIER'
    WHEN (b.operateur = 'EGAL'  AND b.offert_num = b.valeur_min)
      OR (b.operateur = 'MIN'   AND b.offert_num >= b.valeur_min)
      OR (b.operateur = 'MAX'   AND b.offert_num <= b.valeur_max)
      OR (b.operateur = 'PLAGE' AND b.offert_num BETWEEN b.valeur_min AND b.valeur_max) THEN 'CONFORME'
    ELSE 'NON_CONFORME'
  END AS conformite
FROM base b;

-- D4 · Qualité des données extraites (mesure directe du seuil de fiabilité de 80 %)
CREATE VIEW v_qualite_extraction AS
SELECT o.rfq_id,
       count(*) AS nb_valeurs,
       round(100.0 * count(*) FILTER (WHERE NOT ve.trouve) / count(*), 1)            AS pct_non_trouve,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'VALIDEE') / count(*), 1)    AS pct_valide_tel_quel,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'CORRIGEE') / count(*), 1)   AS pct_corrige,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'A_VALIDER') / count(*), 1)  AS pct_a_valider
  FROM valeur_extraite ve
  JOIN version_offre v USING (version_id)
  JOIN offre o USING (offre_id)
 GROUP BY o.rfq_id;

-- KPI 1 · Durée entre la publication et l'attribution d'une RFQ (jours)
CREATE VIEW v_kpi_duree_rfq AS
SELECT r.rfq_id, r.numero_rfq, r.publiee_le, d.validee_pm_le AS attribuee_le,
       round(extract(epoch FROM d.validee_pm_le - r.publiee_le) / 86400, 1) AS jours
  FROM rfq r
  LEFT JOIN decision d ON d.rfq_id = r.rfq_id AND d.type_decision = 'ATTRIBUTION' AND d.statut = 'VALIDEE';
-- KPI 2 · Nombre de RFQ par statut
CREATE VIEW v_kpi_rfq_par_statut AS
SELECT statut, count(*) AS nb_rfq FROM rfq GROUP BY statut;
-- KPI 3 · Taux de réponse des fournisseurs (offres reçues / fournisseurs invités)
CREATE VIEW v_kpi_taux_reponse AS
SELECT r.rfq_id, r.numero_rfq,
       (SELECT count(DISTINCT fournisseur_id) FROM invitation i WHERE i.rfq_id = r.rfq_id) AS invites,
       (SELECT count(*) FROM offre o WHERE o.rfq_id = r.rfq_id) AS offres,
       round(100.0 * (SELECT count(*) FROM offre o WHERE o.rfq_id = r.rfq_id)
             / NULLIF((SELECT count(DISTINCT fournisseur_id) FROM invitation i WHERE i.rfq_id = r.rfq_id), 0), 1) AS pct_reponse
  FROM rfq r;
-- KPI 4 · Nombre de révisions par offre
CREATE VIEW v_kpi_revisions AS
SELECT o.rfq_id, o.offre_id, org.nom AS fournisseur, count(v.version_id) - 1 AS nb_revisions
  FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id
  JOIN version_offre v USING (offre_id)
 GROUP BY o.rfq_id, o.offre_id, org.nom;
-- KPI 5 · Écart entre le prix normalisé retenu et le budget du package
CREATE VIEW v_kpi_ecart_budget AS
SELECT pk.package_id, pk.code_package, pk.budget_min_eur, pk.budget_max_eur, pn.montant_eur AS prix_normalise_retenu,
       CASE WHEN pn.montant_eur > pk.budget_max_eur THEN 'AU-DESSUS'
            WHEN pn.montant_eur < pk.budget_min_eur THEN 'EN-DESSOUS' ELSE 'DANS LA FOURCHETTE' END AS position_budget
  FROM package pk
  JOIN rfq r ON r.package_id = pk.package_id
  JOIN offre o ON o.rfq_id = r.rfq_id AND o.statut IN ('ATTRIBUEE','COMMANDEE')
  JOIN prix_normalise pn ON pn.version_id = derniere_version(o.offre_id);
-- KPI 6 · Qualité des données : v_qualite_extraction (ci-dessus) et v_completude_offre

-- =============================================================================
-- 10 bis. RECHERCHE UNIVERSELLE D'UN COMPOSANT · v1.6 · E-85 · US-24, US-28, P-03
-- =============================================================================
-- Un même composant porte plusieurs écritures selon qui l'a nommé : convention maîtresse
-- du projet (composant.tag), tag MARSA (alias CLIENT), tag Orvaine (ORVAINE), tag de l'EPC,
-- référence du fournisseur, ancien tag (HISTORIQUE), numéro de série (SERIE). Il est aussi
-- relié aux documents qui le décrivent (référence Orvaine et références externes) et à la
-- commande de son package. Quelle que soit l'écriture tapée, la recherche ramène le
-- composant ; la fiche affiche ensuite tout ce qui lui est lié (v_sav_composant,
-- v_sav_documents, v_composant_identifiants).
--
-- Ordre des résultats : correspondances exactes d'abord, puis partielles ; à égalité,
-- tag, alias, document, commande, désignation. Une ligne par composant (la meilleure
-- correspondance). Seuls les projets où le compte connecté est affecté (ING, PM, SAV)
-- sont parcourus : un fournisseur ou un administrateur n'obtient rien. Chaque recherche
-- est journalisée (US-24) ; l'ouverture de la fiche l'est aussi, par l'API (R-DEV-03).
CREATE FUNCTION rechercher_composant(p_texte text, p_limite integer DEFAULT 50)
RETURNS TABLE (composant_id bigint, projet_id bigint, code_projet text, code_package text, tag text,
               designation text, trouve_par text, valeur_trouvee text, exact boolean, reference text)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE
  q   text   := phoenix.normaliser_code(p_texte);
  uid bigint := phoenix.utilisateur_courant();
BEGIN
  IF uid IS NULL OR length(q) < 2 THEN
    RETURN;                                    -- aucun compte connecté ou saisie trop courte
  END IF;
  PERFORM phoenix.journaliser_lecture('RECHERCHE', 'composant', left(trim(p_texte), 100));
  RETURN QUERY
  WITH mes_projets AS (
    SELECT a.projet_id FROM phoenix.affectation a JOIN phoenix.utilisateur u USING (utilisateur_id)
     WHERE a.utilisateur_id = uid AND a.actif AND u.actif
  ), source AS (                              -- formes normalisées stockées : rien n'est recalculé
    SELECT c.composant_id, 'REFERENCE PHOENIX'::text AS par, c.reference AS valeur, c.reference_norm AS n, 1 AS prio
      FROM phoenix.composant c
    UNION ALL
    SELECT c.composant_id, 'TAG', c.tag, c.tag_norm, 1
      FROM phoenix.composant c WHERE c.tag IS NOT NULL
    UNION ALL
    SELECT a.composant_id, 'ALIAS ' || a.type_alias, a.valeur, a.valeur_norm, 2
      FROM phoenix.alias_composant a WHERE a.actif
    UNION ALL
    SELECT dc.composant_id, 'DOCUMENT', d.reference, d.reference_norm, 3
      FROM phoenix.document d JOIN phoenix.document_composant dc ON dc.document_id = d.document_id
    UNION ALL
    SELECT dc.composant_id, 'REFERENCE ' || re.type_reference, re.valeur, re.valeur_norm, 3
      FROM phoenix.reference_externe re JOIN phoenix.document_composant dc ON dc.document_id = re.document_id
    UNION ALL
    SELECT c.composant_id, 'COMMANDE', cmd.numero_commande, cmd.numero_norm, 4
      FROM phoenix.commande cmd
      JOIN phoenix.offre o     ON o.offre_id = cmd.offre_id
      JOIN phoenix.rfq r       ON r.rfq_id = o.rfq_id
      JOIN phoenix.composant c ON c.package_id = r.package_id
    UNION ALL
    SELECT c.composant_id, 'DESIGNATION', c.designation, c.designation_norm, 5
      FROM phoenix.composant c
  ), trouve AS (
    SELECT s.composant_id, s.par, s.valeur, s.prio, s.n = q AS ex
      FROM source s
     WHERE s.n = q OR (length(q) >= 3 AND strpos(s.n, q) > 0)
  ), meilleur AS (
    SELECT DISTINCT ON (t.composant_id) t.*
      FROM trouve t ORDER BY t.composant_id, t.ex DESC, t.prio, t.valeur
  )
  SELECT c.composant_id, c.projet_id, pr.code_projet, pk.code_package, c.tag, c.designation,
         m.par, m.valeur, m.ex, c.reference
    FROM meilleur m
    JOIN phoenix.composant c ON c.composant_id = m.composant_id
    JOIN phoenix.projet pr   ON pr.projet_id = c.projet_id
    JOIN phoenix.package pk  ON pk.package_id = c.package_id
   WHERE c.projet_id IN (SELECT mp.projet_id FROM mes_projets mp)
   ORDER BY m.ex DESC, m.prio, c.reference
   LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 50), 200));
END $$;

-- Toutes les écritures d'un composant, pour sa fiche : le tag de la convention maîtresse,
-- puis chaque alias actif avec son type et son statut (à contrôler, validé).
CREATE VIEW v_composant_identifiants AS
SELECT c.composant_id, c.projet_id, 'REFERENCE PHOENIX' AS type_identifiant, c.reference AS valeur, 'VALIDE' AS statut
  FROM composant c
UNION ALL
SELECT c.composant_id, c.projet_id, 'TAG', c.tag, 'VALIDE'
  FROM composant c WHERE c.tag IS NOT NULL
UNION ALL
SELECT a.composant_id, a.projet_id, a.type_alias, a.valeur, a.statut
  FROM alias_composant a WHERE a.actif;

-- Avancement d'un projet (A7) : part des packages commandés ou clôturés. Calculé, jamais
-- saisi : l'écran et l'API affichent le même chiffre.
CREATE VIEW v_projet_avancement AS
SELECT pr.projet_id, pr.code_projet, pr.statut,
       count(pk.package_id) AS nb_packages,
       count(pk.package_id) FILTER (WHERE pk.statut IN ('COMMANDE','CLOTURE')) AS nb_packages_commandes,
       CASE WHEN count(pk.package_id) = 0 THEN 0
            ELSE round(100.0 * count(pk.package_id) FILTER (WHERE pk.statut IN ('COMMANDE','CLOTURE'))
                       / count(pk.package_id))::int END AS avancement_pct
  FROM projet pr LEFT JOIN package pk ON pk.projet_id = pr.projet_id
 GROUP BY pr.projet_id, pr.code_projet, pr.statut;


-- =============================================================================
-- 11. DICTIONNAIRE
-- =============================================================================
COMMENT ON TABLE role               IS 'Rôles comme données (D-09) : ING, PM, SAV, ADM, FOU';
COMMENT ON TABLE permission         IS 'Droits par rôle, chargés depuis la matrice RBAC du pôle Cyber';
COMMENT ON TABLE organisation       IS 'Orvaine, fournisseurs, client final, EPC. US-01, US-04';
COMMENT ON TABLE utilisateur        IS 'Compte nominatif ; role_defaut = groupe RBAC. US-07, US-25';
COMMENT ON TABLE affectation        IS 'Rôle effectif (ING, PM, SAV) d''une personne sur un projet. D-12, C-07';
COMMENT ON TABLE projet             IS 'Contrat (ex. ORV-2026-CW200) ; le créateur en devient le PM ; clôture et archivage (E-78). US-01';
COMMENT ON TABLE package            IS 'Package (ex. MOT-01) : budget, panel, RFQ. US-01, US-04';
COMMENT ON TABLE composant          IS 'Une ligne par tag physique ; nature équipement, composant ou instrument. US-02, US-24, C-01, C-02';
COMMENT ON TABLE panel              IS 'Fournisseurs pressentis pour un package. US-04';
COMMENT ON TABLE fichier            IS 'Fichier physique, empreinte SHA-256, quarantaine EN_ATTENTE / SAIN / REJETE ; chemin selon la convention v1.4 (E-79)';
COMMENT ON COLUMN fichier.chemin_stockage IS 'Adresse dans le conteneur, calculée par les fonctions chemin_* ; nom physique = empreinte SHA-256';
COMMENT ON TABLE document           IS 'Document logique ; 4 niveaux de classification (P-05). US-03, US-22, US-23';
COMMENT ON TABLE revision_document  IS 'Révisions conservées, une seule en vigueur, statut documentaire. US-03';
COMMENT ON TABLE document_composant IS 'Lien document ↔ composants. US-03';
COMMENT ON TABLE rfq                IS 'Demande de prix du package. US-05, US-06';
COMMENT ON TABLE rfq_revision       IS 'Indices publiés d''une RFQ révisée : motif, date limite, auteur (E-104, v1.9)';
COMMENT ON VIEW  v_dossier_rfq_publie IS 'Dossier RFQ tel que publié aux fournisseurs (sans la révision en préparation, E-104)';
COMMENT ON VIEW  v_piece_exigee_publiee IS 'Pièces demandées publiées (sans la révision en préparation, E-104)';
COMMENT ON TABLE rfq_document       IS 'Dossier RFQ : révisions en vigueur visibles des fournisseurs. US-05, US-08';
COMMENT ON TABLE critere            IS 'Grille pondérée (modèle ORV-BID), poids du PM. US-05, US-16';
COMMENT ON TABLE invitation         IS 'Fournisseur consulté, compte activé. US-06, US-07';
COMMENT ON TABLE offre              IS 'Une offre par fournisseur et par RFQ ; statut à transitions contrôlées. US-10, US-21';
COMMENT ON TABLE transition_offre   IS 'Transitions de statut d''offre autorisées (E-15)';
COMMENT ON TABLE version_offre      IS 'V0, révisions, version finale ; PDF d''origine. US-10, US-12, US-14, US-18';
COMMENT ON TABLE valeur_extraite    IS 'Extraction Python sans IA, validée par l''ING. US-11';
COMMENT ON TABLE note               IS 'Note 0 à 5 par critère et version, par l''ING. US-16';
COMMENT ON TABLE decision           IS 'Présélection puis attribution, validations imposées par la base. US-17, US-19';
COMMENT ON TABLE commande           IS 'Commande enregistrée, non modifiable. US-20, US-21';
COMMENT ON TABLE message            IS 'Messagerie : général, privé, interne. US-09, US-13 à US-15';
COMMENT ON TABLE piece_jointe       IS 'Pièce jointe d''un message. US-13';
COMMENT ON TABLE journal            IS 'Trace complète et non modifiable de toute écriture, découpée par année, pseudonymisée (E-70). D-26';
COMMENT ON TABLE type_piece         IS 'Types de pièces du dossier RFQ (envoyées) et du dossier d''offre (demandées)';
COMMENT ON TABLE piece_exigee       IS 'Liste des pièces d''une RFQ, dans les deux sens ; contrôle de complétude';
COMMENT ON TABLE piece_offre        IS 'Pièces typées d''une version d''offre (datasheet remplie, ITP annoté, GA…)';
COMMENT ON TABLE prix_normalise     IS 'Prix normalisé par version d''offre, saisi par l''ING avec justification (D1)';
COMMENT ON TABLE niveau_classification IS 'Liste contrôlée : 4 niveaux Orvaine SEC-CLASS-001 (P-05), avec leur rang';
COMMENT ON TABLE type_package       IS 'Liste contrôlée : FAN, MOT, GBX, VLV, PMP, INST (D-20, DV-02)';
COMMENT ON TABLE type_composant     IS 'Liste contrôlée : types de composant et leur nature';
COMMENT ON TABLE type_package_composant IS 'Types de composant admis par type de package (E-111, v1.8) ; géré par l''ADM';
COMMENT ON TABLE famille_document   IS 'Liste contrôlée : familles de documents (DV-03)';
COMMENT ON TABLE statut_documentaire IS 'Liste contrôlée : DFT, IFE, IFA, IFC, FIN, SUP';
COMMENT ON TABLE devise             IS 'Liste contrôlée : devises ISO 4217';
COMMENT ON TABLE unite              IS 'Liste contrôlée : unités et grandeurs';
COMMENT ON TABLE caracteristique    IS 'Liste contrôlée : lignes de datasheet (type de valeur, unité)';
COMMENT ON TABLE alias_composant    IS 'Autres écritures du tag d''un composant (client, EPC, Orvaine, fournisseur, ancien tag, numéro de série) ; une écriture normalisée = un composant (P-03, C-04, E-85)';
COMMENT ON TABLE reference_externe  IS 'Références client, EPC, fournisseur ou historiques d''un document (D-25)';
COMMENT ON TABLE validation         IS 'Auteur, vérification, approbation d''une révision, trois personnes (DV-05, C-09)';
COMMENT ON TABLE exigence           IS 'Valeur exigée par caractéristique et composant ; figée à la publication (P-04) ; supprimable avant, avec motif (E-106)';
COMMENT ON TABLE valeur_offre       IS 'Valeur offerte par version d''offre et exigence, validée par l''ING (P-04)';
COMMENT ON TABLE ecart              IS 'Écart à la RFQ, envoyé en canal privé, remplace l''offre commentée (E-36)';
COMMENT ON VIEW  v_comparaison      IS 'Conformité exigence ↔ valeur offerte, dernière version de chaque offre';
COMMENT ON VIEW  v_completude_offre IS 'Pièces et informations obligatoires manquantes ; offre signalée, jamais bloquée';
COMMENT ON VIEW  v_qualite_extraction IS 'D4 : taux de non trouvé, validé tel quel, corrigé (seuil 80 %)';
COMMENT ON VIEW  v_classement       IS 'Score pondéré et top 3. US-16, US-18';
COMMENT ON VIEW  v_sav_composant    IS 'Recherche SAV par tag, sans montant. US-24, C-08';
COMMENT ON VIEW  v_sav_documents    IS 'Documents validés uniquement. US-23, US-24';
COMMENT ON VIEW  v_revision_fichier IS 'Référence + indice → adresse, empreinte et statut antivirus du fichier (R-DEV-17)';
COMMENT ON TABLE travail            IS 'File de travaux : antivirus, extraction, import, verrouillage d''archive (E-68, R-DEV-09)';
COMMENT ON TABLE parametre          IS 'Paramètres gérés par l''ADM (délai d''archivage)';
COMMENT ON VIEW  v_projet_archivable IS 'Projets clôturés et date à partir de laquelle ils s''archivent (E-78)';
COMMENT ON VIEW  v_travail_suivi    IS 'Supervision de la file de travaux : nombre par type et statut, plus ancien en attente';
COMMENT ON VIEW  v_fichier_orphelin IS 'Fichiers enregistrés jamais rattachés : contrôle qualité quotidien (v1.4)';
COMMENT ON FUNCTION chemin_revision(bigint, text, text, text) IS 'Adresse d''une révision de document (E-79)';
COMMENT ON FUNCTION chemin_offre(bigint, integer, text, text) IS 'Adresse d''un fichier de version d''offre (E-79)';
COMMENT ON FUNCTION chemin_commande(bigint, text, text, text) IS 'Adresse du bon de commande (E-79)';
COMMENT ON FUNCTION chemin_piece_jointe(bigint, text, text) IS 'Adresse d''une pièce jointe de message (E-79)';
COMMENT ON FUNCTION normaliser_code(text) IS 'Forme de comparaison d''un code : majuscules, sans accent, lettres et chiffres (E-85)';
COMMENT ON FUNCTION rechercher_composant(text, integer) IS 'Recherche universelle : référence Phoenix, tag, alias, série, document, commande, désignation ; droits du compte, journalisée (E-85, E-97, US-24)';
COMMENT ON VIEW  v_composant_identifiants IS 'Toutes les écritures d''un composant : tag et alias actifs (fiche composant, SAV)';
COMMENT ON VIEW  v_projet_avancement IS 'Avancement calculé : packages commandés ou clôturés / packages du projet (A7)';
COMMENT ON TABLE compteur_reference IS 'Derniers numéros attribués par portée, pour les identifiants générés (E-97)';
COMMENT ON COLUMN composant.reference IS 'Identifiant lisible généré par Phoenix, jamais modifié (E-97, DV-02)';
COMMENT ON COLUMN composant.tag IS 'Écriture de la convention maîtresse du projet, facultative à la création (E-98)';
COMMENT ON COLUMN rfq.poids_verrouilles_le IS 'Posé par Phoenix à la première note (E-99, v1.7 ; au premier dépôt jusqu''en v1.6)';
COMMENT ON COLUMN piece_exigee.phase IS 'Quand le fournisseur doit fournir la pièce ; seules les pièces OFFRE rendent une offre incomplète (E-100)';
COMMENT ON COLUMN utilisateur.id_annuaire IS 'Identifiant du compte dans son annuaire (Entra « oid ») ; rapprochement prioritaire sur l''e-mail';

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.12 (07/11/2026), script unique Phoenix_BDD_v1.12.sql';

-- =============================================================================
-- ROLES ET DROITS SQL (ex-Phoenix_Comptes_v1.2, E-69, E-120)
-- Quatre rôles de groupe, sans connexion directe (NOLOGIN). Les comptes de connexion
-- réels en sont membres ; leur authentification (mot de passe dans le coffre Key Vault ou
-- identité managée Entra) est fixée par le pôle Cloud (question Cloud 21).
--   phoenix_migration  : propriétaire du schéma ; exécute les scripts Phoenix_BDD_vX.Y
--                        au déploiement, seul compte autorisé à créer ou modifier une table.
--   phoenix_api        : API NestJS. Lit et écrit les données métier ; ne crée aucune table,
--                        ne pose aucun résultat antivirus, ne termine aucun travail.
--   phoenix_traitement : services automatiques (extraction Python, antivirus, tâches
--                        planifiées). Lit tout ; écrit seulement les valeurs extraites, le
--                        résultat antivirus, l'état des travaux et l'archivage.
--   phoenix_lecture    : diagnostic par l'IT d’Orvaine (DBeaver), lecture seule, comptes
--                        nominatifs. Les données confidentielles restent visibles : accès
--                        à accorder au cas par cas et à tracer (question Cyber 14).
-- =============================================================================
RESET ROLE;   -- l'administrateur reprend la main : lui seul peut créer des rôles

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['phoenix_migration','phoenix_api','phoenix_traitement','phoenix_lecture'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
  END LOOP;
END $$;

-- 1. Schéma : personne ne crée d'objet, sauf le propriétaire (compte de migration)
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA phoenix FROM PUBLIC;
GRANT USAGE ON SCHEMA phoenix TO phoenix_api, phoenix_traitement, phoenix_lecture;
GRANT ALL ON SCHEMA phoenix TO phoenix_migration;

-- Remise à zéro des droits sur les objets existants (script rejouable)
REVOKE ALL ON ALL TABLES    IN SCHEMA phoenix FROM PUBLIC, phoenix_api, phoenix_traitement, phoenix_lecture;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA phoenix FROM PUBLIC, phoenix_api, phoenix_traitement, phoenix_lecture;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA phoenix FROM PUBLIC, phoenix_api, phoenix_traitement, phoenix_lecture;

-- 2. API : lecture et écriture des données métier
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA phoenix TO phoenix_api;
-- Les seules suppressions prévues par les règles métier (avant publication ou avant verrou)
GRANT DELETE ON phoenix.panel, phoenix.rfq_document, phoenix.critere, phoenix.piece_exigee, phoenix.exigence,
  phoenix.type_package_composant TO phoenix_api;
-- Le fichier ne change jamais côté API ; le journal et les travaux sont créés par la base
-- (déclencheurs exécutés dans la session de l'API), jamais modifiés par elle
REVOKE UPDATE ON phoenix.fichier, phoenix.journal, phoenix.travail FROM phoenix_api;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA phoenix TO phoenix_api;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA phoenix TO phoenix_api;
REVOKE EXECUTE ON FUNCTION phoenix.resultat_antivirus(bigint, boolean, text, text),
                           phoenix.prendre_travail(text, text),
                           phoenix.terminer_travail(bigint, boolean, text),
                           phoenix.relancer_travaux_bloques(integer),
                           phoenix.archiver_projets(date) FROM phoenix_api;

-- 3. Traitements automatiques
GRANT SELECT ON ALL TABLES IN SCHEMA phoenix TO phoenix_traitement;
GRANT INSERT ON phoenix.valeur_extraite, phoenix.valeur_offre, phoenix.exigence,
                phoenix.travail, phoenix.journal TO phoenix_traitement;
GRANT UPDATE (statut_antivirus, moteur_antivirus, analyse_le, motif_rejet) ON phoenix.fichier TO phoenix_traitement;
GRANT UPDATE (statut, nb_essais, executant, pris_le, termine_le, message) ON phoenix.travail TO phoenix_traitement;
GRANT UPDATE (statut, archive_le) ON phoenix.projet TO phoenix_traitement;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA phoenix TO phoenix_traitement;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA phoenix TO phoenix_traitement;

-- Partitions annuelles du journal : on n'y écrit que par la table mère (droit de la mère)
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
            WHERE i.inhparent = 'phoenix.journal'::regclass LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON phoenix.%I FROM phoenix_api, phoenix_traitement', t);
  END LOOP;
END $$;

-- 4. Lecture seule (diagnostic)
GRANT SELECT ON ALL TABLES IN SCHEMA phoenix TO phoenix_lecture;
GRANT EXECUTE ON FUNCTION phoenix.trouver_composant(text), phoenix.manques_version(bigint),
                          phoenix.derniere_version(bigint) TO phoenix_lecture;

-- 4 bis. Chemin de recherche pour toutes les connexions à cette base (v1.1)
-- Pris en compte à la connexion suivante. Un réglage sur les rôles de groupe ne suffirait
-- pas : PostgreSQL ne le transmet pas aux comptes de connexion qui en sont membres.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET search_path = phoenix, public', current_database());
END $$;

-- 5. Objets des versions suivantes : aucun droit par défaut pour PUBLIC
ALTER DEFAULT PRIVILEGES FOR ROLE phoenix_migration IN SCHEMA phoenix REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 6. Comptes de connexion (exemple, à créer par le pôle Cloud avec son mode d'authentification)
-- CREATE ROLE phx_api_prod      LOGIN IN ROLE phoenix_api;          -- API NestJS (2 instances)
-- CREATE ROLE phx_traitement    LOGIN IN ROLE phoenix_traitement;   -- service Python, antivirus, planificateur
-- CREATE ROLE phx_deploiement   LOGIN IN ROLE phoenix_migration;    -- pipeline de déploiement uniquement
-- CREATE ROLE prenom_nom_it     LOGIN IN ROLE phoenix_lecture;      -- un compte nominatif par personne

-- =============================================================================
-- MATRICE DES DROITS, TABLE PERMISSION (ex-Phoenix_Droits_v1.2, 69 droits)
-- v1.2 (05/11) : une ligne ajoutée, 69 droits.
--     PM       AFFECTATION_GERER    le PM affecte et retire les ING et SAV de son projet
--                                   (E-109, réunion du 04/11, A1) ; la base limite ce droit
--                                   à son projet, aux rôles ING et SAV, jamais à lui-même.
--   [À SIGNALER] au pôle Cyber (Samy) : nouvelle ligne de la matrice, Questions_Poles v3.19.
-- v1.1 (03/11) :
-- Source : Phoenix_Droits_v1.0.sql (matrice du 20/10), validée par le pôle Cyber le 03/11
-- comme base de la v1.1 avec 7 corrections (Phoenix_Questions_Poles_v3.12, Cyber 7) :
--   Retirées (5 lignes) :
--     ADM      COMPTE_FOU_INVITER   l'ADM n'a aucun accès métier
--     ING, PM  ENVOI_IA_EXTERNE     pas d'IA en V1 (D-02)
--     ING, PM  OFFRE_DEPOSER        un dépôt interne masquerait l'auteur réel de l'offre ;
--                                   seul le fournisseur dépose (repli V-12 non validé)
--   Ajoutées en v1.1 (6 lignes) :
--     ING, PM  DATASHEET_VALIDER    jusqu'à SECRET (US-29) : validation d'une datasheet
--     ADM      COMPTE_ANONYMISER    anonymisation RGPD d'un compte (US-34)
--     PM       PROJET_CLOTURER      clôture, réouverture et reprise d'un projet (US-33)
--     ING, PM  DEROGATION_ACCORDER  retenir une offre incomplète avec dérogation écrite (US-19)
--   [HYPOTHÈSE] Pôle Cyber muet sur le niveau de DEROGATION_ACCORDER : aucun plafond
--   (comme PRESELECTION_VALIDER et ATTRIBUTION_VALIDER) ; la dérogation porte sur l'offre,
--   déjà lisible au niveau du projet. À confirmer avec le pôle Cyber.
-- Principes conservés : le FOU ne dépasse jamais CONFIDENTIAL ; le SAV lit par les vues
-- v_sav_* ; la base garde les règles métier, l'API lit cette table pour autoriser tôt.
-- Point ouvert (analyse d'écarts, contradiction 8) : le PM est plafonné à CONFIDENTIAL sur
-- la plupart des actions ; sur un projet SECRET, il ne peut ni gérer les composants ni
-- déposer de document. Non tranché par le pôle Cyber le 03/11 : matrice inchangée sur ce point.
--
-- Rejouable : sur une base neuve, charge la matrice ; sur une base qui a la v1.0 ou la v1.1,
-- ajoute les nouvelles lignes, met à jour les niveaux et retire les 5 lignes supprimées.
-- La table permission est protégée contre la suppression (z_non_supprimable) : la garde est
-- levée le temps du retrait, par le compte propriétaire du schéma, puis remise. Le journal
-- garde la trace de chaque retrait.
-- Exécution (compte de migration) : psql -v ON_ERROR_STOP=1 -f Phoenix_Droits_v1.2.sql
-- Après exécution : redémarrer l'API (elle charge la matrice au démarrage).
-- =============================================================================
\set ON_ERROR_STOP 1
-- =============================================================================

INSERT INTO permission (role_code, action, niveau_max) VALUES
  ('ADM','COMPTE_INTERNE_GERER',NULL),
  ('ING','COMPTE_FOU_INVITER',NULL),
  ('PM','COMPTE_FOU_INVITER',NULL),
  ('ADM','AFFECTATION_GERER',NULL),
  ('PM','AFFECTATION_GERER',NULL),
  ('ADM','REFERENCE_GERER',NULL),
  ('PM','JOURNAL_CONSULTER',NULL),
  ('ADM','JOURNAL_CONSULTER',NULL),
  ('PM','PROJET_CREER',NULL),
  ('PM','PACKAGE_GERER',NULL),
  ('ING','COMPOSANT_GERER','SECRET'),
  ('PM','COMPOSANT_GERER','CONFIDENTIAL'),
  ('ING','DOCUMENT_DEPOSER','SECRET'),
  ('PM','DOCUMENT_DEPOSER','CONFIDENTIAL'),
  ('ING','DOCUMENT_LIRE','SECRET'),
  ('PM','DOCUMENT_LIRE','CONFIDENTIAL'),
  ('SAV','DOCUMENT_LIRE','CONFIDENTIAL'),
  ('FOU','DOCUMENT_LIRE','CONFIDENTIAL'),
  ('ING','EXPORT_PACKAGE','SECRET'),
  ('PM','EXPORT_PACKAGE','CONFIDENTIAL'),
  ('ING','DOC_FINAL_DEPOSER','SECRET'),
  ('PM','DOC_FINAL_DEPOSER','CONFIDENTIAL'),
  ('FOU','DOC_FINAL_DEPOSER','CONFIDENTIAL'),
  ('ING','DOC_FINAL_VALIDER','SECRET'),
  ('PM','PANEL_GERER',NULL),
  ('ING','RFQ_CONSTITUER','SECRET'),
  ('PM','RFQ_CONSTITUER','CONFIDENTIAL'),
  ('PM','POIDS_FIXER',NULL),
  ('ING','RFQ_PUBLIER','SECRET'),
  ('PM','RFQ_PUBLIER','CONFIDENTIAL'),
  ('ING','RFQ_CONSULTER','SECRET'),
  ('PM','RFQ_CONSULTER','CONFIDENTIAL'),
  ('FOU','RFQ_CONSULTER','CONFIDENTIAL'),
  ('FOU','OFFRE_DEPOSER','CONFIDENTIAL'),
  ('ING','OFFRE_LIRE','SECRET'),
  ('PM','OFFRE_LIRE','CONFIDENTIAL'),
  ('FOU','OFFRE_LIRE','CONFIDENTIAL'),
  ('ING','OFFRE_STATUT',NULL),
  ('PM','OFFRE_STATUT',NULL),
  ('ING','EXTRACTION_VALIDER','SECRET'),
  ('ING','PRIX_NORMALISE','SECRET'),
  ('ING','NOTER','SECRET'),
  ('ING','CLASSEMENT_LIRE','SECRET'),
  ('PM','CLASSEMENT_LIRE','CONFIDENTIAL'),
  ('ING','PRESELECTION_PROPOSER','SECRET'),
  ('PM','PRESELECTION_VALIDER',NULL),
  ('ING','ATTRIBUTION_PROPOSER','SECRET'),
  ('PM','ATTRIBUTION_VALIDER',NULL),
  ('PM','COMMANDE_ENREGISTRER',NULL),
  ('ING','COMMANDE_LIRE','SECRET'),
  ('PM','COMMANDE_LIRE','CONFIDENTIAL'),
  ('SAV','COMMANDE_LIRE','CONFIDENTIAL'),
  ('FOU','COMMANDE_LIRE','CONFIDENTIAL'),
  ('ING','MSG_GENERAL',NULL),
  ('PM','MSG_GENERAL',NULL),
  ('ING','MSG_PRIVE',NULL),
  ('PM','MSG_PRIVE',NULL),
  ('FOU','MSG_PRIVE',NULL),
  ('ING','MSG_INTERNE',NULL),
  ('PM','MSG_INTERNE',NULL),
  ('ING','SAV_CONSULTER','SECRET'),
  ('PM','SAV_CONSULTER','CONFIDENTIAL'),
  ('SAV','SAV_CONSULTER','CONFIDENTIAL'),
  ('ING','DATASHEET_VALIDER','SECRET'),
  ('PM','DATASHEET_VALIDER','SECRET'),
  ('ADM','COMPTE_ANONYMISER',NULL),
  ('PM','PROJET_CLOTURER',NULL),
  ('ING','DEROGATION_ACCORDER',NULL),
  ('PM','DEROGATION_ACCORDER',NULL)
ON CONFLICT (role_code, action) DO UPDATE SET niveau_max = EXCLUDED.niveau_max
  WHERE permission.niveau_max IS DISTINCT FROM EXCLUDED.niveau_max;

ALTER TABLE permission DISABLE TRIGGER z_non_supprimable;
DELETE FROM permission WHERE (role_code, action) IN (
  ('ADM','COMPTE_FOU_INVITER'), ('ING','ENVOI_IA_EXTERNE'), ('PM','ENVOI_IA_EXTERNE'),
  ('ING','OFFRE_DEPOSER'), ('PM','OFFRE_DEPOSER'));
ALTER TABLE permission ENABLE TRIGGER z_non_supprimable;

-- Contrôle : 69 droits attendus (67 de la v1.0 − 5 + 6, puis + 1 en v1.2)
DO $$ BEGIN
  IF (SELECT count(*) FROM permission) <> 69 THEN
    RAISE EXCEPTION 'PHOENIX : matrice des droits incomplète (% lignes au lieu de 69)', (SELECT count(*) FROM permission);
  END IF;
END $$;

COMMIT;
