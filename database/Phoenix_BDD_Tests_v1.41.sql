-- =============================================================================
-- PROJET PHOENIX · Tests des règles de la base MVP V1 · version 1.25 · PostgreSQL 16
-- Fichier : Phoenix_BDD_Tests_v1.41.sql · 05/12/2026 (v1.41 : exigences proposées par l'IA depuis une datasheet PDF, partie 4 : jamais créées par une personne, toujours avec la phrase lue et sa page, projet CONFIDENTIAL accepté en UE (E-184), phrase figée, RFQ non publiable avant vérification, vérification posée par la base une seule fois, E-172 · v1.40 : modifier Word et Excel dans Phoenix, R-07, E-182, dernière partie : périmètre, éditeur choisi selon la classification, une session par document, dépôt et classification bloqués pendant la session, figer, abandonner avec motif, lecture sous le rôle de l'API · v1.39 : E-184, les trois refus d'un projet CONFIDENTIAL vers l'IA hébergée (analyse, note proposée, explication) deviennent des acceptations, jouées puis annulées ; SECRET toujours refusé (partie 8 sexies) · v1.38 : habilitation Secret du PM, E-181 : le PM sans habilitation plus basse lit et dépose du Secret ; les essais suivants le rendent habilité Confidentiel, c'est son habilitation et non son rôle qui lui ferme le Secret · v1.37 : circuit de validation d'un document technique, partie 3 : vérification par le responsable technique du projet désigné par le PM, approbation par le PM seul, demandes de modification comptées · v1.36 : l'IA aide à noter et explique le classement, partie 10 ter : demandes par l'ING ou le PM seulement, note proposée rangée à part sans toucher au score, explication refusée si le classement a changé et dite périmée après une note modifiée, ni modification ni suppression, projet CONFIDENTIAL refusé pour l'IA hébergée (E-173, aussi en partie 8 sexies), aucun droit d'écrire une note pour le traitement, rien pour l'API fournisseur, E-172 · v1.35 : fin de session après inactivité décidée par la base, partie 29 : délais de 30 et 15 min, jeton émis avant la fermeture refusé, nouvelle connexion, interrogation automatique sans prolongation, délai borné, joué sous les rôles des deux API, E-170 · v1.34 : extraction par l'IA contrôlée par Python, partie 8 sexies : contrôle obligatoire, « non trouvé » réservé à Python, analyse jamais modifiée, hébergement local ou UE, projet SECRET jamais envoyé, droits, indicateurs ; v1.33 : prix détaillé par ligne, ticket #109 : partie 8 quinquies, montant et total calculés, dépôt en une fois, une devise, ni modification ni suppression, concurrent et autre package refusés, repli de l'ING, cloisonnement joué sous les rôles des deux API ; partie 12, prix de la version finale ; v1.32 : tolérance et exigences internes, ticket #109 : partie 3, refus à la saisie (non négociable, texte, plus de 50 %, interne non négociable) ; partie 8 ter, comparaison à quatre états sur l'exemple d’Orvaine (borne incluse, seuil maximal, règle stricte sans tolérance), exigence interne hors comparaison et jamais objet d'un écart, aucun droit de l'API fournisseur ; v1.31 : commentaires ouverts au fournisseur, partie 28 : visibilité imposée, pièces du dossier publié et documents de la commande seulement, cloisonnement entre WENDAR, BRANNEC et Halvorn joué sous le rôle de l'API fournisseur, E-158 ; v1.30 : messages non lus et alertes, partie 7 : non lus du fournisseur et de l'ING, repère propre à chaque compte, qui n'avance qu'en avant, alerte « réponse à la clarification » jouée sous le rôle de l'API fournisseur ; partie 27 : alertes de commentaire ouvert, de réponse et de correction à valider, jamais adressées à qui ne lit pas le document ; v1.29 : une demande de clarification porte sa question, partie 7 : refus sans question ou avec une question vide, question déposée dans le fil privé, E-156 ; v1.28 : commentaires sur les documents liés aux révisions, partie 26 : statuts, quatre yeux, révision de correction, clôture motivée, correction refusée, héritage, journal, confidentialité jouée sous le rôle de l'API, E-155 ; v1.27 : documents cités dans la messagerie, partie 26 : chaque canal, autorisé et refusé, joué aussi sous les rôles des deux API, E-154 ; v1.26 : avancement par étape d'achat, chaque palier vérifié au moment où le scénario l'atteint, de 10 à 100 %, plus la moyenne de deux packages et l'exclusion d'une RFQ annulée, E-153 ; v1.25 : le PM fait tout ce que fait l'ING (les refus « réservé à l'ING » deviennent des acceptations, jouées puis annulées par pg_temp.accepte) ; critères et poids écrits par l'ING ou le PM à tout moment, jamais figés ; imports Excel d’Orvaine, partie 25 ; v1.24 : confidentialité décidée par la base, jouée sous le rôle de l'API ; v1.23 : habilitation par personne, niveau de document qui ne baisse pas, prix normalisé saisi par le PM, journal métier et technique et annotations de l'ADM, anonymisation encadrée, référence de document toujours attribuée (les anciennes références sont gardées en référence externe historique) ; v1.22 : demande de réactivation ; v1.21 : rôle propre à l'API fournisseur ; v1.20 : annulation d'une RFQ en brouillon ; v1.19 : réactivation d'un compte ; v1.18 : clés d'idempotence ; v1.17 : alerte « offre déposée » ; en-tête remis à jour, il annonçait encore la v1.13)
-- À exécuter sur une base VIDE, après Phoenix_BDD_v1.25.sql :
--   psql -v ON_ERROR_STOP=1 -f Phoenix_BDD_Tests_v1.25.sql
-- Tout se déroule dans une transaction annulée à la fin : la base reste vide.
--
-- Données : structure du package MOT-01 (ORV-BID-MOT-01 : projet ORV-2026-CW200,
-- RFQ-ORV-MOT-01, tags M-201 A/B/C et M-202 A/B/C, budget 51 801,75 à 84 042 EUR,
-- 7 critères pondérés) ; notes, prix, références, Incoterm et délais des offres
-- d'exercice créées par Orvaine dans ORV-SIM-MOT-01 (prix fictifs, document Orvaine),
-- pour vérifier que Phoenix retrouve les scores d’Orvaine. Exigences et valeurs offertes
-- des moteurs M-201 (55 kW, IP66, C5 320 µm) et écarts Halvorn : ORV-SIM-MOT-01.
-- Personnes, e-mails, numéros de commande et fichiers : jeu de test sans valeur.
-- Chaque action est faite sous l'identité d'un compte (pg_temp.qui), comme l'API.
-- v1.4 : chaque fichier de test est rangé à l'adresse calculée par la base (fonctions
-- chemin_*), comme le fera l'API ; partie 3 bis : tests de la convention de chemin.
-- v1.5 : le résultat antivirus est posé par le traitement automatique ; parties 17 à 20 :
-- file de travaux et quarantaine, journal pseudonymisé et anonymisation, archivage, comptes.
-- v1.6 : partie 14 bis, recherche universelle d'un composant (E-85). Les tags MARSA
-- (42CWS-MTR-…, 42PMP-MTR-…) et le numéro de série affectés aux moteurs M-201A et M-202C
-- sont fictifs : ils reprennent les conventions relevées dans l'inventaire AS-IS.
-- v1.7 : poids verrouillés à la première note (E-99, parties 6 et 10) ; partie 21 : identifiants
-- générés (E-97), tag facultatif (E-98), nature déduite du type (E-96), phases des pièces
-- (E-100), identifiant d'annuaire (G6). Le scénario MOT-01 garde ses codes et tags explicites
-- (reprise de l'existant, E-52) : il vérifie aussi que les valeurs fournies restent acceptées.
-- v1.8 : partie 2, l'affectation par un compte qui n'est pas PM du projet reste refusée
-- (E-109 permet au PM d'affecter) ; partie 20, l'API peut aussi supprimer une exigence ;
-- partie 22 : affectation par le PM (E-109), renommage avec motif (E-110), types de
-- composant par package (E-111), suppression d'une exigence avant publication (E-106).
-- v1.9 : partie 10 bis, révision d'une RFQ publiée (E-104), jouée sur la RFQ MOT-01 après la
-- notation et avant la date limite : lettre RFQ remplacée par sa révision, pièce demandée après
-- la commande (sans effet sur la complétude des offres), puis une révision abandonnée.
-- v1.10 : dernière règle, le schéma et tous ses objets appartiennent à phoenix_migration (E-120).
-- v1.11 : trois règles, un ADM ne se donne pas accès au contenu (E-121), après le refus de son affectation.
-- v1.12 : première règle, est_auto() vaut « faux » et non NULL sur une connexion neuve (pôle Cyber) ;
-- le cas réel, un PM qui affecte hors API, est joué par backend/test/base-sans-api.test.mjs.
-- =============================================================================
\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\o /dev/null
BEGIN;
SET search_path = phoenix;

CREATE TEMP TABLE resultat (n serial, regle text);
CREATE FUNCTION pg_temp.refus(instr text, regle text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE instr;
  EXCEPTION WHEN raise_exception OR check_violation OR unique_violation OR foreign_key_violation THEN
    INSERT INTO resultat (regle) VALUES (regle || '  [refusé : ' || SQLERRM || ']');
    RETURN;
  END;
  RAISE EXCEPTION 'ÉCHEC DU TEST, action acceptée à tort : %', regle;
END $$;
-- v1.37 · Refus attendu pour une raison précise : le message de la base doit contenir le motif donné
CREATE FUNCTION pg_temp.refus_motif(instr text, motif text, regle text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE instr;
  EXCEPTION WHEN raise_exception OR check_violation OR unique_violation OR foreign_key_violation THEN
    IF position(motif IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'ÉCHEC DU TEST, refusé pour une autre raison (%) : %', SQLERRM, regle;
    END IF;
    INSERT INTO resultat (regle) VALUES (regle || '  [refusé : ' || SQLERRM || ']');
    RETURN;
  END;
  RAISE EXCEPTION 'ÉCHEC DU TEST, action acceptée à tort : %', regle;
END $$;
-- v1.25 · Action acceptée, puis annulée par un sous-bloc : le scénario continue sans elle
CREATE FUNCTION pg_temp.accepte(instr text, regle text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE instr;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = 'annulation du test';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    INSERT INTO resultat (regle) VALUES (regle || '  [accepté, puis annulé]');
  END;
END $$;
CREATE FUNCTION pg_temp.verifier(cond boolean, regle text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT COALESCE(cond, false) THEN RAISE EXCEPTION 'ÉCHEC DU TEST : %', regle; END IF;
  INSERT INTO resultat (regle) VALUES (regle);
END $$;
-- v1.12 · Pôle Cyber · Joué en premier : phoenix.auto n'a encore jamais été posé dans cette session
SELECT pg_temp.verifier(current_setting('phoenix.auto', true) IS NULL AND phoenix.est_auto() IS FALSE,
  'v1.12 · Cyber · Connexion neuve : est_auto() vaut faux, et non NULL (sinon les règles « IF NOT est_auto() » sont sautées)');
CREATE FUNCTION pg_temp.u(mail text) RETURNS bigint LANGUAGE sql AS
$$ SELECT utilisateur_id FROM phoenix.utilisateur WHERE email = mail $$;
CREATE FUNCTION pg_temp.org(n text) RETURNS bigint LANGUAGE sql AS
$$ SELECT organisation_id FROM phoenix.organisation WHERE nom = n $$;
CREATE FUNCTION pg_temp.qui(mail text) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('phoenix.utilisateur_id', COALESCE(pg_temp.u(mail)::text, ''), true) $$;
-- v1.26 · E-153 : étape d'achat du premier package du scénario (MOT-01), « ETAPE pourcentage »
CREATE FUNCTION pg_temp.etape() RETURNS text LANGUAGE sql AS
$$ SELECT etape || ' ' || avancement_pct FROM phoenix.v_package_etape WHERE package_id = (SELECT min(package_id) FROM phoenix.package) $$;
-- v1.26 · Mesure prise après une action, puis action annulée par un sous-bloc : le scénario continue sans elle
CREATE FUNCTION pg_temp.essai(instr text, mesure text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  BEGIN
    EXECUTE instr;
    EXECUTE mesure INTO v;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = 'annulation du test';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    RETURN v;
  END;
END $$;
CREATE FUNCTION pg_temp.offre(f text) RETURNS bigint LANGUAGE sql AS
$$ SELECT offre_id FROM phoenix.offre WHERE fournisseur_id = pg_temp.org(f) $$;
CREATE FUNCTION pg_temp.vder(f text) RETURNS bigint LANGUAGE sql AS
$$ SELECT phoenix.derniere_version(pg_temp.offre(f)) $$;
CREATE FUNCTION pg_temp.xlsx() RETURNS text LANGUAGE sql AS
$$ SELECT 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'::text $$;
-- v1.4 · Fichiers de test : empreinte SHA-256 aléatoire, chemin demandé à la base
CREATE FUNCTION pg_temp.sha() RETURNS text LANGUAGE sql AS
$$ SELECT encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex') $$;
CREATE FUNCTION pg_temp.fic_chemin(nom text, mime text, s text, chemin text) RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO phoenix.fichier (nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, depose_par)
  VALUES (nom, mime, 250000, s, chemin, 0) RETURNING fichier_id $$;
-- Révision de document (référence, indice)
-- v1.23 · E-125 : la base attribue toujours la référence ; l'ancienne est gardée en référence externe HISTORIQUE
CREATE FUNCTION pg_temp.doc(ref text) RETURNS bigint LANGUAGE sql AS
$$ SELECT document_id FROM phoenix.reference_externe WHERE valeur = ref AND type_reference = 'HISTORIQUE' $$;
CREATE FUNCTION pg_temp.ancienne_ref(ref text, t text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO phoenix.reference_externe (document_id, projet_id, valeur, type_reference, cree_par)
  SELECT document_id, projet_id, ref, 'HISTORIQUE', 0 FROM phoenix.document WHERE titre = t
$$;
CREATE FUNCTION pg_temp.frev(ref text, indice text, nom text, mime text DEFAULT 'application/pdf') RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha();
BEGIN
  RETURN pg_temp.fic_chemin(nom, mime, s, phoenix.chemin_revision(
    pg_temp.doc(ref), indice, s, nom));
END $$;
-- Fichier principal de la prochaine version d'offre du fournisseur f
CREATE FUNCTION pg_temp.fver(f text, nom text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha();
BEGIN
  RETURN pg_temp.fic_chemin(nom, 'application/pdf', s, phoenix.chemin_offre(
    pg_temp.offre(f), phoenix.prochain_numero_version(pg_temp.offre(f)), s, nom));
END $$;
-- Pièce de la dernière version d'offre du fournisseur f
CREATE FUNCTION pg_temp.fpiece(f text, nom text, mime text DEFAULT 'application/pdf') RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha();
BEGIN
  RETURN pg_temp.fic_chemin(nom, mime, s, phoenix.chemin_offre(pg_temp.offre(f),
    (SELECT numero FROM phoenix.version_offre WHERE version_id = pg_temp.vder(f)), s, nom));
END $$;
-- Bon de commande
CREATE FUNCTION pg_temp.fcmd(f text, num text, nom text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha();
BEGIN
  RETURN pg_temp.fic_chemin(nom, 'application/pdf', s, phoenix.chemin_commande(pg_temp.offre(f), num, s, nom));
END $$;
-- Pièce jointe d'un message
CREATE FUNCTION pg_temp.fpj(m bigint, nom text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha();
BEGIN
  RETURN pg_temp.fic_chemin(nom, 'application/pdf', s, phoenix.chemin_piece_jointe(m, s, nom));
END $$;
-- Le programme Python d'extraction (sans utilisateur) remplit les 7 champs d'en-tête
CREATE FUNCTION pg_temp.extraire(v bigint, fou text, ref text, dt text, prix text, inco text, delai text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('phoenix.utilisateur_id', '', true);
  INSERT INTO phoenix.valeur_extraite (version_id, champ, trouve, valeur_brute, page_source)
  SELECT v, c, true, x, 1 FROM (VALUES ('FOURNISSEUR', fou), ('REFERENCE', ref), ('DATE_OFFRE', dt),
    ('PRIX_TOTAL', prix), ('DEVISE', 'EUR'), ('INCOTERM', inco), ('DELAI', delai)) t(c, x);
$$;

-- 1. Installation et comptes ----------------------------------------------------
INSERT INTO organisation (nom, type_organisation, pays) VALUES ('Orvaine Industrie','ORVAINE','BE');
INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active)
  VALUES (pg_temp.org('Orvaine Industrie'), 'adm@test', 'Admin', 'ADM', true);
SELECT pg_temp.refus($$INSERT INTO organisation (nom, type_organisation) VALUES ('Intrus','CLIENT')$$,
  'F1 · Écriture sans utilisateur connecté refusée après l''installation');

SELECT pg_temp.qui('adm@test');
INSERT INTO organisation (nom, type_organisation, pays) VALUES ('MARSA','CLIENT','AZ');
INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active) VALUES
  (pg_temp.org('Orvaine Industrie'), 'pm@test',   'PM',          'PM',  true),
  (pg_temp.org('Orvaine Industrie'), 'ing@test',  'Ingénieur',   'ING', true),
  (pg_temp.org('Orvaine Industrie'), 'ing2@test', 'Ingénieur 2', 'ING', true),
  (pg_temp.org('Orvaine Industrie'), 'sav@test',  'SAV',         'SAV', true),
  (pg_temp.org('Orvaine Industrie'), 'ing3@test', 'Ingénieur 3', 'ING', true);
INSERT INTO unite (code, libelle, grandeur) VALUES ('Nm', 'newton-mètre', 'couple');
SELECT pg_temp.verifier((SELECT count(*) = 1 FROM unite WHERE code = 'Nm'), 'Référentiel : l''ADM ajoute une valeur (unité Nm)');
SELECT pg_temp.verifier((SELECT bool_and(cree_par = pg_temp.u('adm@test')) FROM utilisateur WHERE email <> 'adm@test'),
  'F1 · Auteur des comptes = utilisateur connecté (ADM)');

SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO unite (code, libelle, grandeur) VALUES ('t', 'tonne', 'masse')$$,
  'Référentiel géré par l''ADM uniquement');
SELECT pg_temp.refus($$DELETE FROM devise WHERE code = 'GBP'$$, 'Valeur de référentiel non supprimable (désactivation)');
SELECT pg_temp.refus($$INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active)
  VALUES (pg_temp.org('Orvaine Industrie'), 'x@test', 'X', 'ING', true)$$, 'Compte interne créé par l''ADM uniquement');
INSERT INTO organisation (nom, type_organisation) VALUES ('WENDAR','FOURNISSEUR'), ('BRANNEC','FOURNISSEUR'),
  ('Halvorn','FOURNISSEUR'), ('Corvel','FOURNISSEUR');

-- 2. Projet, affectations, structure -------------------------------------------
-- L'API tente de se faire passer pour l'ADM : la base impose l'utilisateur connecté
INSERT INTO projet (code_projet, nom, client_id, cree_par)
  VALUES ('ORV-2026-CW200', 'Cooling water system', pg_temp.org('MARSA'), pg_temp.u('adm@test'));
SELECT pg_temp.verifier((SELECT cree_par = pg_temp.u('pm@test') FROM projet),
  'F1 · Auteur usurpé (cree_par = ADM) remplacé par l''utilisateur connecté (PM)');
SELECT pg_temp.verifier((SELECT role_code = 'PM' FROM affectation WHERE utilisateur_id = pg_temp.u('pm@test')),
  'F2 · Le créateur du projet en devient le PM');

SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT projet_id, pg_temp.u('ing@test'), 'ING' FROM projet$$,
  'F2 · Affectation par un compte qui n''est ni ADM ni PM du projet : refusée (v1.8, E-109)');
SELECT pg_temp.qui('adm@test');
INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT projet_id, pg_temp.u(m), r FROM projet, (VALUES ('ing@test','ING'), ('sav@test','SAV'), ('ing3@test','ING')) v(m, r);
SELECT pg_temp.refus($$INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT projet_id, pg_temp.u('adm@test'), 'PM' FROM projet$$, 'L''ADM n''est jamais affecté (pas d''accès au contenu)');
-- v1.11 · E-121 · Un ADM ne se donne pas accès au contenu (E-07, R3, question de Samy, PR #6)
SELECT pg_temp.refus($$UPDATE utilisateur SET role_defaut = 'ING' WHERE email = 'adm@test'$$,
  'v1.11 · E-121 · Un ADM ne change pas le rôle de son propre compte');
SELECT pg_temp.refus($$UPDATE utilisateur SET role_defaut = 'ADM' WHERE email = 'ing@test'$$,
  'v1.11 · E-121 · Un compte affecté à un projet ne devient pas ADM (retirer ses affectations d''abord)');
UPDATE utilisateur SET role_defaut = 'ADM' WHERE email = 'ing2@test';
UPDATE utilisateur SET role_defaut = 'ING' WHERE email = 'ing2@test';
SELECT pg_temp.verifier((SELECT role_defaut = 'ING' FROM utilisateur WHERE email = 'ing2@test'),
  'v1.11 · E-121 · Témoin : l''ADM change le rôle d''un autre compte sans affectation');

SELECT pg_temp.qui('pm@test');
INSERT INTO package (projet_id, code_package, type_package, nom, budget_min_eur, budget_max_eur, cree_par)
  SELECT projet_id, 'MOT-01', 'MOT', 'Moteurs ventilateurs et pompes', 51801.75, 84042, 0 FROM projet;

SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, 'M-999', 'X', 0 FROM package$$, 'F2 · Ingénieur non affecté au projet : refusé');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, 'M-999', 'X', 0 FROM package$$, 'F2 · SAV affecté mais en lecture seule : refusé');

SELECT pg_temp.qui('ing@test');
INSERT INTO composant (package_id, projet_id, tag, designation, type_composant, cree_par)
  SELECT package_id, projet_id, t, d, 'MOTEUR', 0
    FROM package, (VALUES ('M-201A','Moteur ventilateur 55 kW'), ('M-201B','Moteur ventilateur 55 kW'),
                          ('M-201C','Moteur ventilateur 55 kW'), ('M-202A','Moteur pompe 160 kW'),
                          ('M-202B','Moteur pompe 160 kW'), ('M-202C','Moteur pompe 160 kW')) v(t, d);
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, 'M-201A', 'Doublon', 0 FROM package$$, 'Une ligne par tag : tag unique dans le projet');
-- Alias : l'écriture « M-201 A » (avec espace) vient de ORV-SIM-MOT-01
INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, cree_par)
  SELECT composant_id, projet_id, 'M-201 A', 'HISTORIQUE', 0 FROM composant WHERE tag = 'M-201A';
SELECT pg_temp.refus($$INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, cree_par)
  SELECT composant_id, projet_id, 'm-201b', 'CLIENT', 0 FROM composant WHERE tag = 'M-201A'$$,
  'Alias ambigu refusé : l''écriture désigne déjà un autre composant');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(tag = 'M-201A' AND trouve_par = 'TAG') FROM trouver_composant('m-201 a')),
  'Recherche normalisée : « m-201 a » retrouve M-201A, une seule ligne (tag et alias du même composant)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$UPDATE alias_composant SET statut = 'VALIDE'$$, 'v1.25 · Le PM valide aussi un alias (il a tous les droits de l''ING)');
SELECT pg_temp.qui('ing@test');
UPDATE alias_composant SET statut = 'VALIDE';
SELECT pg_temp.verifier((SELECT valide_par = pg_temp.u('ing@test') FROM alias_composant), 'Alias validé, validateur imposé');
SELECT pg_temp.refus($$UPDATE alias_composant SET valeur = 'X'$$, 'Valeur d''un alias non modifiable');

-- 3. Documents ------------------------------------------------------------------
INSERT INTO document (projet_id, package_id, reference, titre, famille, cree_par)
  SELECT projet_id, package_id, 'ORV-DS-200-M-001', 'Motor datasheet', 'DS', 0 FROM package;
SELECT pg_temp.ancienne_ref('ORV-DS-200-M-001', 'Motor datasheet');
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '0', pg_temp.frev('ORV-DS-200-M-001', '0', 'DS_r0.xlsx', pg_temp.xlsx()), 0 FROM document;
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '1', pg_temp.frev('ORV-DS-200-M-001', '1', 'DS_r1.xlsx', pg_temp.xlsx()), 0 FROM document;
SELECT pg_temp.verifier((SELECT count(*) = 2 AND bool_and(en_vigueur = (indice_revision = '1')) FROM revision_document),
  'Nouvelle révision en vigueur, la précédente conservée');
SELECT pg_temp.refus($$UPDATE revision_document SET indice_revision = 'Z' WHERE indice_revision = '0'$$,
  'Révision non modifiable');
INSERT INTO document_composant (document_id, composant_id, projet_id, lie_par)
  SELECT d.document_id, c.composant_id, c.projet_id, 0 FROM document d, composant c;
SELECT pg_temp.refus($$DELETE FROM document$$, 'F4 · Document non supprimable');
SELECT pg_temp.refus($$DELETE FROM revision_document$$, 'F4 · Révision non supprimable');
SELECT pg_temp.refus($$UPDATE document SET reference = 'AUTRE'$$, 'Référence d''un document non modifiable');
SELECT pg_temp.refus($$INSERT INTO document (projet_id, reference, titre, famille, cree_par)
  SELECT projet_id, 'X-1', 'X', 'XYZ', 0 FROM projet$$, 'Famille de document hors liste contrôlée refusée');
INSERT INTO reference_externe (document_id, projet_id, valeur, type_reference, cree_par)
  SELECT document_id, projet_id, 'ORV-DS-200-M-001_Motor_Datasheet_OrvaineIndustrie.xlsx', 'HISTORIQUE', 0 FROM document;
SELECT pg_temp.refus($$UPDATE reference_externe SET valeur = 'autre'$$, 'Référence externe non modifiable');
INSERT INTO document (projet_id, package_id, reference, titre, famille, cree_par)
  SELECT projet_id, package_id, 'RFQ-ORV-MOT-01-LTR', 'Lettre RFQ (10 sections)', 'RFQ', 0 FROM package;
SELECT pg_temp.ancienne_ref('RFQ-ORV-MOT-01-LTR', 'Lettre RFQ (10 sections)');
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '0', pg_temp.frev('RFQ-ORV-MOT-01-LTR', '0', 'RFQ_letter_r0.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 0
    FROM document WHERE document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR');
SELECT pg_temp.refus($$INSERT INTO reference_externe (document_id, projet_id, valeur, type_reference, cree_par)
  SELECT document_id, projet_id, 'orv-ds-200-m-001_motor_datasheet_orvaineindustrie.xlsx', 'HISTORIQUE', 0
    FROM document WHERE document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR')$$, 'Une référence externe désigne un seul document');

-- 3 bis. Convention de chemin dans le stockage objet (v1.4, E-79) ---------------
SELECT pg_temp.verifier((SELECT chemin_stockage ~ '^orv-2026-cw200/mot-01/doc/orv-2026-cw200-mot-01-001-ds/rev-1/[0-9a-f]{64}\.xlsx$'
  FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '1'),
  'Chemin · révision 1 de la datasheet rangée sous projet/package/doc/référence/rev-1/<empreinte>.xlsx');
SELECT pg_temp.verifier((SELECT chemin_stockage LIKE '%/' || empreinte_sha256 || '.xlsx'
  FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '0'),
  'Chemin · nom physique = empreinte SHA-256 du fichier (rév. 0 retrouvée par référence + indice)');
SELECT pg_temp.verifier(segment_chemin(' ORV DS/200 Réf. ') = 'orv-ds-200-r-f',
  'Chemin · segment normalisé : minuscules, espace, barre oblique et accent remplacés par « - »');
SELECT pg_temp.refus($$SELECT segment_chemin('../..')$$, 'Chemin · segment « ../.. » (remonter de dossier) refusé');
SELECT pg_temp.refus($$INSERT INTO fichier (nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, depose_par)
  VALUES ('a.pdf', 'application/pdf', 10, repeat('a', 64), 'orv-2026-cw200/mot-01/doc/x/rev-0/autre-nom.pdf', 0)$$,
  'Chemin · nom physique différent de l''empreinte refusé');
SELECT pg_temp.refus($$INSERT INTO fichier (nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, depose_par)
  VALUES ('a.pdf', 'application/pdf', 10, repeat('A', 64), 'orv-2026-cw200/mot-01/doc/x/rev-0/' || repeat('A', 64) || '.pdf', 0)$$,
  'Chemin · empreinte en majuscules refusée (hexadécimal minuscule)');
SELECT pg_temp.refus($$INSERT INTO fichier (nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, depose_par)
  VALUES ('a.pdf', 'application/pdf', 10, repeat('b', 64), 'orv-2026-cw200/../autre/doc/x/rev-0/' || repeat('b', 64) || '.pdf', 0)$$,
  'Chemin · segment « .. » refusé');
SELECT pg_temp.refus($$INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '2', pg_temp.frev('ORV-DS-200-M-001', '9', 'DS_r2.xlsx', pg_temp.xlsx()), 0
    FROM document WHERE document_id = pg_temp.doc('ORV-DS-200-M-001')$$,
  'Chemin · fichier rangé sous rev-9 rattaché comme révision 2 : refusé');
SELECT pg_temp.refus($$INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '2', pg_temp.fic_chemin('DS_r2.xlsx', pg_temp.xlsx(), x.s,
    replace(chemin_revision(document_id, '2', x.s, 'DS_r2.xlsx'), 'orv-2026-cw200/', 'orv-2026-xx999/')), 0
    FROM document, (SELECT pg_temp.sha() AS s) x WHERE document_id = pg_temp.doc('ORV-DS-200-M-001')$$,
  'Chemin · fichier rangé dans un autre projet : rattachement refusé');
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM revision_document rv JOIN document d USING (document_id)
  WHERE d.document_id = pg_temp.doc('ORV-DS-200-M-001')), 'Chemin · aucune révision créée par les rattachements refusés');
-- Dépôt interrompu : le fichier est enregistré mais jamais rattaché
SELECT pg_temp.frev('ORV-DS-200-M-001', '2', 'DS_r2_interrompu.xlsx', pg_temp.xlsx());
SELECT pg_temp.verifier((SELECT count(*) = 1 FROM v_fichier_orphelin WHERE chemin_stockage LIKE '%/rev-2/%'),
  'Chemin · fichier jamais rattaché signalé dans v_fichier_orphelin');
SELECT pg_temp.verifier((SELECT NOT telechargeable FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '0'),
  'R-DEV-17 · fichier « en attente » d''antivirus non téléchargeable');
SELECT pg_temp.refus($$UPDATE fichier SET statut_antivirus = 'SAIN', moteur_antivirus = 'ClamAV', analyse_le = now()
  WHERE fichier_id = (SELECT fichier_id FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '0')$$,
  'Quarantaine · un utilisateur (ING) ne pose pas le résultat antivirus');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service antivirus, sans utilisateur
SELECT resultat_antivirus((SELECT fichier_id FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '0'),
                          true, 'ClamAV');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.verifier((SELECT telechargeable FROM v_revision_fichier WHERE document_id = pg_temp.doc('ORV-DS-200-M-001') AND indice_revision = '0'),
  'R-DEV-17 · fichier « sain » téléchargeable');

-- 4. Panel, RFQ, grille ---------------------------------------------------------
SELECT pg_temp.qui('pm@test');
INSERT INTO panel (package_id, fournisseur_id, ajoute_par)
  SELECT package_id, pg_temp.org(f), 0 FROM package, unnest(ARRAY['WENDAR','BRANNEC','Halvorn']) f;
SELECT pg_temp.refus($$INSERT INTO panel (package_id, fournisseur_id, ajoute_par)
  SELECT package_id, pg_temp.org('MARSA'), 0 FROM package$$, 'Le panel ne contient que des fournisseurs');
SELECT pg_temp.verifier(pg_temp.etape() = 'PREPARATION 10' AND (SELECT avancement_pct = 10 FROM v_projet_avancement),
  'v1.26 · E-153 · Package sans RFQ : « en préparation », projet à 10 %');
INSERT INTO rfq (package_id, numero_rfq, cree_par) SELECT package_id, 'RFQ-ORV-MOT-01', 0 FROM package;
SELECT pg_temp.verifier(pg_temp.etape() = 'BROUILLON 20', 'v1.26 · E-153 · RFQ en brouillon : 20 %');
SELECT pg_temp.qui('ing@test');
-- Liste des pièces, dans les deux sens (dossier RFQ envoyé / dossier d'offre demandé)
INSERT INTO piece_exigee (rfq_id, type_piece, obligatoire, formats_admis, fixe_par)
  SELECT rfq_id, t, true, f, 0 FROM rfq, (VALUES
    ('LETTRE_RFQ', ARRAY['application/pdf']), ('DATASHEET', ARRAY[pg_temp.xlsx()]),
    ('OFFRE', NULL), ('DATASHEET_REMPLIE', ARRAY[pg_temp.xlsx()]), ('ITP_ANNOTE', NULL)) v(t, f);
SELECT pg_temp.refus($$INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par)
  SELECT rfq_id, rv.revision_id, 'DATASHEET', 0 FROM rfq, revision_document rv
   JOIN document d USING (document_id) WHERE d.document_id = pg_temp.doc('ORV-DS-200-M-001') AND rv.indice_revision = '0'$$,
  'Révision périmée exclue du dossier RFQ');
SELECT pg_temp.refus($$INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par)
  SELECT rfq_id, rv.revision_id, 'OFFRE', 0 FROM rfq, revision_document rv WHERE rv.en_vigueur LIMIT 1$$,
  'Pièce demandée au fournisseur exclue du dossier RFQ envoyé');
INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par)
  SELECT rfq_id, rv.revision_id, 'DATASHEET', 0 FROM rfq, revision_document rv
   JOIN document d USING (document_id) WHERE d.document_id = pg_temp.doc('ORV-DS-200-M-001') AND rv.en_vigueur;
-- Exigences (moteurs de ventilateur M-201 : 55 kW, IP66, C5 320 µm ; pompes M-202 : 160 kW)
INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte, valeur_min, critique, source_revision_id)
  SELECT k.composant_id, k.projet_id, x.c, x.op, x.t, x.n, x.crit,
         (SELECT revision_id FROM revision_document rv JOIN document d USING (document_id)
           WHERE d.document_id = pg_temp.doc('ORV-DS-200-M-001') AND rv.en_vigueur)
    FROM composant k
    JOIN (VALUES ('M-201','PUISSANCE_NOMINALE','EGAL',NULL,55,false), ('M-201','INDICE_PROTECTION','EGAL','IP66',NULL,true),
                 ('M-201','SYSTEME_PEINTURE','EGAL','C5',NULL,true), ('M-201','EPAISSEUR_PEINTURE','MIN',NULL,320,true),
                 ('M-202','PUISSANCE_NOMINALE','EGAL',NULL,160,false)) x(pref, c, op, t, n, crit)
      ON k.tag LIKE x.pref || '%';
SELECT pg_temp.verifier((SELECT count(*) = 15 AND bool_and(cree_par = pg_temp.u('ing@test')) FROM exigence)
  AND (SELECT unite = 'µm' FROM exigence WHERE caracteristique = 'EPAISSEUR_PEINTURE' LIMIT 1),
  'Exigences : 15 lignes, auteur imposé, unité reprise de la caractéristique');
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min)
  SELECT composant_id, projet_id, 'CLASSE_RENDEMENT', 'MIN', 3 FROM composant WHERE tag = 'M-202A'$$,
  'Exigence texte (IE) : opérateur EGAL et valeur texte obligatoires');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte)
  SELECT composant_id, projet_id, 'CLASSE_RENDEMENT', 'EGAL', 'IE4' FROM composant WHERE tag = 'M-202A'$$,
  'SAV en lecture seule : exigence refusée');
SELECT pg_temp.qui('ing@test');
-- v1.32 · Tolérance et exigence interne à la saisie (ticket #109, P1-2 et P1-6) : M-202A n'a encore
-- ni épaisseur de peinture ni classe de rendement, l'index d'unicité ne masque donc aucun refus
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, critique, tolerance_pct)
  SELECT composant_id, projet_id, 'EPAISSEUR_PEINTURE', 'MIN', 320, true, 5 FROM composant WHERE tag = 'M-202A'$$,
  'v1.32 · Une exigence non négociable n''a jamais de tolérance');
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte, tolerance_pct)
  SELECT composant_id, projet_id, 'CLASSE_RENDEMENT', 'EGAL', 'IE3', 5 FROM composant WHERE tag = 'M-202A'$$,
  'v1.32 · Tolérance réservée à une caractéristique chiffrée (classe de rendement : texte)');
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, tolerance_pct)
  SELECT composant_id, projet_id, 'EPAISSEUR_PEINTURE', 'MIN', 320, 60 FROM composant WHERE tag = 'M-202A'$$,
  'v1.32 · Tolérance bornée à 50 %');
SELECT pg_temp.refus($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, critique, visible_fournisseur)
  SELECT composant_id, projet_id, 'EPAISSEUR_PEINTURE', 'MIN', 320, true, false FROM composant WHERE tag = 'M-202A'$$,
  'v1.32 · Une exigence interne n''est jamais non négociable (le fournisseur ne la reçoit pas)');
SELECT pg_temp.accepte($$INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, tolerance_pct, visible_fournisseur)
  SELECT composant_id, projet_id, 'EPAISSEUR_PEINTURE', 'MIN', 320, 10, false FROM composant WHERE tag = 'M-202A'$$,
  'v1.32 · L''ING saisit une exigence interne avec 10 % de tolérance');
SELECT pg_temp.accepte($$INSERT INTO critere (rfq_id, ordre, libelle, poids, fixe_par)
  SELECT rfq_id, 1, 'Prix', 1, 0 FROM rfq$$, 'v1.25 · L''ING fixe aussi les critères et les poids');
SELECT pg_temp.qui('pm@test');
INSERT INTO critere (rfq_id, ordre, libelle, poids, fixe_par)
  SELECT rfq_id, o, l, p, 0 FROM rfq, (VALUES
    (1, 'Technical compliance with the datasheet', 0.15), (2, 'Suitability for the cooling tower environment', 0.20),
    (3, 'References in cooling tower duty (5 years+)', 0.10), (4, 'Purchase price (normalised total)', 0.15),
    (5, 'Energy cost over 10 years at guaranteed efficiency', 0.20), (6, 'Rewind, spares and local service in BE / NL', 0.05),
    (7, 'Delivery schedule', 0.15)) v(o, l, p);
SELECT pg_temp.refus($$UPDATE rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days'$$,
  'Publication refusée : lettre RFQ obligatoire absente');
SELECT pg_temp.qui('ing@test');
INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par)
  SELECT rfq_id, rv.revision_id, 'LETTRE_RFQ', 0 FROM rfq, revision_document rv
   JOIN document d USING (document_id) WHERE d.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days'$$,
  'Publication refusée : lettre RFQ au mauvais format (Word au lieu de PDF)');
SELECT pg_temp.qui('ing@test');
DELETE FROM rfq_document WHERE type_piece = 'LETTRE_RFQ';
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '1', pg_temp.frev('RFQ-ORV-MOT-01-LTR', '1', 'RFQ_letter_r1.pdf'), 0
    FROM document WHERE document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR');
INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par)
  SELECT rfq_id, rv.revision_id, 'LETTRE_RFQ', 0 FROM rfq, revision_document rv
   JOIN document d USING (document_id) WHERE d.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur;
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days'$$,
  'Publication refusée : datasheet non validée pour les 6 composants (D-18, P-02)');
-- Validation de la datasheet en 3 étapes, trois personnes distinctes
CREATE TEMP TABLE ds AS SELECT rv.revision_id FROM revision_document rv JOIN document d USING (document_id)
  WHERE d.document_id = pg_temp.doc('ORV-DS-200-M-001') AND rv.en_vigueur;
SELECT pg_temp.refus($$INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'APPROBATION', 0 FROM ds$$,
  'Validation : l''approbation ne précède pas la vérification');
SELECT pg_temp.qui('ing@test');
INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'AUTEUR', 0 FROM ds;
SELECT pg_temp.refus($$INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'VERIFICATION', 0 FROM ds$$,
  'Validation : l''auteur ne vérifie pas son propre document');
-- v1.37 · N58 (ticket #109, P1-3, remarques T3 et T4) : la vérification revient au responsable technique du projet,
-- un ING désigné par le PM ; l'approbation revient au PM, qui ne vérifie pas les calculs
SELECT pg_temp.qui('ing3@test');
SELECT pg_temp.refus_motif($$INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'VERIFICATION', 0 FROM ds$$,
  'aucun responsable technique désigné',
  'v1.37 · N58 · Vérification refusée tant que le PM n''a désigné aucun responsable technique sur le projet');
SELECT pg_temp.refus_motif($$UPDATE affectation SET responsable_technique = true WHERE utilisateur_id = pg_temp.u('ing3@test')$$,
  'gérée par l''ADM ou par le PM du projet',
  'v1.37 · N58 · Un ingénieur ne se désigne pas lui-même responsable technique (PM ou ADM seulement)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus_motif($$UPDATE affectation SET responsable_technique = true WHERE utilisateur_id = pg_temp.u('sav@test')$$,
  'un ingénieur (ING) actif sur le projet',
  'v1.37 · N58 · Un SAV ne peut pas être responsable technique (seul un ING actif sur le projet)');
UPDATE affectation SET responsable_technique = true WHERE utilisateur_id = pg_temp.u('ing3@test');
SELECT pg_temp.refus_motif($$UPDATE affectation SET responsable_technique = true WHERE utilisateur_id = pg_temp.u('ing@test')$$,
  'affectation_un_responsable_technique',
  'v1.37 · N58 · Un seul responsable technique à la fois par projet');
SELECT pg_temp.verifier(responsable_technique_de((SELECT projet_id FROM projet)) = pg_temp.u('ing3@test')
    AND EXISTS (SELECT 1 FROM journal WHERE objet_type = 'affectation' AND action = 'UPDATE'
                   AND objet_id = pg_temp.u('ing3@test')::text AND utilisateur_id = pg_temp.u('pm@test')),
  'v1.37 · N58 · Le PM désigne le responsable technique ; la désignation est au journal (qui, quand)');
SELECT pg_temp.refus_motif($$INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'VERIFICATION', 0 FROM ds$$,
  'réservé à ING',
  'v1.37 · N58 · T3 · Le PM ne vérifie pas les calculs : vérification réservée à un ingénieur');
SELECT pg_temp.refus_motif($$SELECT pg_temp.qui('pm@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT rv.revision_id, 'AUTEUR', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur;
    SELECT pg_temp.qui('ing@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT rv.revision_id, 'VERIFICATION', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur$$,
  'réservée au responsable technique du projet (Ingénieur 3)',
  'v1.37 · N58 · Un autre ingénieur du projet ne vérifie pas à la place du responsable technique');
SELECT pg_temp.accepte($$SELECT pg_temp.qui('ing3@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT rv.revision_id, 'AUTEUR', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur;
    SELECT pg_temp.qui('ing@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT rv.revision_id, 'VERIFICATION', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur$$,
  'v1.37 · N58 · Le responsable technique est l''auteur : un autre ingénieur du projet vérifie (personne autre que l''auteur, NBN EN 1990 annexe B)');
SELECT pg_temp.qui('ing3@test');
INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'VERIFICATION', 0 FROM ds;
SELECT pg_temp.refus_motif($$SELECT pg_temp.qui('ing@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'APPROBATION', 0 FROM ds$$,
  'réservé à PM',
  'v1.37 · N58 · T3 · Un ingénieur n''approuve pas : approbation réservée au PM (budget, délais, transport)');
SELECT pg_temp.qui('pm@test');
INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT revision_id, 'APPROBATION', 0 FROM ds;
SELECT pg_temp.verifier((SELECT revision_validee(revision_id) FROM ds)
  AND (SELECT count(DISTINCT utilisateur_id) = 3 FROM validation), 'Datasheet validée par trois personnes distinctes');
-- v1.37 · N58 · T4 : indicateur qualité de l'ingénierie
SELECT pg_temp.verifier((SELECT documents_soumis = 1 AND documents_approuves = 1 AND approuves_premier_passage = 1
                                AND pct_premier_passage = 100 AND demandes_modification = 0 FROM v_kpi_validation_documents),
  'v1.37 · N58 · T4 · Datasheet approuvée sans demande de modification : 100 % au premier passage');
SELECT pg_temp.verifier(pg_temp.essai($$SELECT pg_temp.qui('pm@test');
    INSERT INTO validation (revision_id, etape, utilisateur_id) SELECT rv.revision_id, 'AUTEUR', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur;
    SELECT pg_temp.qui('ing3@test');
    INSERT INTO validation (revision_id, etape, decision, commentaire, utilisateur_id) SELECT rv.revision_id, 'VERIFICATION',
      'REFUSE', 'Incoterm absent de la lettre', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur$$,
    $$SELECT documents_soumis || '/' || demandes_modification || '/' || demandes_par_document || '/' || pct_premier_passage
        FROM v_kpi_validation_documents$$) = '2/1/0.50/100.0',
  'v1.37 · N58 · T4 · Une demande de modification à la vérification est comptée (2 documents soumis, 1 demande, 0,5 par document)');
SELECT pg_temp.verifier(pg_temp.essai($$SELECT pg_temp.qui('ing@test');
    INSERT INTO validation (revision_id, etape, decision, commentaire, utilisateur_id) SELECT rv.revision_id, 'AUTEUR',
      'REFUSE', 'Mauvais modèle', 0 FROM revision_document rv
     WHERE rv.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.en_vigueur$$,
    $$SELECT demandes_modification::text FROM v_kpi_validation_documents$$) = '0',
  'v1.37 · N58 · T4 · Un retrait par l''auteur lui-même n''est pas une demande de modification');
SELECT pg_temp.verifier(pg_temp.essai($$SELECT pg_temp.qui('pm@test');
    UPDATE affectation SET actif = false WHERE utilisateur_id = pg_temp.u('ing3@test')$$,
    $$SELECT (responsable_technique_de((SELECT projet_id FROM projet)) IS NULL)::text$$) = 'true',
  'v1.37 · N58 · Le responsable technique retiré du projet perd la marque (le PM en désigne un autre)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE validation SET commentaire = 'x'$$, 'Validation non modifiable');
SELECT pg_temp.refus($$UPDATE rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days'$$,
  'Publication refusée : pièces du dossier en attente d''antivirus (R-DEV-10)');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service antivirus
SELECT resultat_antivirus(rv.fichier_id, true, 'ClamAV')
  FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
 WHERE f.statut_antivirus = 'EN_ATTENTE';
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.verifier(pg_temp.essai($$INSERT INTO invitation (rfq_id, fournisseur_id, email_invite, invitee_par)
    SELECT rfq_id, pg_temp.org('WENDAR'), 'essai-wendar@test', 0 FROM rfq$$, $$SELECT pg_temp.etape()$$) = 'INVITATIONS 30',
  'v1.26 · E-153 · RFQ en brouillon, fournisseurs déjà invités : 30 %');
-- v1.41 · E-172, usage 2 : exigences proposées par l'IA depuis une datasheet PDF, vérifiées avant la publication ---
CREATE FUNCTION pg_temp.exigence_ia(heb text, citation text) RETURNS text LANGUAGE sql AS $$
  INSERT INTO phoenix.exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, methode, ia_hebergement, ia_page, ia_citation)
  SELECT composant_id, projet_id, 'TENSION', 'EGAL', 690, 'IMPORT_IA', heb, 1, citation
    FROM phoenix.composant WHERE tag = 'M-202A' LIMIT 1
  RETURNING 'ok' $$;
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$SELECT pg_temp.exigence_ia('LOCAL', 'Supply voltage 690 V')$$,
  'v1.41 · E-172 · Une personne ne crée jamais une exigence « proposée par l''IA »');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service de traitement, sans utilisateur
SELECT pg_temp.refus($$SELECT pg_temp.exigence_ia('LOCAL', NULL)$$,
  'v1.41 · E-172 · Une exigence de l''IA porte toujours la phrase lue et sa page (rien d''inventé)');
SELECT pg_temp.accepte($$SELECT pg_temp.exigence_ia('UE', 'Supply voltage 690 V')$$,
  'v1.41 · E-184 · Projet CONFIDENTIAL : exigence lue par l''IA hébergée en UE acceptée (SECRET toujours refusé)');
DO $$
DECLARE msg text := '';
BEGIN
  BEGIN
    PERFORM set_config('phoenix.utilisateur_id', '', true);
    PERFORM pg_temp.exigence_ia('LOCAL', 'Supply voltage 690 V');
    msg := (SELECT (ia_verifiee_le IS NULL AND cree_par IS NULL)::text FROM phoenix.exigence WHERE methode = 'IMPORT_IA');
    PERFORM pg_temp.qui('ing@test');
    BEGIN
      UPDATE phoenix.exigence SET ia_citation = 'Supply voltage 400 V' WHERE methode = 'IMPORT_IA';
      msg := msg || ' | citation modifiée';
    EXCEPTION WHEN raise_exception THEN msg := msg || ' | citation figée';
    END;
    PERFORM pg_temp.qui('pm@test');
    BEGIN
      UPDATE phoenix.rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days';
      msg := msg || ' | publiée sans vérification';
    EXCEPTION WHEN raise_exception THEN msg := msg || ' | ' || SQLERRM;
    END;
    PERFORM pg_temp.qui('ing@test');
    UPDATE phoenix.exigence SET ia_verifiee_le = now() - interval '1 day', ia_verifiee_par = 0 WHERE methode = 'IMPORT_IA';
    msg := msg || ' | ' || (SELECT (ia_verifiee_par = pg_temp.u('ing@test') AND ia_verifiee_le > now() - interval '1 minute')::text
                              FROM phoenix.exigence WHERE methode = 'IMPORT_IA');
    BEGIN
      UPDATE phoenix.exigence SET ia_verifiee_le = now() + interval '1 hour' WHERE methode = 'IMPORT_IA';
      msg := msg || ' | revérifiée';
    EXCEPTION WHEN raise_exception THEN msg := msg || ' | une seule vérification';
    END;
    PERFORM pg_temp.qui('pm@test');
    UPDATE phoenix.rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days';
    msg := msg || ' | ' || (SELECT statut FROM phoenix.rfq);
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = msg;
  EXCEPTION WHEN SQLSTATE 'P0099' THEN PERFORM set_config('test.ia_exigence', SQLERRM, true);
  END;
END $$;
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 1) = 'true',
  'v1.41 · E-172 · Exigence lue par l''IA écrite par le traitement, « à vérifier », sans auteur humain');
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 2) = 'citation figée',
  'v1.41 · La phrase lue par l''IA n''est pas modifiable');
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 3) LIKE '%exigences proposées par l''IA non vérifiées%M-202A%',
  'v1.41 · E-172 · RFQ non publiable tant qu''une exigence proposée par l''IA n''est pas vérifiée (rien ne part sans relecture)');
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 4) = 'true',
  'v1.41 · Vérification posée par la base : l''ING connecté et l''heure de la base, pas les valeurs envoyées');
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 5) = 'une seule vérification',
  'v1.41 · Une exigence de l''IA se vérifie une seule fois');
SELECT pg_temp.verifier(split_part(current_setting('test.ia_exigence'), ' | ', 6) = 'PUBLIEE',
  'v1.41 · E-172 · Exigence vérifiée : la RFQ se publie');
SELECT pg_temp.qui('pm@test');
UPDATE rfq SET statut = 'PUBLIEE', date_limite = now() + interval '21 days';
SELECT pg_temp.refus($$INSERT INTO piece_exigee (rfq_id, type_piece, fixe_par) SELECT rfq_id, 'GARANTIE', 0 FROM rfq$$,
  'Liste des pièces figée après la publication');
SELECT pg_temp.refus($$UPDATE exigence SET valeur_min = 300 WHERE caracteristique = 'EPAISSEUR_PEINTURE'$$,
  'Exigences figées après la publication');
SELECT pg_temp.verifier((SELECT publiee_par = pg_temp.u('pm@test') FROM rfq)
  AND (SELECT statut = 'EN_CONSULTATION' FROM package), 'Publication tracée ; package « en consultation »');
SELECT pg_temp.verifier(pg_temp.etape() = 'PUBLIEE 40', 'v1.26 · E-153 · RFQ publiée, aucune offre : 40 %');

-- 5. Invitations et comptes fournisseurs (sans ADM) -----------------------------
INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active)
  SELECT pg_temp.org(f), lower(f) || '@test', f, 'FOU', true FROM unnest(ARRAY['WENDAR','BRANNEC','Halvorn']) f;
INSERT INTO invitation (rfq_id, fournisseur_id, email_invite, utilisateur_id, statut, invitee_par)
  SELECT rfq_id, pg_temp.org(f), lower(f) || '@test', pg_temp.u(lower(f) || '@test'), 'ACTIVEE', 0
    FROM rfq, unnest(ARRAY['WENDAR','BRANNEC','Halvorn']) f;
SELECT pg_temp.refus($$INSERT INTO invitation (rfq_id, fournisseur_id, email_invite, invitee_par)
  SELECT rfq_id, pg_temp.org('Corvel'), 'corvel@test', 0 FROM rfq$$, 'Invitation hors panel refusée');

-- 6. Dépôt des offres, verrouillage des poids -----------------------------------
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.refus($$INSERT INTO offre (rfq_id, fournisseur_id, cree_par) SELECT rfq_id, pg_temp.org('BRANNEC'), 0 FROM rfq$$,
  'F2 · Un fournisseur ne dépose pas pour un autre');
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['WENDAR','BRANNEC','Halvorn'] LOOP
    PERFORM pg_temp.qui(lower(f) || '@test');
    INSERT INTO phoenix.offre (rfq_id, fournisseur_id, cree_par) SELECT rfq_id, pg_temp.org(f), 0 FROM phoenix.rfq;
    INSERT INTO phoenix.version_offre (offre_id, numero, fichier_id, deposee_par)
      VALUES (pg_temp.offre(f), 0, pg_temp.fver(f, f || '_V0.pdf'), 0);
    IF f <> 'Halvorn' THEN
      INSERT INTO phoenix.piece_offre (version_id, fichier_id, type_piece, deposee_par) VALUES
        (pg_temp.vder(f), pg_temp.fpiece(f, f || '_DS_rempli.xlsx', pg_temp.xlsx()), 'DATASHEET_REMPLIE', 0),
        (pg_temp.vder(f), pg_temp.fpiece(f, f || '_ITP_annote.pdf'), 'ITP_ANNOTE', 0);
    END IF;
  END LOOP;
END $$;
SELECT pg_temp.verifier(pg_temp.etape() = 'OFFRES_RECUES 50', 'v1.26 · E-153 · Offres déposées, analyse pas commencée : 50 %');
SELECT pg_temp.verifier((SELECT f.chemin_stockage ~ ('^orv-2026-cw200/mot-01/offre/org-' || pg_temp.org('WENDAR') || '/v0/[0-9a-f]{64}\.pdf$')
  FROM version_offre v JOIN fichier f USING (fichier_id) WHERE v.version_id = pg_temp.vder('WENDAR')),
  'Chemin · offre V0 de WENDAR rangée sous offre/org-<fournisseur>/v0/');
SELECT pg_temp.verifier((SELECT bool_and(f.chemin_stockage LIKE '%/offre/org-' || pg_temp.org('WENDAR') || '/v0/%')
  FROM piece_offre p JOIN fichier f USING (fichier_id) WHERE p.version_id = pg_temp.vder('WENDAR')),
  'Chemin · pièces de l''offre rangées dans le dossier de leur version');
SELECT pg_temp.refus($$INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par)
  VALUES (pg_temp.vder('Halvorn'), pg_temp.fpiece('Halvorn', 'x.pdf'), 'DATASHEET', 0)$$, 'Fournisseur : type de pièce du dossier RFQ refusé');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par)
  VALUES (pg_temp.vder('WENDAR'), pg_temp.fpiece('WENDAR', 'y.pdf'), 'GARANTIE', 0)$$, 'Un fournisseur n''ajoute pas de pièce à l''offre d''un autre');
SELECT pg_temp.refus($$INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par)
  VALUES (pg_temp.vder('BRANNEC'), pg_temp.fpiece('WENDAR', 'garantie.pdf'), 'GARANTIE', 0)$$,
  'Chemin · pièce d''BRANNEC rangée dans le dossier de WENDAR : rattachement refusé');
SELECT pg_temp.refus($$UPDATE piece_offre SET type_piece = 'GARANTIE'$$, 'Pièce d''offre non modifiable');
SELECT pg_temp.refus($$DELETE FROM piece_offre$$, 'Pièce d''offre non supprimable');
SELECT pg_temp.verifier((SELECT poids_verrouilles_le IS NULL FROM rfq), 'v1.7 · E-99 · Poids encore libres après le dépôt des offres');
SELECT pg_temp.qui('pm@test');
UPDATE critere SET poids = 0.20 WHERE ordre = 1;
UPDATE critere SET poids = 0.15 WHERE ordre = 1;
SELECT pg_temp.verifier((SELECT poids = 0.15 FROM critere WHERE ordre = 1),
  'v1.7 · E-99 · Le PM ajuste la grille après réception des offres (CR du 26/10)');

-- 7. Statuts d'offre (fragilité 3) ----------------------------------------------
SELECT pg_temp.refus($$UPDATE offre SET statut = 'ATTRIBUEE' WHERE offre_id = pg_temp.offre('WENDAR')$$,
  'F3 · Attribution directe par changement de statut refusée');
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.refus($$UPDATE offre SET statut = 'EN_CLARIFICATION' WHERE offre_id = pg_temp.offre('WENDAR')$$,
  'F3 · Un fournisseur ne change pas le statut de son offre');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE offre SET statut = 'EN_CLARIFICATION' WHERE offre_id = pg_temp.offre('BRANNEC')$$,
  'v1.29 · E-156 · Passer une offre « en clarification » sans question au fournisseur : refusé');
SELECT pg_temp.refus($$SELECT demander_clarification(pg_temp.offre('BRANNEC'), '   ')$$,
  'v1.29 · E-156 · Demande de clarification avec une question vide : refusée');
SELECT demander_clarification(pg_temp.offre('BRANNEC'), 'Merci de confirmer la classe de rendement des moteurs de pompe.');
SELECT pg_temp.verifier((SELECT statut = 'EN_CLARIFICATION' FROM offre WHERE offre_id = pg_temp.offre('BRANNEC')),
  'F3 · Transition autorisée (déposée → en clarification) par l''ING');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(m.canal = 'PRIVE' AND m.auteur_id = pg_temp.u('ing@test'))
    FROM message m WHERE m.offre_id = pg_temp.offre('BRANNEC') AND m.contenu LIKE 'Merci de confirmer la classe%'),
  'v1.29 · E-156 · La question est déposée dans le fil privé du fournisseur, au nom de l''ING, avec le changement de statut');
-- v1.30 · Messages non lus et alerte « réponse à la clarification » (améliorations 8 et 16 du 20/11)
CREATE TEMP TABLE fil30 AS SELECT rfq_id, offre_id FROM offre WHERE offre_id = pg_temp.offre('BRANNEC');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.verifier((SELECT messages_non_lus(rfq_id, 'PRIVE', offre_id) = 1 FROM fil30),
  'v1.30 · La question de clarification est un message non lu pour le fournisseur');
SELECT set_config('test.fil30_rfq', (SELECT rfq_id FROM fil30)::text, true), set_config('test.fil30_offre', (SELECT offre_id FROM fil30)::text, true),
       set_config('test.brannec', pg_temp.u('brannec@test')::text, true);
SET ROLE phoenix_api_fournisseur;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.brannec'), true);
  INSERT INTO phoenix.message (rfq_id, offre_id, canal, auteur_id, contenu)
  VALUES (current_setting('test.fil30_rfq')::bigint, current_setting('test.fil30_offre')::bigint, 'PRIVE', 0, 'Classe IE3 confirmée pour les moteurs de pompe.');
  INSERT INTO phoenix.message (rfq_id, offre_id, canal, auteur_id, contenu)
  VALUES (current_setting('test.fil30_rfq')::bigint, current_setting('test.fil30_offre')::bigint, 'PRIVE', 0, 'La fiche de rendement suit.');
  PERFORM set_config('test.abb_marques', phoenix.marquer_fil_lu(current_setting('test.fil30_rfq')::bigint, 'PRIVE', current_setting('test.fil30_offre')::bigint)::text, true);
  PERFORM set_config('test.abb_reste', phoenix.messages_non_lus(current_setting('test.fil30_rfq')::bigint, 'PRIVE', current_setting('test.fil30_offre')::bigint)::text, true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier((SELECT count(*) FROM notification n, fil30 WHERE n.type_notification = 'CLARIFICATION_REPONDUE' AND n.objet_id = fil30.offre_id
                          AND n.texte LIKE 'Réponse à la clarification · BRANNEC%')
  = (SELECT count(*) FROM affectation a, fil30 WHERE a.projet_id = projet_de_rfq(fil30.rfq_id) AND a.actif AND a.role_code IN ('ING','PM'))
  AND (SELECT count(*) > 0 FROM notification WHERE type_notification = 'CLARIFICATION_REPONDUE'),
  'v1.30 · Sous le rôle de l''API fournisseur, la réponse à la clarification prévient chaque ING et PM du projet, une fois pour deux messages');
SELECT pg_temp.verifier(current_setting('test.abb_marques') = '1' AND current_setting('test.abb_reste') = '0',
  'v1.30 · Sous le rôle de l''API fournisseur, ouvrir le fil le marque lu ; ses propres messages ne comptent jamais comme non lus');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.verifier((SELECT messages_non_lus(rfq_id, 'PRIVE', offre_id) = 2 FROM fil30),
  'v1.30 · Pour l''ING, les deux réponses du fournisseur sont non lues ; sa propre question ne compte pas');
SELECT pg_temp.refus($$INSERT INTO lecture_fil (utilisateur_id, rfq_id, canal, offre_id, dernier_message_id)
  SELECT pg_temp.u('brannec@test'), rfq_id, 'PRIVE', offre_id, (SELECT max(message_id) FROM message WHERE offre_id = fil30.offre_id) FROM fil30$$,
  'v1.30 · Le repère de lecture d''un fil est propre à chaque compte : l''ING ne pose pas celui du fournisseur');
SELECT pg_temp.refus($$INSERT INTO lecture_fil (utilisateur_id, rfq_id, canal, offre_id, dernier_message_id)
  SELECT pg_temp.u('ing@test'), rfq_id, 'INTERNE', offre_id, (SELECT max(message_id) FROM message WHERE offre_id = fil30.offre_id AND canal = 'PRIVE') FROM fil30$$,
  'v1.30 · Le message lu appartient au fil : un message privé ne marque pas le fil interne');
SELECT marquer_fil_lu(rfq_id, 'PRIVE', offre_id) FROM fil30;
UPDATE lecture_fil SET dernier_message_id = (SELECT min(message_id) FROM message m, fil30 WHERE m.offre_id = fil30.offre_id AND m.canal = 'PRIVE')
 WHERE utilisateur_id = pg_temp.u('ing@test');
SELECT pg_temp.verifier((SELECT messages_non_lus(rfq_id, 'PRIVE', offre_id) = 0 FROM fil30),
  'v1.30 · Le repère de lecture n''avance qu''en avant : le ramener en arrière ne fait pas réapparaître de non lus');
SELECT pg_temp.refus($$UPDATE offre SET fournisseur_id = pg_temp.org('Corvel') WHERE offre_id = pg_temp.offre('BRANNEC')$$,
  'F3 · Seul le statut d''une offre peut évoluer');

-- 8. Extraction (traitement automatique) et validation ING ----------------------
SELECT set_config('phoenix.utilisateur_id', '', true);   -- programme Python, sans utilisateur
INSERT INTO valeur_extraite (version_id, champ, trouve)
  SELECT v.version_id, 'PRIX_TOTAL', false FROM version_offre v WHERE v.offre_id = pg_temp.offre('BRANNEC');
SELECT pg_temp.refus($$INSERT INTO valeur_extraite (version_id, champ, trouve, valeur_brute)
  SELECT version_id, 'DEVISE', false, 'EUR' FROM version_offre LIMIT 1$$, 'Champ « non trouvé » sans valeur inventée');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$UPDATE valeur_extraite SET valeur_validee = '91900', statut = 'CORRIGEE' WHERE NOT trouve$$,
  'v1.25 · Le PM valide aussi les valeurs extraites');
SELECT pg_temp.qui('ing@test');
UPDATE valeur_extraite SET valeur_validee = '91900', statut = 'CORRIGEE', validee_par = pg_temp.u('pm@test') WHERE NOT trouve;
SELECT pg_temp.verifier((SELECT validee_par = pg_temp.u('ing@test') FROM valeur_extraite),
  'F1 · Auteur de la validation imposé (ING connecté, pas l''id envoyé)');
-- 8 sexies. v1.34 · Extraction par l'IA, contrôlée par Python (N50, E-124) ---------------------------
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service de traitement, sans utilisateur
SELECT pg_temp.refus($$INSERT INTO valeur_extraite (version_id, champ, trouve, valeur_brute, page_source, source)
  VALUES (pg_temp.vder('Halvorn'), 'INCOTERM', true, 'DAP Antwerpen', 2, 'IA')$$,
  'v1.34 · E-124 · Une valeur de l''IA sans contrôle de Python est refusée');
SELECT pg_temp.refus($$INSERT INTO valeur_extraite (version_id, champ, trouve, source, controle)
  VALUES (pg_temp.vder('Halvorn'), 'INCOTERM', false, 'IA', 'A_VERIFIER')$$,
  'v1.34 · « Non trouvé » vient toujours de Python : l''IA n''écrit que ce qu''elle a lu');
SELECT pg_temp.refus($$INSERT INTO valeur_extraite (version_id, champ, trouve, valeur_brute, page_source, valeur_python)
  VALUES (pg_temp.vder('Halvorn'), 'INCOTERM', true, 'DAP Antwerpen', 2, 'DAP Antwerpen')$$,
  'v1.34 · Une valeur de Python seul ne porte ni « valeur Python » ni citation de l''IA');
SELECT pg_temp.verifier(pg_temp.essai($$INSERT INTO valeur_extraite (version_id, champ, trouve, valeur_brute, page_source, source, controle, valeur_python, citation)
  VALUES (pg_temp.vder('Halvorn'), 'INCOTERM', true, 'DAP Antwerpen', 2, 'IA', 'CONCORDANTE', 'DAP Antwerpen', 'Delivery: DAP Antwerpen (Incoterms 2020)')$$,
  $$SELECT source || ' ' || controle || ' ' || statut FROM valeur_extraite WHERE version_id = pg_temp.vder('Halvorn') AND champ = 'INCOTERM'$$)
  = 'IA CONCORDANTE A_VALIDER', 'v1.34 · E-124 · Valeur de l''IA concordante avec Python : acceptée, et toujours « à valider » par l''ING');
SELECT pg_temp.verifier(pg_temp.essai($$INSERT INTO analyse_ia (version_id, modele, hebergement, resume) VALUES (pg_temp.vder('Halvorn'), 'modele-essai', 'LOCAL', 'Offre de moteurs IE3.');
  INSERT INTO ecart_ia (version_id, numero, gravite, description, page_offre) VALUES (pg_temp.vder('Halvorn'), 1, 'BLOQUANT', 'Rendement IE3 au lieu de IE4', 3)$$,
  $$SELECT count(*)::text FROM ecart_ia WHERE version_id = pg_temp.vder('Halvorn')$$) = '1',
  'v1.34 · Analyse et écart proposés par l''IA rangés à part de la grille');
SELECT pg_temp.accepte($$INSERT INTO analyse_ia (version_id, modele, hebergement, resume) VALUES (pg_temp.vder('Halvorn'), 'modele-essai', 'UE', 'Offre de moteurs.')$$,
  'v1.39 · E-184 · Projet CONFIDENTIAL : analyse par l''IA hébergée (Azure UE) acceptée');
INSERT INTO analyse_ia (version_id, modele, hebergement, resume) VALUES (pg_temp.vder('Halvorn'), 'modele-essai', 'LOCAL', 'Offre de moteurs.');
SELECT pg_temp.refus($$UPDATE analyse_ia SET resume = 'Offre recommandée' WHERE version_id = pg_temp.vder('Halvorn')$$,
  'v1.34 · TR-26 · Une analyse de l''IA n''est jamais modifiée après coup');
SELECT pg_temp.refus($$INSERT INTO analyse_ia (version_id, modele, hebergement, resume) VALUES (pg_temp.vder('BRANNEC'), 'modele-essai', 'MONDE', 'x')$$,
  'v1.34 · D-28 · Hébergement de l''IA limité au local ou à l''UE');
DO $$
DECLARE msg text;
BEGIN
  BEGIN
    PERFORM pg_temp.qui('pm@test');
    UPDATE phoenix.projet SET classification = 'SECRET' WHERE projet_id = phoenix.projet_de_rfq(phoenix.rfq_de_version(pg_temp.vder('BRANNEC')));
    PERFORM set_config('phoenix.utilisateur_id', '', true);
    BEGIN
      INSERT INTO phoenix.analyse_ia (version_id, modele, hebergement, resume) VALUES (pg_temp.vder('BRANNEC'), 'modele-essai', 'UE', 'x');
      msg := 'accepté';
    EXCEPTION WHEN raise_exception THEN msg := SQLERRM;
    END;
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = msg;
  EXCEPTION WHEN SQLSTATE 'P0099' THEN PERFORM set_config('test.ia_secret', SQLERRM, true);
  END;
END $$;
SELECT pg_temp.verifier(current_setting('test.ia_secret') LIKE '%SECRET n''est jamais envoyé à l''IA%',
  'v1.34 · C-05 · Un projet SECRET n''est jamais envoyé à l''IA : la base refuse son résultat');
SELECT pg_temp.verifier(has_table_privilege('phoenix_traitement', 'phoenix.analyse_ia', 'INSERT')
  AND has_table_privilege('phoenix_api', 'phoenix.ecart_ia', 'SELECT') AND NOT has_table_privilege('phoenix_api', 'phoenix.ecart_ia', 'INSERT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.analyse_ia', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.ecart_ia', 'SELECT'),
  'v1.34 · Analyse de l''IA écrite par le traitement seul, lue par les internes, fermée à l''API fournisseur');
SELECT pg_temp.verifier(has_table_privilege('phoenix_api', 'phoenix.v_kpi_ia', 'SELECT')
  AND has_table_privilege('phoenix_api', 'phoenix.v_qualite_extraction_source', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.v_kpi_ia', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.v_qualite_extraction_source', 'SELECT')
  AND (SELECT nb_analyses = 1 AND lecture = 'TEXTE' FROM v_kpi_ia WHERE modele = 'modele-essai'),
  'v1.34 · Indicateurs de l''IA (durée, qualité par source) lus par les internes, fermés à l''API fournisseur');
SELECT pg_temp.extraire(pg_temp.vder('WENDAR'), 'WENDAR', 'SIM/WENDAR/EU/2026-2214', '2026-10-01', '72800', 'DDP Antwerpen', '15 weeks');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.verifier((SELECT string_agg(fournisseur || '=' || complete, ' ' ORDER BY fournisseur) FROM v_completude_offre)
  = 'BRANNEC=false Halvorn=false WENDAR=true', 'Complétude : WENDAR complète ; BRANNEC (6 informations) et Halvorn (pièces) signalées');
SELECT pg_temp.verifier((SELECT manques @> ARRAY['pièce : DATASHEET_REMPLIE','pièce : ITP_ANNOTE']
  FROM v_completude_offre WHERE fournisseur = 'Halvorn'), 'Complétude : pièces manquantes nommées (Halvorn)');
SELECT pg_temp.verifier((SELECT nb_valeurs = 8 AND pct_non_trouve = 12.5 AND pct_corrige = 12.5 FROM v_qualite_extraction),
  'D4 · Qualité d''extraction mesurée : 12,5 % non trouvé, 12,5 % corrigé');

-- 8 ter. Valeurs offertes (datasheets remplies, import Python) et comparaison ----
SELECT set_config('phoenix.utilisateur_id', '', true);
INSERT INTO valeur_offre (version_id, exigence_id, trouve, valeur_texte, valeur_num, unite, source, methode)
  SELECT pg_temp.vder(x.f), e.exigence_id, true, x.t, x.n, e.unite, 'datasheet remplie', 'IMPORT_EXCEL'
    FROM exigence e JOIN composant k USING (composant_id)
    JOIN (VALUES ('WENDAR','PUISSANCE_NOMINALE',NULL,55), ('WENDAR','INDICE_PROTECTION','IP66',NULL),
                 ('WENDAR','SYSTEME_PEINTURE','C5',NULL), ('WENDAR','EPAISSEUR_PEINTURE',NULL,330),
                 ('Halvorn','PUISSANCE_NOMINALE',NULL,55), ('Halvorn','INDICE_PROTECTION','IP65',NULL),
                 ('Halvorn','SYSTEME_PEINTURE','C4',NULL), ('Halvorn','EPAISSEUR_PEINTURE',NULL,240)) x(f, c, t, n)
      ON x.c = e.caracteristique
   WHERE k.tag = 'M-201A';
SELECT pg_temp.refus($$INSERT INTO valeur_offre (version_id, exigence_id, trouve, valeur_texte, methode)
  SELECT pg_temp.vder('BRANNEC'), exigence_id, true, 'IP66', 'SAISIE' FROM exigence LIMIT 1$$,
  'Saisie manuelle d''une valeur offerte sans utilisateur refusée');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$UPDATE valeur_offre SET statut = 'VALIDEE'$$, 'v1.25 · Le PM valide aussi les valeurs offertes');
SELECT pg_temp.qui('ing@test');
UPDATE valeur_offre SET statut = 'VALIDEE' WHERE version_id = pg_temp.vder('WENDAR');
SELECT pg_temp.verifier((SELECT string_agg(caracteristique || '=' || conformite, ' ' ORDER BY caracteristique)
  FROM v_comparaison WHERE fournisseur = 'Halvorn' AND tag = 'M-201A')
  = 'EPAISSEUR_PEINTURE=NON_CONFORME INDICE_PROTECTION=NON_CONFORME PUISSANCE_NOMINALE=CONFORME SYSTEME_PEINTURE=NON_CONFORME',
  'Comparaison Halvorn M-201A : IP65, C4 et 240 µm non conformes (comme ORV-SIM-MOT-01)');
SELECT pg_temp.verifier((SELECT bool_and(conformite = 'CONFORME') FROM v_comparaison WHERE fournisseur = 'WENDAR' AND tag = 'M-201A')
  AND (SELECT count(*) = 11 FROM v_comparaison WHERE fournisseur = 'WENDAR' AND conformite = 'NON_TROUVE'),
  'Comparaison WENDAR M-201A conforme ; 11 valeurs non lues affichées « non trouvé »');
-- v1.32 · Tolérance dans la comparaison (ticket #109, exemple d’Orvaine : 1 500 ± 5 % → 1 453). Les exigences
-- sont figées depuis la publication : chaque essai écarte la règle le temps d'une mesure, puis tout est annulé.
CREATE TEMP VIEW puissance_m201a AS
  SELECT string_agg(fournisseur || '=' || conformite || ' ' || COALESCE(ecart_pct::text, '-'), ' ' ORDER BY fournisseur) AS r
    FROM v_comparaison WHERE tag = 'M-201A' AND caracteristique = 'PUISSANCE_NOMINALE' AND fournisseur IN ('Halvorn','WENDAR');
CREATE FUNCTION pg_temp.tolerance(tol numeric, halvorn numeric, wendar numeric) RETURNS text LANGUAGE sql AS $f$
  SELECT format($$ALTER TABLE exigence DISABLE TRIGGER b_regle; ALTER TABLE valeur_offre DISABLE TRIGGER USER;
    UPDATE exigence SET tolerance_pct = %s WHERE caracteristique = 'PUISSANCE_NOMINALE'
       AND composant_id = (SELECT composant_id FROM composant WHERE tag = 'M-201A');
    UPDATE valeur_offre SET valeur_num = (CASE WHEN version_id = pg_temp.vder('Halvorn') THEN %s ELSE %s END)::numeric,
           valeur_validee_num = NULL
     WHERE exigence_id = (SELECT exigence_id FROM exigence e JOIN composant k USING (composant_id)
                           WHERE k.tag = 'M-201A' AND e.caracteristique = 'PUISSANCE_NOMINALE')
       AND version_id IN (pg_temp.vder('Halvorn'), pg_temp.vder('WENDAR'));
    ALTER TABLE exigence ENABLE TRIGGER b_regle; ALTER TABLE valeur_offre ENABLE TRIGGER USER$$,
    COALESCE(tol::text, 'NULL'), halvorn, wendar)
$f$;
SELECT pg_temp.verifier(pg_temp.essai(pg_temp.tolerance(5, 53.5, 52.25), 'SELECT r FROM puissance_m201a')
  = 'Halvorn=TOLERANCE -2.7 WENDAR=TOLERANCE -5.0',
  'v1.32 · 55 kW ± 5 % : 53,5 kW (−2,7 %) et 52,25 kW (−5,0 %, borne incluse) sont « dans la tolérance », jamais conformes');
SELECT pg_temp.verifier(pg_temp.essai(pg_temp.tolerance(5, 52, 55), 'SELECT r FROM puissance_m201a')
  = 'Halvorn=NON_CONFORME -5.5 WENDAR=CONFORME -',
  'v1.32 · 55 kW ± 5 % : 52 kW (−5,5 %) reste non conforme ; la valeur exacte reste conforme, sans écart');
SELECT pg_temp.verifier(pg_temp.essai(pg_temp.tolerance(NULL, 53.5, 55), 'SELECT r FROM puissance_m201a')
  = 'Halvorn=NON_CONFORME -2.7 WENDAR=CONFORME -',
  'v1.32 · Sans tolérance, la règle stricte reste : 53,5 kW non conforme, l''écart au seuil est affiché');
SELECT pg_temp.verifier(pg_temp.essai(pg_temp.tolerance(10, 55, 56) || $$;
    ALTER TABLE exigence DISABLE TRIGGER b_regle;
    UPDATE exigence SET operateur = 'MAX', valeur_max = 50, valeur_min = NULL WHERE caracteristique = 'PUISSANCE_NOMINALE'
       AND composant_id = (SELECT composant_id FROM composant WHERE tag = 'M-201A');
    ALTER TABLE exigence ENABLE TRIGGER b_regle$$, 'SELECT r FROM puissance_m201a')
  = 'Halvorn=TOLERANCE 10.0 WENDAR=NON_CONFORME 12.0',
  'v1.32 · Seuil maximal 50 ± 10 % : 55 (+10 %, borne incluse) dans la tolérance, 56 (+12 %) non conforme');
SELECT pg_temp.verifier(pg_temp.essai($$ALTER TABLE exigence DISABLE TRIGGER b_regle;
    UPDATE exigence SET visible_fournisseur = false WHERE caracteristique = 'PUISSANCE_NOMINALE'
       AND composant_id = (SELECT composant_id FROM composant WHERE tag = 'M-201A');
    ALTER TABLE exigence ENABLE TRIGGER b_regle$$,
    $$SELECT (count(*) FILTER (WHERE caracteristique = 'PUISSANCE_NOMINALE') = 0 AND count(*) > 0)::text
        FROM v_comparaison WHERE tag = 'M-201A'$$) = 'true',
  'v1.32 · Une exigence interne sort de la comparaison : aucune valeur n''est attendue du fournisseur');
SELECT pg_temp.refus($$ALTER TABLE exigence DISABLE TRIGGER b_regle;
    UPDATE exigence SET visible_fournisseur = false WHERE caracteristique = 'PUISSANCE_NOMINALE'
       AND composant_id = (SELECT composant_id FROM composant WHERE tag = 'M-201A');
    ALTER TABLE exigence ENABLE TRIGGER b_regle;
    INSERT INTO ecart (version_id, exigence_id, clause, description, gravite, cree_par)
      SELECT pg_temp.vder('Halvorn'), e.exigence_id, 'x', 'x', 'MINEUR', 0 FROM exigence e JOIN composant k USING (composant_id)
       WHERE k.tag = 'M-201A' AND e.caracteristique = 'PUISSANCE_NOMINALE'$$,
  'v1.32 · Aucun écart (envoyé au fournisseur) ne peut citer une exigence interne');
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.exigence', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.v_comparaison', 'SELECT'),
  'v1.32 · L''API fournisseur ne lit ni les exigences (internes ou non, tolérances comprises) ni la comparaison');

-- 8 quinquies. v1.33 · Prix détaillé par ligne (ticket #109, P1-1) -----------------
-- WENDAR chiffre sa V0 : deux moteurs, le transport et des pièces de rechange (frais du package, sans composant).
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 1, NULL, 'Transport', 0, 100, 'EUR', 0)$$, 'v1.33 · Ligne de prix à quantité nulle refusée');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 1, NULL, 'Transport', 1, -5, 'EUR', 0)$$, 'v1.33 · Prix unitaire négatif refusé');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 1, NULL, 'Transport', 1, 100, 'EUR', 0), (pg_temp.vder('WENDAR'), 2, NULL, 'Essais', 1, 100, 'USD', 0)$$,
  'v1.33 · Une seule devise par version d''offre');
INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  SELECT pg_temp.vder('WENDAR'), n, (SELECT composant_id FROM composant WHERE tag = t), l, q, p, 'EUR', 0
    FROM (VALUES (1, 'M-201A', 'Moteur ventilateur 55 kW', 1, 7250.50), (2, 'M-202A', 'Moteur pompe 160 kW', 1, 15400),
                 (3, NULL, 'Transport DAP Bakou', 1, 1850), (4, NULL, 'Pièces de rechange (roulements)', 2.5, 249.80)) v(n, t, l, q, p);
SELECT pg_temp.verifier((SELECT montant = 624.50 AND cree_par = pg_temp.u('wendar@test') FROM ligne_prix WHERE version_id = pg_temp.vder('WENDAR') AND numero = 4)
  AND (SELECT total = 25125.00 AND nb_lignes = 4 AND devise = 'EUR' FROM v_total_offre WHERE version_id = pg_temp.vder('WENDAR')),
  'v1.33 · Montant de chaque ligne et total calculés par la base (2,5 × 249,80 = 624,50 ; total 25 125,00 EUR), auteur imposé');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 5, NULL, 'Documentation', 1, 300, 'EUR', 0)$$,
  'v1.33 · Lignes déposées en une fois : une ligne ajoutée plus tard sur la même version est refusée (nouvelle version)');
SELECT pg_temp.refus($$UPDATE ligne_prix SET prix_unitaire = 1 WHERE version_id = pg_temp.vder('WENDAR')$$,
  'v1.33 · Une ligne de prix déposée ne se modifie pas');
SELECT pg_temp.refus($$DELETE FROM ligne_prix WHERE version_id = pg_temp.vder('WENDAR')$$,
  'v1.33 · Une ligne de prix déposée ne se supprime pas');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 9, NULL, 'x', 1, 1, 'EUR', 0)$$,
  'v1.33 · Un fournisseur ne chiffre jamais l''offre d''un concurrent');
SELECT pg_temp.refus($$SELECT pg_temp.qui('pm@test');
    INSERT INTO package (projet_id, code_package, type_package, nom, cree_par) SELECT projet_id, 'FAN-99', 'FAN', 'Autre package', 0 FROM projet;
    SELECT pg_temp.qui('ing@test');
    INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
      SELECT package_id, projet_id, 'F-999', 'Ventilateur d''un autre package', 0 FROM package WHERE code_package = 'FAN-99';
    SELECT pg_temp.qui('brannec@test');
    INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
      SELECT pg_temp.vder('BRANNEC'), 1, composant_id, 'x', 1, 1, 'EUR', 0 FROM composant WHERE tag = 'F-999'$$,
  'v1.33 · Ligne de prix sur un composant d''un autre package : refusée');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.accepte($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('Halvorn'), 1, NULL, 'Offre globale', 1, 61000, 'EUR', 0)$$,
  'v1.33 · L''ING du projet chiffre à la place d''un fournisseur qui refuse le portail (V-12)');
-- Sous le compte réel de l'API fournisseur : chacun ne lit que ses lignes, et que les composants de ses consultations
SELECT set_config('test.wendar', pg_temp.u('wendar@test')::text, true), set_config('test.brannec', pg_temp.u('brannec@test')::text, true);
SET ROLE phoenix_api_fournisseur;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.wendar'), true);
  PERFORM set_config('test.weg_lignes', (SELECT count(*) FROM phoenix.ligne_prix)::text || ' ' || (SELECT total FROM phoenix.v_total_offre)::text, true);
  PERFORM set_config('test.weg_composants', (SELECT count(*) FROM phoenix.v_composant_a_chiffrer)::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.brannec'), true);
  PERFORM set_config('test.abb_lignes', (SELECT count(*) FROM phoenix.ligne_prix)::text || ' ' || (SELECT count(*) FROM phoenix.v_total_offre)::text, true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.weg_lignes') = '4 25125.00' AND current_setting('test.abb_lignes') = '0 0',
  'v1.33 · Sous le rôle de l''API fournisseur, WENDAR lit ses 4 lignes et son total ; BRANNEC ne voit rien des prix de WENDAR');
SELECT pg_temp.verifier(current_setting('test.weg_composants') = '6'
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.composant', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.ligne_prix', 'UPDATE')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.ligne_prix', 'DELETE'),
  'v1.33 · Le fournisseur lit les 6 composants de sa consultation par la vue, jamais la table ; il ne modifie ni ne supprime une ligne');
SELECT set_config('test.ing', pg_temp.u('ing@test')::text, true);
SET ROLE phoenix_api;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  PERFORM set_config('test.ing_lignes', (SELECT count(*) FROM phoenix.ligne_prix)::text, true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.ing_lignes') = '4',
  'v1.33 · Sous le rôle de l''API interne, l''ING lit les lignes de prix de l''offre');

-- 8 quater. Écarts : la pratique de l'offre commentée, sans le fichier (E-36) ---
INSERT INTO ecart (version_id, exigence_id, clause, description, gravite, cree_par)
  SELECT pg_temp.vder('Halvorn'), e.exigence_id, x.cl, x.d, 'MAJEUR', 0
    FROM exigence e JOIN composant k USING (composant_id)
    JOIN (VALUES ('INDICE_PROTECTION','RFQ art. 3 — IP protection','IP65 offered on M-201 instead of IP66. IP66 available as option 3.6.'),
                 ('SYSTEME_PEINTURE','RFQ art. 3 — coating','ISO 12944 C4 at 240 µm offered on M-201 instead of C5 at 320 µm. C5 available as option 3.6.')) x(c, cl, d)
      ON x.c = e.caracteristique
   WHERE k.tag = 'M-201A';
INSERT INTO ecart (version_id, clause, description, gravite, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 'RFQ art. 4 / ITP items 033-034',
          'Existing type test reports offered in lieu of a new witnessed temperature rise and efficiency test.', 'MAJEUR', 0);
SELECT pg_temp.verifier((SELECT manques @> ARRAY['écart non levé : RFQ art. 3 — IP protection'] FROM v_completude_offre WHERE fournisseur = 'Halvorn')
  AND (SELECT complete FROM v_completude_offre WHERE fournisseur = 'WENDAR'),
  'Écart non levé sur exigence non négociable : offre signalée incomplète (Halvorn) ; écart ordinaire sans effet (WENDAR)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$INSERT INTO ecart (version_id, clause, description, gravite, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 'x', 'x', 'MINEUR', 0)$$, 'v1.25 · Le PM enregistre aussi un écart');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE ecart SET statut = 'ENVOYE' WHERE clause LIKE 'RFQ art. 4%'$$,
  'Écart envoyé sans message du canal privé : refusé');
INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
  SELECT rfq_id, offre_id, 'PRIVE', 0, 'Écart RFQ art. 4 : merci de chiffrer un essai témoin neuf' FROM offre WHERE offre_id = pg_temp.offre('WENDAR');
UPDATE ecart SET statut = 'ENVOYE', message_id = (SELECT max(message_id) FROM message) WHERE clause LIKE 'RFQ art. 4%';
UPDATE ecart SET statut = 'ACCEPTE', commentaire = 'Option 3.6 retenue (essai témoin neuf)' WHERE clause LIKE 'RFQ art. 4%';
SELECT pg_temp.verifier((SELECT statut = 'ACCEPTE' AND message_id IS NOT NULL AND traite_par = pg_temp.u('ing@test')
  FROM ecart WHERE clause LIKE 'RFQ art. 4%'), 'Écart envoyé en canal privé puis accepté, message conservé');
SELECT pg_temp.refus($$UPDATE ecart SET statut = 'OUVERT' WHERE clause LIKE 'RFQ art. 4%'$$, 'Écart clos : transition interdite');
SELECT pg_temp.refus($$UPDATE ecart SET description = 'réécrit' WHERE clause LIKE 'RFQ art. 3%'$$, 'Description d''un écart non modifiable');
SELECT pg_temp.refus($$DELETE FROM ecart$$, 'Écart non supprimable');

-- 8 bis. Prix normalisé (D1), saisi par le PM avec justification (v1.23, E-145 remplace E-41) ----------------
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par)
  VALUES (pg_temp.vder('WENDAR'), 72800, 'x', pg_temp.u('pm@test'))$$, 'v1.23 · E-145 · Prix normalisé saisi par le PM uniquement : l''ING est refusé');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par)
  VALUES (pg_temp.vder('WENDAR'), 72800, ' ', 0)$$, 'Prix normalisé sans justification refusé');
INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par) VALUES
  (pg_temp.vder('WENDAR'), 72800, 'DDP Antwerpen, périmètre de base conforme, aucune option obligatoire à ajouter', 0),
  (pg_temp.vder('BRANNEC'), 91900, 'DDP Antwerpen, périmètre de base conforme', 0),
  (pg_temp.vder('Halvorn'), 89000, '83 300 + option 3.6 (IP66 + C5, exigence non négociable) 5 700', 0);
SELECT pg_temp.verifier((SELECT saisi_par = pg_temp.u('pm@test') FROM prix_normalise WHERE montant_eur = 89000),
  'Prix normalisé : Halvorn ramené à 89 000 EUR (option obligatoire ajoutée), auteur imposé');
SELECT pg_temp.verifier(pg_temp.etape() = 'ANALYSE 60', 'v1.26 · E-153 · Premier prix normalisé ou première note : analyse, 60 %');

-- 9. Messagerie -----------------------------------------------------------------
INSERT INTO message (rfq_id, canal, auteur_id, contenu) SELECT rfq_id, 'GENERAL', 0, 'Annonce à tous les invités' FROM rfq;
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, canal, auteur_id, contenu) SELECT rfq_id, 'GENERAL', 0, 'Q' FROM rfq$$,
  'Fournisseur sans écriture dans le canal général');
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
  SELECT rfq_id, offre_id, 'INTERNE', 0, 'x' FROM offre WHERE offre_id = pg_temp.offre('WENDAR')$$, 'Fournisseur exclu du canal interne');
INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
  SELECT rfq_id, offre_id, 'PRIVE', pg_temp.u('ing@test'), 'Précision' FROM offre WHERE offre_id = pg_temp.offre('WENDAR');
SELECT pg_temp.verifier((SELECT auteur_id = pg_temp.u('wendar@test') FROM message WHERE canal = 'PRIVE' AND contenu = 'Précision'),
  'F1 · Message signé du compte connecté, pas de l''auteur envoyé');
INSERT INTO piece_jointe (message_id, fichier_id)
  SELECT message_id, pg_temp.fpj(message_id, 'Precision WENDAR.pdf') FROM message WHERE contenu = 'Précision';
SELECT pg_temp.verifier((SELECT f.chemin_stockage ~ ('^orv-2026-cw200/mot-01/message/m-' || pj.message_id || '/[0-9a-f]{64}\.pdf$')
  FROM piece_jointe pj JOIN fichier f USING (fichier_id)), 'Chemin · pièce jointe rangée sous message/m-<message>/');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
  SELECT rfq_id, offre_id, 'PRIVE', 0, 'x' FROM offre WHERE offre_id = pg_temp.offre('WENDAR')$$,
  'Fournisseur A exclu du canal privé du fournisseur B');
SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, canal, auteur_id, contenu) SELECT rfq_id, 'GENERAL', 0, 'x' FROM rfq$$,
  'F2 · Ingénieur non affecté exclu de la messagerie du projet');
SELECT pg_temp.refus($$UPDATE message SET contenu = 'modifié'$$, 'Message non modifiable');

-- 10. Notation et top 3 (notes du fichier Orvaine ORV-SIM-MOT-01) ----------------
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$INSERT INTO note (version_id, critere_id, note, origine, justification, saisie_par)
  SELECT v.version_id, c.critere_id, 5, 'SAISIE_ING', 'x', pg_temp.u('ing@test') FROM version_offre v, critere c LIMIT 1$$,
  'v1.25 · Le PM note aussi les offres');
SELECT pg_temp.verifier((SELECT poids_verrouilles_le IS NULL FROM rfq), 'v1.25 · Note du PM annulée : pas encore de première note');
UPDATE critere SET poids = 0.10 WHERE ordre = 1;
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO note (version_id, critere_id, note, origine, justification, saisie_par)
  SELECT v.version_id, c.critere_id, 4, 'SAISIE_ING', 'x', 0 FROM version_offre v, critere c LIMIT 1$$,
  'v1.7 · E-99 · Notation refusée tant que la somme des poids ne vaut pas 1');
SELECT pg_temp.qui('pm@test');
UPDATE critere SET poids = 0.15 WHERE ordre = 1;
SELECT pg_temp.qui('ing@test');
INSERT INTO note (version_id, critere_id, note, origine, justification, saisie_par)
  SELECT v.version_id, c.critere_id, s.note, 'SAISIE_ING', 'ORV-SIM-MOT-01', 0
    FROM (VALUES ('BRANNEC',1,5),('BRANNEC',2,5),('BRANNEC',3,4),('BRANNEC',4,3),('BRANNEC',5,5),('BRANNEC',6,5),('BRANNEC',7,2),
                 ('Halvorn',1,2),('Halvorn',2,0),('Halvorn',3,3),('Halvorn',4,4),('Halvorn',5,3),('Halvorn',6,2),('Halvorn',7,1),
                 ('WENDAR',1,4),('WENDAR',2,5),('WENDAR',3,5),('WENDAR',4,5),('WENDAR',5,4),('WENDAR',6,3),('WENDAR',7,5)) s(f, ordre, note)
    JOIN version_offre v ON v.offre_id = pg_temp.offre(s.f)
    JOIN critere c ON c.ordre = s.ordre;
SELECT pg_temp.verifier(
  (SELECT string_agg(fournisseur || '=' || score_sur_5 || '#' || rang, ' ' ORDER BY rang) FROM v_classement)
  = 'WENDAR=4.55#1 BRANNEC=4.15#2 Halvorn=2.05#3', 'Top 3 identique à la grille Orvaine : WENDAR 4,55 · BRANNEC 4,15 · Halvorn 2,05');
SELECT pg_temp.verifier((SELECT poids_verrouilles_le IS NOT NULL FROM rfq), 'v1.25 · Date de la première note posée par la base (information, la grille reste modifiable)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$UPDATE critere SET poids = 0.25 WHERE ordre = 1$$, 'v1.25 · Poids encore modifiables après la première note (remplace E-99)');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.accepte($$UPDATE critere SET libelle = 'Delivery schedule (weeks)' WHERE ordre = 7$$, 'v1.25 · L''ING renomme un critère après la première note');
SELECT pg_temp.refus($$DELETE FROM critere WHERE ordre = 1$$, 'v1.25 · Un critère déjà noté ne se retire pas (on change son poids ou son libellé)');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.qui('ing@test');

-- 10 ter. v1.36 · L'IA aide à noter et explique le classement, l'humain note et choisit (E-172, E-173) -----
CREATE TEMP TABLE classement0 AS
  SELECT string_agg(fournisseur || '=' || score_sur_5 || '#' || rang, ' ' ORDER BY rang) AS c FROM v_classement;
SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$SELECT demander_ia_rfq((SELECT rfq_id FROM rfq), 'EXPLICATION_CLASSEMENT_IA')$$,
  'v1.36 · E-172 · Un ingénieur non affecté au projet ne demande rien à l''IA');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$SELECT demander_ia_rfq((SELECT rfq_id FROM rfq), 'CLASSER_LES_OFFRES')$$,
  'v1.36 · E-172 · Seules deux demandes existent : notes proposées et classement expliqué (jamais un classement par l''IA)');
SELECT pg_temp.verifier(pg_temp.essai(
  $$SELECT demander_ia_rfq((SELECT rfq_id FROM rfq), 'EXPLICATION_CLASSEMENT_IA')$$,
  $$SELECT demander_ia_rfq((SELECT rfq_id FROM rfq), 'EXPLICATION_CLASSEMENT_IA') || ' ' || count(*)
      FROM travail WHERE type_travail = 'EXPLICATION_CLASSEMENT_IA' AND statut = 'EN_ATTENTE'$$) = 'DEJA_DEMANDE 1',
  'v1.36 · E-172 · L''ING demande l''explication du classement : un travail en file, jamais deux à la fois');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.verifier(pg_temp.essai(
  $$SELECT demander_ia_rfq((SELECT rfq_id FROM rfq), 'SUGGESTION_NOTES_IA')$$,
  $$SELECT count(*)::text FROM travail WHERE type_travail = 'SUGGESTION_NOTES_IA' AND rfq_id = (SELECT rfq_id FROM rfq) AND fichier_id IS NULL$$) = '1',
  'v1.36 · E-172 · Le PM demande les notes proposées : un travail sur la RFQ, sans fichier');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO travail (type_travail, rfq_id) SELECT 'SUGGESTION_NOTES_IA', rfq_id FROM rfq$$,
  'v1.36 · Un travail sur une RFQ n''est créé que par la base (demander_ia_rfq)');

SELECT set_config('phoenix.utilisateur_id', '', true);   -- service de traitement, sans utilisateur
SELECT pg_temp.verifier(pg_temp.essai(
  $$INSERT INTO suggestion_note_ia (version_id, critere_id, note_suggeree, justification, citation, page_offre, modele, hebergement)
      SELECT pg_temp.vder('Halvorn'), critere_id, 1.5, 'Rendement IE2 offert pour IE3 demandé.', NULL, NULL, 'modele-essai', 'LOCAL'
        FROM critere WHERE ordre = 1$$,
  $$SELECT (SELECT count(*) FROM suggestion_note_ia)::text || ' '
           || (SELECT string_agg(fournisseur || '=' || score_sur_5 || '#' || rang, ' ' ORDER BY rang) FROM v_classement)$$)
  = '1 ' || (SELECT c FROM classement0),
  'v1.36 · E-172 · Note proposée par l''IA rangée à part : le score et le top 3 ne bougent pas');
SELECT pg_temp.refus($$INSERT INTO suggestion_note_ia (version_id, critere_id, note_suggeree, justification, modele, hebergement)
  SELECT pg_temp.vder('Halvorn'), critere_id, 4.3, 'x', 'modele-essai', 'LOCAL' FROM critere WHERE ordre = 2$$,
  'v1.36 · Note proposée de 0 à 5, au demi-point (4,3 refusé)');
SELECT pg_temp.accepte($$INSERT INTO suggestion_note_ia (version_id, critere_id, note_suggeree, justification, modele, hebergement)
  SELECT pg_temp.vder('Halvorn'), critere_id, 3, 'x', 'modele-essai', 'UE' FROM critere WHERE ordre = 2$$,
  'v1.39 · E-184 · Projet CONFIDENTIAL : note proposée par l''IA hébergée (Azure UE) acceptée');
INSERT INTO suggestion_note_ia (version_id, critere_id, note_suggeree, justification, modele, hebergement)
  SELECT pg_temp.vder('Halvorn'), critere_id, 1.5, 'Rendement IE2 offert pour IE3 demandé.', 'modele-essai', 'LOCAL'
    FROM critere WHERE ordre = 1;
SELECT pg_temp.refus($$UPDATE suggestion_note_ia SET note_suggeree = 5$$,
  'v1.36 · Une note proposée par l''IA n''est jamais modifiée après coup');
SELECT pg_temp.refus($$DELETE FROM suggestion_note_ia$$, 'v1.36 · Une note proposée par l''IA n''est jamais supprimée');

SELECT pg_temp.verifier(pg_temp.essai(
  $$INSERT INTO explication_ia (rfq_id, empreinte_classement, texte, tableau, modele, hebergement)
      SELECT rfq_id, empreinte_classement(rfq_id), 'WENDAR devance BRANNEC par le délai et le service.',
             '[{"fournisseur": "WENDAR", "rang": 1, "avantages": ["Délai"], "inconvenients": []}]', 'modele-essai', 'LOCAL' FROM rfq$$,
  $$SELECT a_jour::text FROM v_explication_ia$$) = 'true',
  'v1.36 · E-172 · Explication du classement rangée, à jour tant que les notes ne changent pas');
SELECT pg_temp.refus($$INSERT INTO explication_ia (rfq_id, empreinte_classement, texte, tableau, modele, hebergement)
  SELECT rfq_id, md5('autre classement'), 'x', '[{"fournisseur": "WENDAR", "rang": 1}]', 'modele-essai', 'LOCAL' FROM rfq$$,
  'v1.36 · E-172 · Explication d''un classement qui a changé pendant la rédaction : refusée');
SELECT pg_temp.accepte($$INSERT INTO explication_ia (rfq_id, empreinte_classement, texte, tableau, modele, hebergement)
  SELECT rfq_id, empreinte_classement(rfq_id), 'x', '[{"fournisseur": "WENDAR", "rang": 1}]', 'modele-essai', 'UE' FROM rfq$$,
  'v1.39 · E-184 · Projet CONFIDENTIAL : explication par l''IA hébergée (Azure UE) acceptée');
INSERT INTO explication_ia (rfq_id, empreinte_classement, texte, tableau, modele, hebergement)
  SELECT rfq_id, empreinte_classement(rfq_id), 'WENDAR devance BRANNEC par le délai et le service.',
         '[{"fournisseur": "WENDAR", "rang": 1, "avantages": ["Délai"], "inconvenients": []}]', 'modele-essai', 'LOCAL' FROM rfq;
SELECT pg_temp.refus($$UPDATE explication_ia SET texte = 'BRANNEC est meilleur'$$,
  'v1.36 · Une explication de l''IA n''est jamais modifiée après coup');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.verifier(pg_temp.essai(
  $$UPDATE note SET note = 0, justification = 'Revu après clarification' WHERE version_id = pg_temp.vder('WENDAR')
       AND critere_id = (SELECT critere_id FROM critere WHERE ordre = 7)$$,
  $$SELECT a_jour::text FROM v_explication_ia$$) = 'false',
  'v1.36 · E-172 · Une note changée après l''explication : l''explication est dite périmée');

SELECT pg_temp.verifier(
  NOT has_table_privilege('phoenix_traitement', 'phoenix.note', 'INSERT')
  AND NOT has_table_privilege('phoenix_traitement', 'phoenix.note', 'UPDATE')
  AND has_table_privilege('phoenix_traitement', 'phoenix.suggestion_note_ia', 'INSERT')
  AND has_table_privilege('phoenix_traitement', 'phoenix.explication_ia', 'INSERT'),
  'v1.36 · E-172 · TR-26 · Le traitement (donc l''IA) n''a aucun droit d''écrire une note : seule celle de l''ingénieur compte');
SELECT pg_temp.verifier(
  has_table_privilege('phoenix_api', 'phoenix.suggestion_note_ia', 'SELECT')
  AND has_table_privilege('phoenix_api', 'phoenix.v_explication_ia', 'SELECT')
  AND NOT has_table_privilege('phoenix_api', 'phoenix.suggestion_note_ia', 'INSERT')
  AND NOT has_table_privilege('phoenix_api', 'phoenix.explication_ia', 'INSERT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.suggestion_note_ia', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.explication_ia', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.v_explication_ia', 'SELECT')
  AND NOT has_function_privilege('phoenix_api_fournisseur', 'phoenix.demander_ia_rfq(bigint, text)', 'EXECUTE'),
  'v1.36 · E-08 · E-127 · Notes proposées et explication lues par les internes, jamais par l''API fournisseur');

-- 10 bis. Révision d'une RFQ publiée (v1.9, E-104) -----------------------------------
CREATE TEMP TABLE lettre0 AS SELECT rd.revision_id FROM rfq_document rd WHERE rd.type_piece = 'LETTRE_RFQ';
CREATE TEMP TABLE limite0 AS SELECT date_limite FROM rfq;
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par) SELECT rfq_id, 'MATRICE_CONFORMITE', 'COMMANDE', 0 FROM rfq$$,
  'v1.9 · E-104 · RFQ publiée : liste des pièces figée tant qu''aucune révision n''est ouverte');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$UPDATE rfq SET revision_en_cours = true$$, 'v1.9 · E-104 · Le SAV n''ouvre pas de révision');
SELECT pg_temp.qui('pm@test');
UPDATE rfq SET revision_en_cours = true;
SELECT pg_temp.refus($$UPDATE rfq SET indice_revision = 5$$, 'v1.9 · E-104 · Indice de révision posé par Phoenix seulement');
SELECT pg_temp.refus($$UPDATE rfq SET revision_en_cours = false$$, 'v1.9 · E-104 · Une révision se publie ou s''abandonne, elle ne se ferme pas à la main');
SELECT pg_temp.qui('ing@test');
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '2', pg_temp.frev('RFQ-ORV-MOT-01-LTR', '2', 'RFQ_letter_r2.pdf'), 0
    FROM document WHERE document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service antivirus
SELECT resultat_antivirus(rv.fichier_id, true, 'ClamAV')
  FROM revision_document rv JOIN document d USING (document_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
 WHERE d.document_id = pg_temp.doc('RFQ-ORV-MOT-01-LTR') AND rv.indice_revision = '2';
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$DELETE FROM rfq_document WHERE revision_id = (SELECT revision_id FROM lettre0)$$,
  'v1.9 · E-104 · Une pièce déjà envoyée ne se retire pas, même pendant une révision');
SELECT remplacer_piece_rfq((SELECT rfq_id FROM rfq), (SELECT revision_id FROM lettre0));
INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par) SELECT rfq_id, 'MATRICE_CONFORMITE', 'COMMANDE', 0 FROM rfq;
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM rfq_document WHERE type_piece = 'LETTRE_RFQ')
  AND (SELECT remplacee_a_indice = 1 FROM rfq_document WHERE revision_id = (SELECT revision_id FROM lettre0))
  AND (SELECT indice_rfq = 1 FROM piece_exigee WHERE type_piece = 'MATRICE_CONFORMITE'),
  'v1.9 · E-104 · Révision ouverte : lettre remplacée par sa révision 2, pièce demandée ajoutée, à l''indice 1');
SELECT pg_temp.verifier((SELECT revision_id FROM v_dossier_rfq_publie WHERE type_piece = 'LETTRE_RFQ') = (SELECT revision_id FROM lettre0)
  AND NOT EXISTS (SELECT 1 FROM v_piece_exigee_publiee WHERE type_piece = 'MATRICE_CONFORMITE'),
  'v1.9 · E-104 · Tant que la révision n''est pas publiée, les fournisseurs voient l''indice 0');
SELECT pg_temp.refus($$SELECT publier_revision_rfq((SELECT rfq_id FROM rfq), 'Court', now() + interval '28 days')$$,
  'v1.9 · E-104 · Publier une révision sans motif suffisant : refusé');
SELECT pg_temp.refus($$SELECT publier_revision_rfq((SELECT rfq_id FROM rfq), 'Lettre RFQ révisée : Incoterm corrigé en DAP', (SELECT date_limite FROM limite0) - interval '1 day')$$,
  'v1.9 · E-104 · Nouvelle date limite plus tôt que l''actuelle : refusée');
CREATE TEMP TABLE revision1 AS
  SELECT publier_revision_rfq((SELECT rfq_id FROM rfq), 'Lettre RFQ révisée : Incoterm corrigé en DAP', (SELECT date_limite FROM limite0) + interval '7 days') AS n;
SELECT pg_temp.verifier((SELECT n = 1 FROM revision1)
  AND (SELECT indice_revision = 1 AND NOT revision_en_cours AND date_limite = (SELECT date_limite FROM limite0) + interval '7 days' FROM rfq)
  AND (SELECT publiee_par = pg_temp.u('ing@test') AND motif LIKE 'Lettre RFQ révisée%' FROM rfq_revision WHERE indice = 1),
  'v1.9 · E-104 · Révision publiée : indice 1, date limite prolongée, auteur et motif gardés');
SELECT pg_temp.verifier((SELECT revision_id FROM v_dossier_rfq_publie WHERE type_piece = 'LETTRE_RFQ') <> (SELECT revision_id FROM lettre0)
  AND EXISTS (SELECT 1 FROM v_piece_exigee_publiee WHERE type_piece = 'MATRICE_CONFORMITE')
  AND EXISTS (SELECT 1 FROM message WHERE canal = 'GENERAL' AND contenu LIKE 'RFQ révisée, indice 1 : Lettre RFQ révisée%'
                AND auteur_id = pg_temp.u('ing@test')),
  'v1.9 · E-104 · Après publication : nouvelle lettre visible, pièce demandée visible, message à tous les fournisseurs');
SELECT pg_temp.verifier((SELECT bool_and(indice_rfq = 0) FROM version_offre)
  AND NOT ('pièce : MATRICE_CONFORMITE' = ANY (manques_version(pg_temp.vder('WENDAR')))),
  'v1.9 · E-104 · Les offres déjà déposées gardent l''indice 0 ; une pièce « après la commande » ne les rend pas incomplètes');
SELECT pg_temp.refus($$UPDATE rfq_revision SET motif = 'Motif réécrit après coup'$$, 'v1.9 · E-104 · Historique des révisions non modifiable');
-- Révision ouverte puis abandonnée : rien ne reste
SELECT pg_temp.qui('pm@test');
UPDATE rfq SET revision_en_cours = true;
INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par) SELECT rfq_id, 'DECLARATION_CE', 'COMMANDE', 0 FROM rfq;
SELECT abandonner_revision_rfq((SELECT rfq_id FROM rfq));
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM piece_exigee WHERE type_piece = 'DECLARATION_CE')
  AND (SELECT indice_revision = 1 AND NOT revision_en_cours FROM rfq),
  'v1.9 · E-104 · Révision abandonnée : ajouts retirés, indice inchangé');
SELECT pg_temp.refus($$SELECT publier_revision_rfq((SELECT rfq_id FROM rfq), 'Aucune révision ouverte ici', now() + interval '60 days')$$,
  'v1.9 · E-104 · Publier sans révision ouverte : refusé');

-- 11. Date limite ----------------------------------------------------------------
SELECT pg_temp.qui('pm@test');
UPDATE rfq SET date_limite = now() - interval '1 minute';
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, canal, auteur_id, contenu) SELECT rfq_id, 'GENERAL', 0, 'Trop tard' FROM rfq$$,
  'Canal général en lecture seule après la date limite');
SELECT pg_temp.qui('halvorn@test');
SELECT pg_temp.refus($$INSERT INTO version_offre (offre_id, numero, fichier_id, deposee_par)
  VALUES (pg_temp.offre('Halvorn'), 0, pg_temp.fver('Halvorn', 'S_V1.pdf'), 0)$$, 'Révision spontanée refusée après la date limite');
SELECT pg_temp.refus($$INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par)
  VALUES (pg_temp.vder('Halvorn'), pg_temp.fpiece('Halvorn', 'S_ITP.pdf'), 'ITP_ANNOTE', 0)$$,
  'Pièce ajoutée après la date limite sans révision demandée : refusée');
SELECT pg_temp.qui('brannec@test');
INSERT INTO version_offre (offre_id, numero, fichier_id, deposee_par) VALUES (pg_temp.offre('BRANNEC'), 0, pg_temp.fver('BRANNEC', 'ABB_V1.pdf'), 0);
SELECT pg_temp.verifier((SELECT max(numero) = 1 FROM version_offre WHERE offre_id = pg_temp.offre('BRANNEC')),
  'Révision demandée acceptée après la date limite, numérotée V1');
SELECT pg_temp.verifier((SELECT f.chemin_stockage LIKE '%/offre/org-' || pg_temp.org('BRANNEC') || '/v1/%'
  FROM version_offre v JOIN fichier f USING (fichier_id) WHERE v.version_id = pg_temp.vder('BRANNEC')),
  'Chemin · révision V1 d''BRANNEC rangée sous v1/, la V0 reste intacte sous v0/');
SELECT pg_temp.qui('ing@test');
UPDATE offre SET statut = 'DEPOSEE' WHERE offre_id = pg_temp.offre('BRANNEC');

-- 12. Présélection, repli, négociation, version finale -------------------------
SELECT pg_temp.refus($$INSERT INTO decision (rfq_id, offre_id, type_decision, justification, proposee_par)
  SELECT rfq_id, offre_id, 'PRESELECTION', 'x', 0 FROM offre WHERE offre_id = pg_temp.offre('Halvorn')$$,
  'Offre incomplète : présélection refusée sans dérogation écrite');
INSERT INTO decision (rfq_id, offre_id, type_decision, justification, proposee_par)
  SELECT rfq_id, offre_id, 'PRESELECTION', 'Meilleur score, seul délai conforme', 0 FROM offre WHERE offre_id = pg_temp.offre('WENDAR');
SELECT pg_temp.refus($$UPDATE decision SET statut = 'VALIDEE'$$, 'Présélection : l''ING ne valide pas sa propre proposition');
SELECT pg_temp.qui('pm@test');
UPDATE decision SET statut = 'VALIDEE', validee_pm_par = pg_temp.u('adm@test');
SELECT pg_temp.verifier(pg_temp.etape() = 'NEGOCIATION 70', 'v1.26 · E-153 · Présélection validée : négociation, 70 %');
SELECT pg_temp.verifier((SELECT validee_pm_par = pg_temp.u('pm@test') FROM decision),
  'F1 · Validation signée par le PM connecté, pas par l''id envoyé');
SELECT pg_temp.verifier((SELECT string_agg(statut, ',' ORDER BY fournisseur_id) FROM offre) = 'PRESELECTIONNEE,DEPOSEE,DEPOSEE',
  'Présélection : les autres ne sont pas informés (repli possible)');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
  SELECT rfq_id, offre_id, 'PRIVE', 0, 'x' FROM offre WHERE offre_id = pg_temp.offre('BRANNEC')$$,
  'Après présélection, seul le canal du présélectionné reste ouvert');
UPDATE offre SET statut = 'EN_NEGOCIATION' WHERE offre_id = pg_temp.offre('WENDAR');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO version_offre (offre_id, numero, fichier_id, est_finale, deposee_par)
  VALUES (pg_temp.offre('BRANNEC'), 0, pg_temp.fver('BRANNEC', 'ABB_final.pdf'), true, 0)$$, 'Version finale réservée à l''offre en négociation');
SELECT pg_temp.qui('wendar@test');
INSERT INTO version_offre (offre_id, numero, fichier_id, est_finale, deposee_par)
  VALUES (pg_temp.offre('WENDAR'), 0, pg_temp.fver('WENDAR', 'WEG_final.pdf'), true, 0);
SELECT pg_temp.verifier((SELECT statut = 'FINALE_SOUMISE' FROM offre WHERE offre_id = pg_temp.offre('WENDAR')),
  'Version finale : statut « finale soumise » posé par Phoenix');
INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par)
  VALUES (pg_temp.vder('WENDAR'), pg_temp.fpiece('WENDAR', 'WEG_DS_final.xlsx', pg_temp.xlsx()), 'DATASHEET_REMPLIE', 0);
-- v1.33 · Prix détaillé de la version finale : une ancienne version ne se chiffre plus, la finale oui, une fois
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  SELECT min(version_id), 1, NULL, 'x', 1, 1, 'EUR', 0 FROM version_offre WHERE offre_id = pg_temp.offre('WENDAR')$$,
  'v1.33 · Les lignes de prix se déposent sur la dernière version de l''offre, jamais sur une ancienne');
INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 1, NULL, 'Offre finale négociée', 1, 23900, 'EUR', 0);
SELECT pg_temp.verifier((SELECT total = 23900 FROM v_total_offre WHERE version_id = pg_temp.vder('WENDAR'))
  AND (SELECT total = 25125.00 FROM v_total_offre v JOIN version_offre vo USING (version_id)
        WHERE vo.offre_id = pg_temp.offre('WENDAR') AND vo.numero = 0),
  'v1.33 · La version finale porte son propre prix ; celui de la V0 reste lisible, inchangé');
SELECT pg_temp.refus($$INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
  VALUES (pg_temp.vder('WENDAR'), 2, NULL, 'Remise supplémentaire', 1, 0, 'EUR', 0)$$,
  'v1.33 · Après le dépôt du prix de la version finale, plus aucune ligne');
SELECT pg_temp.extraire(pg_temp.vder('WENDAR'), 'WENDAR', 'SIM/WENDAR/EU/2026-2214', '2026-10-01', '72800', 'DDP Antwerpen', '15 weeks');
SELECT pg_temp.qui('pm@test');
INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par)
  VALUES (pg_temp.vder('WENDAR'), 72800, 'Version finale : prix inchangé, DDP Antwerpen', 0);
SELECT pg_temp.qui('ing@test');

-- 13. Attribution et commande --------------------------------------------------
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO commande (offre_id, numero_commande, montant, date_commande, fichier_id, enregistree_par)
  VALUES (pg_temp.offre('WENDAR'), 'PO-TEST-1', 72800, current_date, pg_temp.fcmd('WENDAR', 'PO-TEST-1', 'po.pdf'), 0)$$, 'Commande impossible sans attribution');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO decision (rfq_id, offre_id, type_decision, justification, proposee_par)
  SELECT rfq_id, offre_id, 'ATTRIBUTION', 'x', 0 FROM offre WHERE offre_id = pg_temp.offre('WENDAR')$$,
  'Attribution refusée : ITP annoté absent de la version finale, sans dérogation');
INSERT INTO decision (rfq_id, offre_id, type_decision, justification, derogation_incompletude, proposee_par)
  SELECT rfq_id, offre_id, 'ATTRIBUTION', 'Version finale conforme',
         'ITP annoté de la V0 accepté sans réserve, inchangé dans la version finale', 0
    FROM offre WHERE offre_id = pg_temp.offre('WENDAR');
SELECT pg_temp.verifier(pg_temp.etape() = 'VALIDATION 80', 'v1.26 · E-153 · Attribution proposée, en cours de validation : 80 %');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE decision SET statut = 'VALIDEE' WHERE type_decision = 'ATTRIBUTION'$$,
  'Attribution : l''ING valide avant le PM');
SELECT pg_temp.qui('ing@test');
UPDATE decision SET statut = 'VALIDEE_ING' WHERE type_decision = 'ATTRIBUTION';
SELECT pg_temp.qui('pm@test');
UPDATE decision SET statut = 'VALIDEE' WHERE type_decision = 'ATTRIBUTION';
SELECT pg_temp.verifier((SELECT string_agg(statut, ',' ORDER BY fournisseur_id) FROM offre) = 'ATTRIBUEE,NON_RETENUE,NON_RETENUE',
  'Attribution : les autres passent à « non retenue »');
SELECT pg_temp.verifier(pg_temp.etape() = 'ATTRIBUE 90', 'v1.26 · E-153 · Attribution validée, commande à passer : 90 %');
SELECT pg_temp.refus($$UPDATE decision SET justification = 'réécrite' WHERE type_decision = 'ATTRIBUTION'$$,
  'Décision validée non modifiable');
SELECT pg_temp.refus($$DELETE FROM decision$$, 'F4 · Décision non supprimable');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE note SET note = 0 WHERE critere_id = (SELECT critere_id FROM critere WHERE ordre = 1) AND version_id IN
  (SELECT version_id FROM version_offre WHERE offre_id = pg_temp.offre('Halvorn'))$$, 'Dossier figé après l''attribution (notes)');
SELECT pg_temp.refus($$INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par)
  VALUES (pg_temp.vder('BRANNEC'), 1, 'x', 0)$$, 'Dossier figé après l''attribution (prix normalisé)');
SELECT pg_temp.refus($$INSERT INTO commande (offre_id, numero_commande, montant, date_commande, fichier_id, enregistree_par)
  VALUES (pg_temp.offre('WENDAR'), 'PO-TEST-1', 72800, current_date, pg_temp.fcmd('WENDAR', 'PO-TEST-1', 'po.pdf'), 0)$$, 'Commande enregistrée par le PM uniquement');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO commande (offre_id, numero_commande, montant, date_commande, fichier_id, enregistree_par)
  VALUES (pg_temp.offre('WENDAR'), 'PO-TEST-1', 72800, current_date, pg_temp.fcmd('WENDAR', 'PO-AUTRE-9', 'po.pdf'), 0)$$,
  'Chemin · bon de commande rangé sous un autre numéro de commande : refusé');
INSERT INTO commande (offre_id, numero_commande, montant, date_commande, fichier_id, enregistree_par)
  VALUES (pg_temp.offre('WENDAR'), 'PO-TEST-1', 72800, current_date, pg_temp.fcmd('WENDAR', 'PO-TEST-1', 'po.pdf'), 0);
SELECT pg_temp.verifier((SELECT o.statut = 'COMMANDEE' AND p.statut = 'COMMANDE' FROM offre o, package p
  WHERE o.offre_id = pg_temp.offre('WENDAR')), 'Commande : offre « commandée », package « commandé »');
SELECT pg_temp.verifier((SELECT f.chemin_stockage ~ '^orv-2026-cw200/mot-01/commande/po-test-1/[0-9a-f]{64}\.pdf$'
  FROM commande c JOIN fichier f USING (fichier_id)), 'Chemin · bon de commande rangé sous commande/<numéro>/');
SELECT pg_temp.refus($$UPDATE commande SET montant = 1$$, 'F4 · Commande non modifiable');
SELECT pg_temp.refus($$DELETE FROM commande$$, 'F4 · Commande non supprimable');

-- 14. Documents finaux et SAV --------------------------------------------------
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO document (projet_id, package_id, reference, titre, famille, origine, commande_id, cree_par)
  SELECT p.projet_id, p.package_id, 'BRANNEC-OM', 'Manuel', 'OM', 'FOURNISSEUR', c.commande_id, 0 FROM package p, commande c$$,
  'Documents finaux réservés au fournisseur commandé');
SELECT pg_temp.qui('wendar@test');
INSERT INTO document (projet_id, package_id, reference, titre, famille, origine, commande_id, cree_par)
  SELECT p.projet_id, p.package_id, 'WENDAR-OM-M201', 'Manuel O&M M-201', 'OM', 'FOURNISSEUR', c.commande_id, 0 FROM package p, commande c;
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.ancienne_ref('WENDAR-OM-M201', 'Manuel O&M M-201');
SELECT pg_temp.qui('wendar@test');
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, '0', pg_temp.frev('WENDAR-OM-M201', '0', 'WEG_OM.pdf'), 0 FROM document WHERE document_id = pg_temp.doc('WENDAR-OM-M201');
SELECT pg_temp.qui('ing@test');
INSERT INTO document_composant (document_id, composant_id, projet_id, lie_par)
  SELECT d.document_id, c.composant_id, c.projet_id, 0 FROM document d, composant c WHERE d.document_id = pg_temp.doc('WENDAR-OM-M201') AND c.tag = 'M-201A';
SELECT pg_temp.verifier((SELECT count(*) = 1 FROM v_sav_documents v JOIN composant c USING (composant_id) WHERE c.tag = 'M-201A'),
  'Document fournisseur « à vérifier » invisible du SAV');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.accepte($$UPDATE document SET statut_validation = 'VALIDE' WHERE document_id = pg_temp.doc('WENDAR-OM-M201')$$, 'v1.25 · Le PM valide aussi un document final');
SELECT pg_temp.qui('ing@test');
UPDATE document SET statut_validation = 'VALIDE' WHERE document_id = pg_temp.doc('WENDAR-OM-M201');
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM v_sav_documents v JOIN composant c USING (composant_id) WHERE c.tag = 'M-201A'),
  'Après validation ING, le SAV voit le document');
SELECT pg_temp.verifier((SELECT fournisseur = 'WENDAR' AND numero_commande = 'PO-TEST-1' FROM v_sav_composant WHERE tag = 'M-202C'),
  'SAV : tag → fournisseur et numéro de commande (sans montant)');

-- 14 bis. Recherche universelle d'un composant (v1.6, E-85) ----------------------
SELECT pg_temp.qui('ing@test');
INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, cree_par)
  SELECT c.composant_id, c.projet_id, x.v, x.t, 0
    FROM composant c JOIN (VALUES ('M-201A', '42CWS-MTR-040A', 'CLIENT'),
                                  ('M-201A', '42PMP-MTR-001',  'HISTORIQUE'),
                                  ('M-201A', 'WENDAR-W22-1001',   'SERIE'),
                                  ('M-202C', '42CWS-MTR-050C', 'CLIENT')) x(tg, v, t) ON c.tag = x.tg;
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, 'M201A', 'Doublon écrit autrement', 0 FROM package$$,
  'Recherche · « M201A » et « M-201A » sont le même tag : doublon refusé');
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, '42cws mtr 040a', 'X', 0 FROM package$$,
  'Recherche · un nouveau tag ne peut pas reprendre l''alias d''un autre composant');
SELECT pg_temp.refus($$INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, cree_par)
  SELECT composant_id, projet_id, 'm 202 a', 'FOURNISSEUR', 0 FROM composant WHERE tag = 'M-201A'$$,
  'Recherche · alias ambigu détecté malgré espaces et casse (« m 202 a » = M-202A)');
SELECT pg_temp.refus($$INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, cree_par)
  SELECT composant_id, projet_id, ' - / ', 'HISTORIQUE', 0 FROM composant WHERE tag = 'M-201A'$$,
  'Recherche · alias sans lettre ni chiffre refusé');

SELECT pg_temp.qui('sav@test');
CREATE TEMP TABLE r_marsa AS SELECT * FROM rechercher_composant('42pmp mtr 001');
CREATE TEMP TABLE r_client AS SELECT * FROM rechercher_composant('42CWS-MTR-040A');
CREATE TEMP TABLE r_tag AS SELECT * FROM rechercher_composant('M201A');
CREATE TEMP TABLE r_serie AS SELECT * FROM rechercher_composant('wendar w22 1001');
CREATE TEMP TABLE r_doc AS SELECT * FROM rechercher_composant((SELECT reference FROM document WHERE document_id = pg_temp.doc('ORV-DS-200-M-001')));
CREATE TEMP TABLE r_refext AS SELECT * FROM rechercher_composant('motor datasheet');
CREATE TEMP TABLE r_cmd AS SELECT * FROM rechercher_composant('po test 1');
CREATE TEMP TABLE r_partiel AS SELECT * FROM rechercher_composant('201');
CREATE TEMP TABLE r_desig AS SELECT * FROM rechercher_composant('pompe 160');
CREATE TEMP TABLE r_court AS SELECT * FROM rechercher_composant('M');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(tag = 'M-201A' AND trouve_par = 'ALIAS HISTORIQUE' AND exact) FROM r_marsa),
  'Recherche · ancien tag MARSA de la datasheet (« 42pmp mtr 001 ») → M-201A');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(tag = 'M-201A' AND trouve_par = 'ALIAS CLIENT') FROM r_client),
  'Recherche · tag client MARSA du P&ID → M-201A');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(tag = 'M-201A' AND trouve_par = 'TAG') FROM r_tag),
  'Recherche · tag Orvaine écrit sans tiret (« M201A ») → M-201A');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(tag = 'M-201A' AND trouve_par = 'ALIAS SERIE') FROM r_serie),
  'Recherche · numéro de série du fabricant → M-201A');
SELECT pg_temp.verifier((SELECT count(*) = 6 AND bool_and(trouve_par = 'DOCUMENT' AND exact) FROM r_doc),
  'Recherche · référence de la datasheet → les 6 moteurs qu''elle décrit');
SELECT pg_temp.verifier((SELECT count(*) = 6 AND bool_and(trouve_par = 'REFERENCE HISTORIQUE' AND NOT exact) FROM r_refext),
  'Recherche · partie de l''ancien nom de fichier Orvaine → les 6 moteurs');
SELECT pg_temp.verifier((SELECT count(*) = 6 AND bool_and(trouve_par = 'COMMANDE' AND exact) FROM r_cmd),
  'Recherche · numéro de commande → les composants du package commandé');
SELECT pg_temp.verifier((SELECT count(*) = 3 AND bool_and(tag LIKE 'M-201_' AND NOT exact) FROM r_partiel),
  'Recherche · saisie partielle « 201 » → M-201A, B et C');
SELECT pg_temp.verifier((SELECT count(*) = 3 AND bool_and(tag LIKE 'M-202_' AND trouve_par = 'DESIGNATION') FROM r_desig),
  'Recherche · mots de la désignation (« pompe 160 ») → les 3 moteurs de pompe');
SELECT pg_temp.verifier((SELECT count(*) = 0 FROM r_court), 'Recherche · saisie d''un seul caractère : aucun résultat');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM journal WHERE action = 'RECHERCHE' AND objet_id = '42pmp mtr 001'
                                  AND utilisateur_id = pg_temp.u('sav@test')),
  'Recherche · chaque recherche est journalisée avec son auteur (US-24)');
SELECT pg_temp.verifier((SELECT count(*) = 6 FROM v_composant_identifiants v JOIN composant c USING (composant_id)
                          WHERE c.tag = 'M-201A'),
  'Recherche · fiche M-201A : référence Phoenix (v1.7), tag et 4 autres écritures (client, ancien MARSA, ancien Orvaine, série)');
SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.verifier((SELECT count(*) = 0 FROM rechercher_composant('M-201A')),
  'Recherche · ingénieur non affecté au projet : aucun résultat');
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.verifier((SELECT count(*) = 0 FROM rechercher_composant('M-201A')),
  'Recherche · fournisseur : aucun résultat (portail fournisseur séparé)');
SELECT pg_temp.qui('adm@test');
SELECT pg_temp.verifier((SELECT count(*) = 0 FROM rechercher_composant('M-201A')),
  'Recherche · administrateur sans accès au contenu métier : aucun résultat');
SELECT pg_temp.verifier((SELECT nb_packages = 1 AND nb_packages_commandes = 1 AND avancement_pct = 100 FROM v_projet_avancement),
  'Avancement calculé : package commandé → projet à 100 % (A7, E-153)');
SELECT pg_temp.verifier(pg_temp.essai($$SELECT pg_temp.qui('pm@test');
    INSERT INTO package (projet_id, code_package, type_package, nom, cree_par) SELECT projet_id, 'FAN-01', 'FAN', 'Ventilateurs', 0 FROM projet$$,
    $$SELECT avancement_pct || ' ' || nb_packages FROM v_projet_avancement$$) = '55 2',
  'v1.26 · E-153 · Deux packages, l''un commandé (100), l''autre en préparation (10) : projet à 55 %, moyenne des étapes');
SELECT pg_temp.verifier(pg_temp.essai($$SELECT pg_temp.qui('pm@test');
    INSERT INTO package (projet_id, code_package, type_package, nom, cree_par) SELECT projet_id, 'FAN-01', 'FAN', 'Ventilateurs', 0 FROM projet;
    INSERT INTO rfq (package_id, numero_rfq, cree_par) SELECT package_id, 'RFQ-ESSAI-FAN', 0 FROM package WHERE type_package = 'FAN';
    UPDATE rfq SET statut = 'ANNULEE' WHERE package_id = (SELECT package_id FROM package WHERE type_package = 'FAN')$$,
    $$SELECT avancement_pct || ' ' || nb_packages || ' ' || (SELECT etape FROM v_package_etape WHERE avancement_pct IS NULL) FROM v_projet_avancement$$) = '100 1 ANNULE',
  'v1.26 · E-153 · Un package dont la RFQ est annulée ne compte pas dans l''avancement');
SET ROLE phoenix_api;
SELECT set_config('test.avancement', (SELECT avancement_pct::text FROM phoenix.v_projet_avancement), true);
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.avancement') = '100',
  'v1.26 · E-153 · L''API lit l''avancement sous son propre rôle (phoenix_api)');

-- 15. Journal --------------------------------------------------------------------
SELECT pg_temp.qui('sav@test');
SELECT journaliser_lecture('CONSULTATION', 'composant', 'M-201A');
SELECT pg_temp.verifier((SELECT count(*) > 100 FROM journal) AND
  EXISTS (SELECT 1 FROM journal WHERE action = 'CONSULTATION' AND utilisateur_id = pg_temp.u('sav@test')),
  'Écritures et consultation SAV journalisées avec leur auteur');
SELECT pg_temp.refus($$UPDATE journal SET action = 'effacé'$$, 'Journal non modifiable');
SELECT pg_temp.refus($$DELETE FROM journal$$, 'Journal non supprimable');
SELECT pg_temp.refus($$DELETE FROM offre$$, 'F4 · Offre non supprimable');
SELECT pg_temp.refus($$DELETE FROM affectation$$, 'F4 · Affectation non supprimable (désactivation)');
SELECT pg_temp.refus($$UPDATE fichier SET empreinte_sha256 = repeat('b', 64)$$, 'Fichier non modifiable (sauf antivirus)');
SELECT pg_temp.refus($$UPDATE fichier SET chemin_stockage = chemin_stockage || '-x'$$, 'Chemin · adresse d''un fichier non modifiable');
SELECT pg_temp.verifier((SELECT count(*) FROM journal_2026) = (SELECT count(*) FROM journal)
  AND (SELECT count(*) FROM journal_hors_periode) = 0, 'Journal complet rangé dans la partition de l''année (2026)');
SELECT pg_temp.refus($$DELETE FROM journal_2026$$, 'Partition annuelle du journal non supprimable');
SELECT pg_temp.refus($$TRUNCATE journal_2026$$, 'Partition annuelle du journal non vidable');
SELECT pg_temp.verifier((SELECT details -> 'avant' ->> 'statut' = 'PROPOSEE' AND details -> 'apres' ->> 'statut' = 'VALIDEE_ING'
  FROM journal WHERE objet_type = 'decision' AND action = 'UPDATE' AND details -> 'apres' ->> 'statut' = 'VALIDEE_ING'),
  'Journal complet : état avant et après de chaque modification (attribution validée par l''ING)');

-- 16. Indicateurs (quick win, 6 vues SQL) ---------------------------------------
SELECT pg_temp.verifier((SELECT invites = 3 AND offres = 3 AND pct_reponse = 100 FROM v_kpi_taux_reponse),
  'KPI · Taux de réponse : 3 offres pour 3 invités (100 %)');
SELECT pg_temp.verifier((SELECT string_agg(fournisseur || '=' || nb_revisions, ' ' ORDER BY fournisseur) FROM v_kpi_revisions)
  = 'BRANNEC=1 Halvorn=0 WENDAR=1', 'KPI · Révisions par offre : BRANNEC 1, Halvorn 0, WENDAR 1');
SELECT pg_temp.verifier((SELECT prix_normalise_retenu = 72800 AND position_budget = 'DANS LA FOURCHETTE' FROM v_kpi_ecart_budget),
  'KPI · Prix normalisé retenu (72 800 EUR) dans la fourchette budgétaire 51 802 – 84 042 EUR');
SELECT pg_temp.verifier((SELECT jours IS NOT NULL FROM v_kpi_duree_rfq), 'KPI · Durée publication → attribution calculée');
SELECT pg_temp.verifier((SELECT sum(nb_rfq) = 1 FROM v_kpi_rfq_par_statut), 'KPI · RFQ par statut');
SELECT pg_temp.verifier((SELECT count(*) = 1 FROM v_fichier_orphelin), 'Qualité · un seul fichier orphelin (le dépôt interrompu de la partie 3 bis)');

-- 17. File de travaux et quarantaine (v1.5, R-DEV-09, R-DEV-10) -----------------
SELECT pg_temp.verifier((SELECT count(*) FROM travail WHERE type_travail = 'ANTIVIRUS') = (SELECT count(*) FROM fichier),
  'Travaux · chaque fichier déposé a son analyse antivirus en file');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service automatique, sans utilisateur
CREATE TEMP TABLE pris AS SELECT * FROM prendre_travail('ANTIVIRUS', 'antivirus-1');
SELECT pg_temp.verifier((SELECT count(*) = 1 AND bool_and(statut = 'EN_COURS' AND nb_essais = 1 AND executant = 'antivirus-1') FROM pris)
  AND (SELECT travail_id FROM pris) = (SELECT min(travail_id) FROM travail WHERE type_travail = 'ANTIVIRUS'),
  'Travaux · prendre_travail : le plus ancien passe « en cours », 1er essai');
SELECT pg_temp.verifier(terminer_travail((SELECT travail_id FROM pris), false, 'moteur indisponible') = 'EN_ATTENTE',
  'Travaux · 1er échec : remis en file pour un nouvel essai');
DO $$
DECLARE i int; t bigint;
BEGIN
  FOR i IN 2..3 LOOP
    SELECT travail_id INTO t FROM phoenix.prendre_travail('ANTIVIRUS', 'antivirus-1');
    PERFORM phoenix.terminer_travail(t, false, 'moteur indisponible');
  END LOOP;
END $$;
SELECT pg_temp.verifier((SELECT statut = 'EN_ERREUR' AND nb_essais = 3 AND termine_le IS NOT NULL FROM travail
  WHERE travail_id = (SELECT travail_id FROM pris)), 'Travaux · 3 échecs : « en erreur », plus repris (saisie manuelle)');
SELECT pg_temp.refus($$SELECT terminer_travail((SELECT travail_id FROM pris), true)$$,
  'Travaux · un travail en erreur ne se termine plus');
SELECT pg_temp.verifier((SELECT travail_id FROM prendre_travail('ANTIVIRUS', 'antivirus-2')) <> (SELECT travail_id FROM pris),
  'Travaux · le travail suivant est pris par une autre instance');
CREATE TEMP TABLE relance AS SELECT relancer_travaux_bloques(-1) AS n;
SELECT pg_temp.verifier((SELECT n = 1 FROM relance) AND (SELECT count(*) = 0 FROM travail WHERE statut = 'EN_COURS'),
  'Travaux · travail bloqué (service arrêté) remis en file');
SELECT pg_temp.verifier((SELECT nombre = 1 FROM v_travail_suivi WHERE type_travail = 'ANTIVIRUS' AND statut = 'EN_ERREUR'),
  'Travaux · supervision : 1 travail en erreur visible');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE travail SET statut = 'EN_COURS' WHERE statut = 'EN_ATTENTE'$$,
  'Travaux · un utilisateur ne modifie pas la file');
SELECT pg_temp.refus($$INSERT INTO travail (type_travail, fichier_id) SELECT 'ANTIVIRUS', min(fichier_id) FROM fichier$$,
  'Travaux · créés par Phoenix uniquement');
-- Chaîne antivirus → extraction
SELECT set_config('phoenix.utilisateur_id', '', true);
SELECT resultat_antivirus((SELECT fichier_id FROM version_offre WHERE est_finale), true, 'ClamAV');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM travail WHERE type_travail = 'EXTRACTION_OFFRE'
  AND fichier_id = (SELECT fichier_id FROM version_offre WHERE est_finale) AND statut = 'EN_ATTENTE'),
  'Quarantaine · offre déclarée saine : extraction mise en file automatiquement');
SELECT resultat_antivirus((SELECT p.fichier_id FROM piece_offre p JOIN version_offre v USING (version_id)
  WHERE v.est_finale AND p.type_piece = 'DATASHEET_REMPLIE'), true, 'ClamAV');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_DATASHEET'),
  'Quarantaine · datasheet remplie déclarée saine : import mis en file');
CREATE TEMP TABLE abb_v1 AS SELECT fichier_id FROM version_offre WHERE version_id = pg_temp.vder('BRANNEC');
SELECT resultat_antivirus((SELECT fichier_id FROM abb_v1), false, 'ClamAV', 'EICAR-Test-Signature');
SELECT pg_temp.verifier((SELECT statut_antivirus = 'REJETE' AND motif_rejet = 'EICAR-Test-Signature' FROM fichier
  WHERE fichier_id = (SELECT fichier_id FROM abb_v1))
  AND NOT EXISTS (SELECT 1 FROM travail WHERE type_travail = 'EXTRACTION_OFFRE' AND fichier_id = (SELECT fichier_id FROM abb_v1)),
  'Quarantaine · fichier rejeté (EICAR) : aucune extraction');
SELECT pg_temp.refus($$SELECT resultat_antivirus((SELECT fichier_id FROM abb_v1), true, 'ClamAV')$$,
  'Quarantaine · résultat définitif : un fichier rejeté ne redevient pas sain');
SELECT pg_temp.refus($$UPDATE fichier SET statut_antivirus = 'REJETE', moteur_antivirus = 'ClamAV', analyse_le = now()
  WHERE fichier_id = (SELECT fichier_id FROM version_offre WHERE version_id = pg_temp.vder('Halvorn'))$$,
  'Quarantaine · rejet sans motif refusé');
SELECT pg_temp.refus($$INSERT INTO travail (type_travail, fichier_id)
  SELECT 'EXTRACTION_OFFRE', fichier_id FROM version_offre WHERE version_id = pg_temp.vder('Halvorn')$$,
  'Quarantaine · extraction d''un fichier en attente d''antivirus refusée');
SELECT pg_temp.verifier((SELECT NOT telechargeable FROM v_revision_fichier WHERE document_id = pg_temp.doc('WENDAR-OM-M201')),
  'Quarantaine · document final en attente d''analyse non téléchargeable');

-- 18. Journal pseudonymisé et anonymisation (E-70, R-DEV-04) ---------------------
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM journal WHERE details::text ~ '@test'),
  'Journal · aucun e-mail recopié (comptes et invitations)');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM journal WHERE details::text LIKE '%Ingénieur 2%'),
  'Journal · aucun nom de personne recopié');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM journal WHERE objet_type = 'composant' AND projet_id = (SELECT projet_id FROM projet))
  AND EXISTS (SELECT 1 FROM journal WHERE objet_type = 'note' AND projet_id = (SELECT projet_id FROM projet)),
  'Journal · projet renseigné sur chaque écriture (composant, note d''offre)');
SELECT pg_temp.qui('pm@test');
SELECT set_config('phoenix.motif', 'Décision écrite du DPO d’Orvaine', true);
SELECT pg_temp.refus($$SELECT anonymiser_utilisateur(pg_temp.u('halvorn@test'), 'DECISION_DPO')$$, 'Anonymisation réservée à l''ADM');
SELECT pg_temp.qui('adm@test');
CREATE TEMP TABLE sid AS SELECT pg_temp.u('halvorn@test') AS id;
-- v1.23 · E-144 : un départ désactive le compte ; l'anonymisation n'a lieu qu'à la fin de la conservation ou sur décision du DPO
SELECT pg_temp.refus($$SELECT anonymiser_utilisateur((SELECT id FROM sid), 'DEPART')$$,
  'v1.23 · E-144 · Anonymisation sans cause reconnue (départ de la personne) : refusée');
SELECT pg_temp.refus($$SELECT anonymiser_utilisateur((SELECT id FROM sid), 'FIN_CONSERVATION')$$,
  'v1.23 · E-144 · Fin de conservation invoquée alors que le projet n''est pas clôturé depuis 25 ans : refusée');
SELECT set_config('phoenix.motif', '', true);
SELECT pg_temp.refus($$SELECT anonymiser_utilisateur((SELECT id FROM sid), 'DECISION_DPO')$$,
  'v1.23 · E-144 · Anonymisation sans motif : refusée');
SELECT set_config('phoenix.motif', 'Décision écrite du DPO d’Orvaine du 17/11/2026', true);
SELECT anonymiser_utilisateur((SELECT id FROM sid), 'DECISION_DPO');
SELECT set_config('phoenix.motif', '', true);
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM journal WHERE action = 'ANONYMISATION' AND objet_id = (SELECT id FROM sid)::text
    AND details ->> 'cause' = 'DECISION_DPO' AND details ->> 'motif' LIKE 'Décision écrite du DPO%'),
  'v1.23 · E-144 · Anonymisation sur décision du DPO : cause et motif gardés au journal');
SELECT pg_temp.verifier((SELECT nom = 'Compte anonymisé' AND email LIKE 'anonyme-%@invalid' AND NOT actif
  FROM utilisateur WHERE utilisateur_id = (SELECT id FROM sid))
  AND (SELECT bool_and(email_invite LIKE 'anonyme-%') FROM invitation WHERE utilisateur_id = (SELECT id FROM sid))
  AND (SELECT count(*) > 0 FROM journal WHERE utilisateur_id = (SELECT id FROM sid))
  AND NOT EXISTS (SELECT 1 FROM journal WHERE details::text ~ 'halvorn@'),
  'Anonymisation (RGPD) · fiche et invitation effacées, journal intact et non identifiant');

-- 19. Clôture et archivage (E-78) -----------------------------------------------
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE projet SET statut = 'CLOTURE', date_installation = current_date$$, 'Clôture réservée au PM');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE projet SET statut = 'CLOTURE'$$, 'Clôture : date d''installation obligatoire');
UPDATE projet SET statut = 'CLOTURE', date_installation = current_date;
SELECT pg_temp.verifier((SELECT date_cloture = current_date FROM projet), 'Clôture : date posée par Phoenix');
SELECT pg_temp.refus($$UPDATE projet SET statut = 'ARCHIVE', archive_le = now()$$, 'Archivage posé par Phoenix uniquement');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- tâche planifiée quotidienne
SELECT pg_temp.verifier(archiver_projets(current_date) = 0, 'Archivage · rien avant le délai (36 mois sans activité)');
SELECT pg_temp.verifier((SELECT archivable_le = (current_date + interval '36 months')::date FROM v_projet_archivable),
  'Archivage · date calculée : dernière activité + 36 mois');
CREATE TEMP TABLE archives AS SELECT archiver_projets((current_date + interval '37 months')::date) AS n;
SELECT pg_temp.verifier((SELECT n = 1 FROM archives)
  AND (SELECT statut = 'ARCHIVE' AND archive_le IS NOT NULL FROM projet)
  AND EXISTS (SELECT 1 FROM travail WHERE type_travail = 'VERROUILLAGE_ARCHIVE'),
  'Archivage · projet archivé, verrouillage du stockage demandé');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, tag, designation, cree_par)
  SELECT package_id, projet_id, 'M-203A', 'Nouveau', 0 FROM package$$, 'Projet archivé : lecture seule (ingénieur)');
SELECT pg_temp.qui('wendar@test');
SELECT pg_temp.refus($$INSERT INTO document (projet_id, package_id, reference, titre, famille, origine, commande_id, cree_par)
  SELECT p.projet_id, p.package_id, 'WENDAR-OM-M202', 'Manuel O&M M-202', 'OM', 'FOURNISSEUR', c.commande_id, 0 FROM package p, commande c$$,
  'Projet archivé : le fournisseur ne dépose plus de document');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.verifier((SELECT count(*) = 6 FROM v_sav_composant), 'Projet archivé : consultation SAV toujours possible');
SELECT pg_temp.qui('pm@test');
UPDATE projet SET statut = 'CLOTURE';
SELECT pg_temp.verifier((SELECT statut = 'CLOTURE' AND archive_le IS NULL FROM projet), 'Archivage · reprise par le PM (retour à « clôturé »)');

-- 20. Comptes de la base (Phoenix_Comptes_v1.0, E-69) -------------------------------
SELECT pg_temp.verifier(NOT has_schema_privilege('phoenix_api', 'phoenix', 'CREATE')
  AND NOT has_schema_privilege('phoenix_traitement', 'phoenix', 'CREATE')
  AND has_schema_privilege('phoenix_migration', 'phoenix', 'CREATE'),
  'Comptes · seul le compte de migration crée des objets');
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api', 'phoenix.fichier', 'UPDATE')
  AND has_column_privilege('phoenix_traitement', 'phoenix.fichier', 'statut_antivirus', 'UPDATE')
  AND NOT has_column_privilege('phoenix_traitement', 'phoenix.fichier', 'empreinte_sha256', 'UPDATE'),
  'Comptes · seul le traitement pose le résultat antivirus, jamais l''empreinte');
SELECT pg_temp.verifier(NOT has_function_privilege('phoenix_api', 'phoenix.terminer_travail(bigint,boolean,text)', 'EXECUTE')
  AND NOT has_function_privilege('phoenix_api', 'phoenix.resultat_antivirus(bigint,boolean,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('phoenix_api', 'phoenix.archiver_projets(date)', 'EXECUTE'),
  'Comptes · l''API ne termine aucun travail, ne pose aucun résultat antivirus, n''archive pas');
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api', 'phoenix.offre', 'DELETE')
  AND has_table_privilege('phoenix_api', 'phoenix.panel', 'DELETE')
  AND has_table_privilege('phoenix_api', 'phoenix.exigence', 'DELETE')
  AND has_table_privilege('phoenix_api', 'phoenix.type_package_composant', 'DELETE')
  AND NOT has_table_privilege('phoenix_api', 'phoenix.journal_2026', 'UPDATE'),
  'Comptes · suppression limitée aux 6 tables prévues (exigence et types par package ajoutés en v1.2) ; journal intouchable');
SELECT pg_temp.verifier(has_table_privilege('phoenix_lecture', 'phoenix.composant', 'SELECT')
  AND NOT has_table_privilege('phoenix_lecture', 'phoenix.composant', 'INSERT'),
  'Comptes · compte de diagnostic en lecture seule');
SET ROLE phoenix_api;
DO $$
BEGIN
  BEGIN
    EXECUTE 'CREATE TABLE phoenix.intrus (i int)';
    PERFORM set_config('test.ddl', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege THEN PERFORM set_config('test.ddl', 'refuse', true);
  END;
  BEGIN
    UPDATE phoenix.fichier SET statut_antivirus = 'SAIN' WHERE false;
    PERFORM set_config('test.av', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege THEN PERFORM set_config('test.av', 'refuse', true);
  END;
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.ddl') = 'refuse',
  'Comptes · création de table avec le compte de l''API (« prisma db push ») : refusée');
SELECT pg_temp.verifier(current_setting('test.av') = 'refuse',
  'Comptes · résultat antivirus posé avec le compte de l''API : refusé');

-- 21. Version 1.7 : identifiants générés, tag facultatif, nature, phases, annuaire -----
-- Nouveau projet créé sans code : tout est généré par la base (E-97).
SELECT pg_temp.qui('pm@test');
INSERT INTO projet (nom, client_id, cree_par) VALUES ('Projet v1.7 A', pg_temp.org('MARSA'), 0);
INSERT INTO projet (nom, client_id, cree_par) VALUES ('Projet v1.7 B', pg_temp.org('MARSA'), 0);
SELECT pg_temp.verifier(
  (SELECT code_projet ~ ('^ORV-' || to_char(current_date, 'YYYY') || '-[0-9]{3}$') FROM projet WHERE nom = 'Projet v1.7 A')
  AND (SELECT right(b.code_projet, 3)::int = right(a.code_projet, 3)::int + 1
         FROM projet a, projet b WHERE a.nom = 'Projet v1.7 A' AND b.nom = 'Projet v1.7 B'),
  'v1.7 · E-97 · Code projet généré ORV-<année>-NNN, numéro suivant pour le projet suivant');
SELECT pg_temp.refus($$UPDATE projet SET code_projet = 'ORV-AUTRE' WHERE nom = 'Projet v1.7 A'$$,
  'v1.7 · E-97 · Code projet non modifiable');
INSERT INTO package (projet_id, type_package, nom, cree_par)
  SELECT projet_id, 'FAN', 'Ventilateurs', 0 FROM projet WHERE nom = 'Projet v1.7 A';
INSERT INTO package (projet_id, type_package, nom, cree_par)
  SELECT projet_id, 'FAN', 'Ventilateurs de secours', 0 FROM projet WHERE nom = 'Projet v1.7 A';
SELECT pg_temp.verifier((SELECT string_agg(code_package, ',' ORDER BY package_id) FROM package pk
  JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A') = 'FAN-01,FAN-02',
  'v1.7 · E-97 · Code package généré : type + rang (FAN-01, FAN-02)');
SELECT pg_temp.refus($$INSERT INTO package (projet_id, nom, cree_par)
  SELECT projet_id, 'Sans type', 0 FROM projet WHERE nom = 'Projet v1.7 A'$$,
  'v1.7 · E-97 · Package sans type ni code : refusé (le code dépend du type)');
SELECT pg_temp.refus($$UPDATE package SET code_package = 'FAN-99' WHERE code_package = 'FAN-02'$$,
  'v1.7 · E-97 · Code package non modifiable');

-- Composants sans tag (E-98), référence générée, nature déduite du type (E-96)
INSERT INTO composant (package_id, projet_id, designation, type_composant, nature, cree_par)
  SELECT pk.package_id, pk.projet_id, v.d, v.t, 'EQUIPEMENT', 0
    FROM package pk JOIN projet pr USING (projet_id),
         (VALUES (1, 'Ventilateur 1', 'VENTILATEUR'), (2, 'Ventilateur 2', 'VENTILATEUR'),
                 (3, 'Capteur de vibration', 'INSTRUMENT')) v(o, d, t)
   WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01'
   ORDER BY v.o;
SELECT pg_temp.verifier((SELECT count(*) = 3 AND bool_and(tag IS NULL) FROM composant k JOIN projet pr USING (projet_id)
  WHERE pr.nom = 'Projet v1.7 A'),
  'v1.7 · E-98 · Composants créés sans tag (plusieurs tags vides dans le même projet)');
SELECT pg_temp.verifier((SELECT string_agg(k.reference, ',' ORDER BY k.composant_id) FROM composant k
  JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A')
  = (SELECT string_agg(code_projet || '-FAN-01-' || v.n, ',' ORDER BY v.n) FROM projet, (VALUES ('001'), ('002'), ('003')) v(n)
      WHERE nom = 'Projet v1.7 A'),
  'v1.7 · E-97 · Référence composant générée <PROJET>-<PACKAGE>-NNN');
SELECT pg_temp.verifier((SELECT nature FROM composant WHERE designation = 'Capteur de vibration') = 'INSTRUMENT'
  AND (SELECT nature FROM composant WHERE designation = 'Ventilateur 1') = 'EQUIPEMENT',
  'v1.7 · E-96 · Nature déduite du type, quelle que soit la valeur envoyée');
SELECT pg_temp.refus($$UPDATE composant SET reference = 'X-001' WHERE designation = 'Ventilateur 1'$$,
  'v1.7 · E-97 · Référence composant non modifiable');
UPDATE composant SET tag = 'FN-101A' WHERE designation = 'Ventilateur 1';
SELECT pg_temp.verifier((SELECT tag = 'FN-101A' FROM composant WHERE designation = 'Ventilateur 1'),
  'v1.7 · E-98 · Tag ajouté plus tard');
SELECT pg_temp.refus($$UPDATE composant SET tag = 'FN101A' WHERE designation = 'Ventilateur 2'$$,
  'v1.7 · E-98 · Unicité normalisée du tag maintenue quand il est renseigné');
SELECT pg_temp.verifier((SELECT r.trouve_par = 'REFERENCE PHOENIX' AND r.exact
    FROM rechercher_composant((SELECT lower(replace(reference, '-', ' ')) FROM composant WHERE designation = 'Ventilateur 2')) r),
  'v1.7 · E-97 · La recherche universelle retrouve un composant par sa référence générée');
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM v_composant_identifiants i JOIN composant k USING (composant_id)
  WHERE k.designation = 'Ventilateur 1'),
  'v1.7 · Fiche composant : référence Phoenix et tag');

-- Documents : référence générée, famille en fin (E-97, DV-03 modifiée) ; valeur fournie acceptée
INSERT INTO document (projet_id, package_id, titre, famille, cree_par)
  SELECT pk.projet_id, pk.package_id, 'Datasheet ventilateur', 'DS', 0
    FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01';
INSERT INTO document (projet_id, titre, famille, cree_par)
  SELECT projet_id, 'Spécification générale', 'SPEC', 0 FROM projet WHERE nom = 'Projet v1.7 A';
INSERT INTO document (projet_id, reference, titre, famille, cree_par)
  SELECT projet_id, 'MARSA-TS-A3', 'Spécification du client (référence reprise)', 'SPEC', 0 FROM projet WHERE nom = 'Projet v1.7 A';
SELECT pg_temp.verifier(
  (SELECT reference FROM document WHERE titre = 'Datasheet ventilateur')
    = (SELECT code_projet || '-FAN-01-001-DS' FROM projet WHERE nom = 'Projet v1.7 A')
  AND (SELECT reference FROM document WHERE titre = 'Spécification générale')
    = (SELECT code_projet || '-GEN-001-SPEC' FROM projet WHERE nom = 'Projet v1.7 A')
  AND NOT EXISTS (SELECT 1 FROM document WHERE reference = 'MARSA-TS-A3')
  AND (SELECT reference FROM document WHERE titre = 'Spécification du client (référence reprise)')
    = (SELECT code_projet || '-GEN-002-SPEC' FROM projet WHERE nom = 'Projet v1.7 A'),
  'v1.7 · E-97 · Référence document générée <PROJET>-<PACKAGE|GEN>-NNN-<FAMILLE> ; v1.23 · E-125 : une référence fournie est remplacée');

-- Paramètres du format (ADM) : nombre de chiffres modifiable, valeurs contrôlées
SELECT pg_temp.qui('adm@test');
UPDATE parametre SET valeur = '4' WHERE code = 'REF_CHIFFRES_COMPOSANT';
SELECT pg_temp.refus($$UPDATE parametre SET valeur = '9' WHERE code = 'REF_CHIFFRES_PROJET'$$,
  'v1.7 · E-97 · Paramètre : nombre de chiffres entre 1 et 6');
SELECT pg_temp.refus($$UPDATE parametre SET valeur = 'tk-' WHERE code = 'REF_PREFIXE_PROJET'$$,
  'v1.7 · E-97 · Paramètre : préfixe en majuscules, sans séparateur');
SELECT pg_temp.qui('pm@test');
INSERT INTO composant (package_id, projet_id, designation, cree_par)
  SELECT pk.package_id, pk.projet_id, 'Ventilateur 4', 0
    FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01';
SELECT pg_temp.verifier((SELECT reference ~ '-FAN-01-0004$' FROM composant WHERE designation = 'Ventilateur 4'),
  'v1.7 · E-97 · Paramètre ADM appliqué au composant suivant (4 chiffres), numéro jamais réutilisé');

-- Phases des pièces exigées (E-100). Depuis la v1.16, la base attribue le numéro de RFQ : la RFQ est retrouvée par son package.
INSERT INTO rfq (package_id, numero_rfq, cree_par)
  SELECT pk.package_id, 'RFQ-V17-FAN-01', 0 FROM package pk JOIN projet pr USING (projet_id)
   WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01';
SELECT pg_temp.refus($$INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par)
  SELECT rfq_id, 'LETTRE_RFQ', 'COMMANDE', 0 FROM rfq WHERE package_id = (SELECT pk.package_id FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01')$$,
  'v1.7 · E-100 · Pièce envoyée par Orvaine : toujours en phase OFFRE');
SELECT pg_temp.refus($$INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par)
  SELECT rfq_id, 'GARANTIE', 'APRES', 0 FROM rfq WHERE package_id = (SELECT pk.package_id FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01')$$,
  'v1.7 · E-100 · Phase limitée à OFFRE, ATTRIBUTION, COMMANDE');
INSERT INTO piece_exigee (rfq_id, type_piece, phase, fixe_par)
  SELECT rfq_id, 'GA_FOURNISSEUR', 'COMMANDE', 0 FROM rfq WHERE package_id = (SELECT pk.package_id FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01');
SELECT pg_temp.verifier((SELECT pe.phase = 'COMMANDE' FROM piece_exigee pe JOIN rfq USING (rfq_id)
  WHERE rfq.package_id = (SELECT pk.package_id FROM package pk JOIN projet pr USING (projet_id) WHERE pr.nom = 'Projet v1.7 A' AND pk.code_package = 'FAN-01') AND pe.type_piece = 'GA_FOURNISSEUR'),
  'v1.7 · E-100 · Plan GA du fournisseur demandé après la commande');
-- Complétude : on ajoute deux pièces obligatoires à la RFQ MOT-01 (règle « liste figée »
-- écartée le temps du test) : seule la pièce de phase OFFRE rend l'offre de WENDAR incomplète.
ALTER TABLE piece_exigee DISABLE TRIGGER b_regle;
INSERT INTO piece_exigee (rfq_id, type_piece, obligatoire, phase, fixe_par)
  SELECT rfq_id, v.t, true, v.p, pg_temp.u('ing@test') FROM rfq, (VALUES ('GARANTIE', 'COMMANDE'), ('DECLARATION_CE', 'OFFRE')) v(t, p)
   WHERE numero_rfq = 'RFQ-ORV-2026-CW200-MOT-01';
ALTER TABLE piece_exigee ENABLE TRIGGER b_regle;
SELECT pg_temp.verifier('pièce : DECLARATION_CE' = ANY (manques_version(pg_temp.vder('WENDAR')))
  AND NOT ('pièce : GARANTIE' = ANY (manques_version(pg_temp.vder('WENDAR')))),
  'v1.7 · E-100 · Seules les pièces de phase OFFRE rendent une offre incomplète');

-- Identifiant d'annuaire (G6) : unique, jamais dans le journal (E-70)
SELECT pg_temp.qui('adm@test');
UPDATE utilisateur SET id_annuaire = 'oid-test-0001' WHERE email = 'ing@test';
SELECT pg_temp.refus($$UPDATE utilisateur SET id_annuaire = 'oid-test-0001' WHERE email = 'pm@test'$$,
  'v1.7 · G6 · Identifiant d''annuaire unique');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM journal WHERE details::text LIKE '%oid-test-0001%'),
  'v1.7 · G6 · Identifiant d''annuaire jamais écrit dans le journal');

-- 22. Version 1.8 : corrections de la réunion du 04/11 (E-106, E-109 à E-111) ---------
CREATE TEMP TABLE p18 AS SELECT projet_id AS id FROM projet WHERE nom = 'Projet v1.7 A';

-- E-109 · Le PM du projet affecte et retire les ING et SAV de son projet
SELECT pg_temp.qui('pm@test');
INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT id, pg_temp.u(m), r FROM p18, (VALUES ('ing@test','ING'), ('sav@test','SAV')) v(m, r);
SELECT pg_temp.verifier((SELECT count(*) = 2 AND bool_and(affecte_par = pg_temp.u('pm@test')) FROM affectation
  WHERE projet_id = (SELECT id FROM p18) AND role_code IN ('ING','SAV')),
  'v1.8 · E-109 · Le PM du projet affecte un ingénieur et un SAV (auteur gardé)');
SELECT pg_temp.refus($$INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT id, pg_temp.u('ing2@test'), 'PM' FROM p18$$, 'v1.8 · E-109 · Le PM n''affecte pas un autre PM (réservé à l''ADM)');
SELECT pg_temp.refus($$UPDATE affectation SET role_code = 'PM'
  WHERE projet_id = (SELECT id FROM p18) AND utilisateur_id = pg_temp.u('ing@test')$$,
  'v1.8 · E-109 · Le PM ne fait pas d''un ingénieur un PM');
SELECT pg_temp.refus($$UPDATE affectation SET actif = false
  WHERE projet_id = (SELECT id FROM p18) AND utilisateur_id = pg_temp.u('pm@test')$$,
  'v1.8 · E-109 · Le PM ne retire pas sa propre affectation');
UPDATE affectation SET actif = false WHERE projet_id = (SELECT id FROM p18) AND utilisateur_id = pg_temp.u('sav@test');
SELECT pg_temp.verifier((SELECT NOT actif FROM affectation
  WHERE projet_id = (SELECT id FROM p18) AND utilisateur_id = pg_temp.u('sav@test')),
  'v1.8 · E-109 · Le PM retire un SAV (désactivation, jamais suppression)');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT id, pg_temp.u('ing2@test'), 'ING' FROM p18$$, 'v1.8 · E-109 · Un ingénieur du projet n''affecte personne');

-- E-110 · Nom du projet modifiable avec un motif, gardé au journal
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE projet SET nom = 'Projet v1.8 renommé' WHERE projet_id = (SELECT id FROM p18)$$,
  'v1.8 · E-110 · Renommer un projet sans motif : refusé');
SELECT set_config('phoenix.motif', 'Nom contractuel corrigé (avenant 2)', true);
UPDATE projet SET nom = 'Projet v1.8 renommé' WHERE projet_id = (SELECT id FROM p18);
SELECT set_config('phoenix.motif', '', true);
SELECT pg_temp.verifier((SELECT details ->> 'ancien' = 'Projet v1.7 A' AND details ->> 'nouveau' = 'Projet v1.8 renommé'
     AND details ->> 'motif' LIKE 'Nom contractuel%' AND utilisateur_id = pg_temp.u('pm@test')
    FROM journal WHERE action = 'RENOMMAGE' AND objet_id = (SELECT id FROM p18)::text)
  AND (SELECT code_projet ~ '^ORV-' FROM projet WHERE projet_id = (SELECT id FROM p18)),
  'v1.8 · E-110 · Projet renommé : ancien nom, nouveau nom et motif au journal ; code inchangé');

-- E-111 · Types de composant admis par type de package
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO composant (package_id, projet_id, designation, type_composant, cree_par)
  SELECT package_id, projet_id, 'Moteur égaré', 'MOTEUR', 0 FROM package
   WHERE projet_id = (SELECT id FROM p18) AND code_package = 'FAN-01'$$,
  'v1.8 · E-111 · Moteur dans un package ventilateur : refusé (type hors du package)');
INSERT INTO composant (package_id, projet_id, designation, type_composant, cree_par)
  SELECT package_id, projet_id, 'Arbre de transmission, cellule 1', 'ARBRE', 0 FROM package
   WHERE projet_id = (SELECT id FROM p18) AND code_package = 'FAN-01';
SELECT pg_temp.verifier((SELECT nature = 'COMPOSANT' FROM composant WHERE designation = 'Arbre de transmission, cellule 1'),
  'v1.8 · E-111 · Arbre de transmission admis dans un package ventilateur (nature déduite : composant)');
SELECT pg_temp.refus($$UPDATE composant SET type_composant = 'POMPE' WHERE designation = 'Arbre de transmission, cellule 1'$$,
  'v1.8 · E-111 · Changer le type d''un composant pour un type hors du package : refusé');
SELECT pg_temp.refus($$INSERT INTO type_package_composant VALUES ('FAN','MOTEUR')$$,
  'v1.8 · E-111 · Liste des types par package gérée par l''ADM uniquement');
SELECT pg_temp.qui('adm@test');
INSERT INTO type_package_composant VALUES ('FAN','MOTEUR');
DELETE FROM type_package_composant WHERE type_package = 'FAN' AND type_composant = 'MOTEUR';
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM type_package_composant WHERE type_package = 'FAN' AND type_composant = 'MOTEUR')
  AND (SELECT count(*) = 2 FROM journal WHERE objet_type = 'type_package_composant'),
  'v1.8 · E-111 · L''ADM ajoute puis retire un type admis ; les deux gestes sont journalisés');

-- E-106 · Exigence supprimable avant la publication de la RFQ, avec un motif
SELECT pg_temp.qui('ing@test');
INSERT INTO composant (package_id, projet_id, designation, type_composant, cree_par)
  SELECT package_id, projet_id, 'Ventilateur de secours 1', 'VENTILATEUR', 0 FROM package
   WHERE projet_id = (SELECT id FROM p18) AND code_package = 'FAN-02';
INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min)
  SELECT composant_id, projet_id, c, 'MIN', 30 FROM composant, (VALUES ('PUISSANCE_NOMINALE'), ('DEBIT')) v(c)
   WHERE designation = 'Ventilateur de secours 1';
SELECT pg_temp.refus($$DELETE FROM exigence WHERE caracteristique = 'DEBIT'
  AND composant_id = (SELECT composant_id FROM composant WHERE designation = 'Ventilateur de secours 1')$$,
  'v1.8 · E-106 · Supprimer une exigence sans motif : refusé');
SELECT set_config('phoenix.motif', 'Saisie en double, valeur reprise de la datasheet', true);
DELETE FROM exigence WHERE caracteristique = 'DEBIT'
  AND composant_id = (SELECT composant_id FROM composant WHERE designation = 'Ventilateur de secours 1');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM exigence e JOIN composant k USING (composant_id)
    WHERE k.designation = 'Ventilateur de secours 1' AND e.caracteristique = 'DEBIT')
  AND EXISTS (SELECT 1 FROM journal WHERE action = 'SUPPRESSION' AND objet_type = 'exigence'
                AND details ->> 'motif' LIKE 'Saisie en double%' AND utilisateur_id = pg_temp.u('ing@test'))
  AND EXISTS (SELECT 1 FROM journal WHERE action = 'DELETE' AND objet_type = 'exigence' AND details ? 'avant'),
  'v1.8 · E-106 · Exigence supprimée avant publication : motif et contenu gardés au journal');
SELECT pg_temp.refus($$DELETE FROM exigence WHERE projet_id = (SELECT projet_id FROM projet WHERE code_projet = 'ORV-2026-CW200')$$,
  'v1.8 · E-106 · Exigence d''une RFQ publiée : suppression refusée, même avec un motif (la désactiver)');
SELECT set_config('phoenix.motif', '', true);
UPDATE exigence SET actif = false WHERE caracteristique = 'PUISSANCE_NOMINALE'
  AND composant_id = (SELECT composant_id FROM composant WHERE designation = 'Ventilateur de secours 1');
UPDATE exigence SET actif = true WHERE caracteristique = 'PUISSANCE_NOMINALE'
  AND composant_id = (SELECT composant_id FROM composant WHERE designation = 'Ventilateur de secours 1');
SELECT pg_temp.verifier((SELECT actif FROM exigence e JOIN composant k USING (composant_id)
    WHERE k.designation = 'Ventilateur de secours 1' AND e.caracteristique = 'PUISSANCE_NOMINALE'),
  'v1.8 · E-106 · Exigence désactivée puis réactivée avant publication (elle reste en base)');

-- v1.10 · E-120 · Propriétaire de tous les objets du schéma
SELECT pg_temp.verifier(
  (SELECT pg_get_userbyid(nspowner) = 'phoenix_migration' FROM pg_namespace WHERE nspname = 'phoenix')
  AND NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'phoenix' AND tableowner <> 'phoenix_migration')
  AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'phoenix'::regnamespace AND pg_get_userbyid(proowner) <> 'phoenix_migration'),
  'v1.10 · E-120 · Le schéma, les tables et les fonctions appartiennent à phoenix_migration');

-- v1.13 · E-128 · Suivi des migrations
SELECT pg_temp.verifier((SELECT count(*) = 1 FROM migration_appliquee WHERE numero = 1 AND nom = 'suivi_migrations'),
  'v1.13 · E-128 · Une base neuve inscrit la migration 0001 comme déjà appliquée');
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api', 'phoenix.migration_appliquee', 'SELECT')
    AND NOT has_table_privilege('phoenix_api', 'phoenix.migration_appliquee', 'INSERT')
    AND NOT has_table_privilege('phoenix_traitement', 'phoenix.migration_appliquee', 'INSERT'),
  'v1.13 · E-128 · L''API et le traitement n''ont aucun accès au suivi des migrations');

-- v1.14 · Rôle SAV, annulation d'un projet, caractéristiques proposées
SELECT pg_temp.qui('adm@test');
SELECT pg_temp.refus($$UPDATE affectation SET role_code = 'ING' WHERE utilisateur_id = pg_temp.u('sav@test')$$,
  'v1.14 · Un compte du groupe SAV ne reçoit pas le rôle ING sur un projet');
UPDATE utilisateur SET role_defaut = 'SAV' WHERE utilisateur_id = pg_temp.u('ing3@test');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM affectation WHERE utilisateur_id = pg_temp.u('ing3@test') AND role_code <> 'SAV')
    AND EXISTS (SELECT 1 FROM affectation WHERE utilisateur_id = pg_temp.u('ing3@test')),
  'v1.14 · Un compte qui passe dans le groupe SAV garde ses projets, en rôle SAV');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$DELETE FROM type_composant_caracteristique WHERE type_composant = 'MOTEUR' AND caracteristique = 'ATEX'$$,
  'v1.14 · Caractéristiques proposées : gérées par l''ADM uniquement');
SELECT set_config('phoenix.motif', 'Projet créé par erreur', true);
SELECT pg_temp.refus($$UPDATE projet SET statut = 'ANNULE' WHERE code_projet = 'ORV-2026-CW200'$$,
  'v1.14 · Seul un projet en cours s''annule (celui-ci est clôturé)');
SELECT set_config('phoenix.motif', '', true);

-- v1.15 · Index des clés étrangères lues par l'application
SELECT pg_temp.verifier((SELECT count(*) = 15 FROM pg_indexes WHERE schemaname = 'phoenix' AND indexname IN ('affectation_utilisateur_id_idx', 'composant_package_id_idx', 'document_package_id_idx', 'document_commande_id_idx', 'document_composant_composant_id_idx', 'alias_composant_composant_id_idx', 'valeur_offre_exigence_id_idx', 'ecart_version_id_idx', 'decision_offre_id_idx', 'commande_offre_id_idx', 'message_offre_id_idx', 'message_rfq_id_idx', 'invitation_fournisseur_id_idx', 'offre_fournisseur_id_idx', 'utilisateur_organisation_id_idx')),
  'v1.15 · Les 15 clés étrangères lues par l''application sont indexées');

-- v1.16 · Numéro de RFQ attribué par la base
SELECT pg_temp.verifier((SELECT count(*) > 0 AND bool_and(r.numero_rfq = 'RFQ-' || p.code_projet || '-' || pk.code_package)
    FROM rfq r JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id),
  'v1.16 · Numéro de RFQ attribué par la base (RFQ-<projet>-<package>), la valeur saisie est remplacée');
SELECT pg_temp.refus($$UPDATE rfq SET numero_rfq = 'RFQ-AUTRE'$$, 'v1.16 · Le numéro d''une RFQ ne se modifie pas');

-- v1.17 · Alerte « offre déposée » (C40) : créée par la base à chaque version, pour les ING et PM du projet
SELECT pg_temp.verifier((SELECT count(*) > 0 FROM notification)
  AND NOT EXISTS (SELECT 1 FROM version_offre v WHERE NOT EXISTS (SELECT 1 FROM notification n WHERE n.objet_type = 'offre' AND n.objet_id = v.offre_id)),
  'v1.17 · Chaque version d''offre déposée a créé une alerte');
-- (ing3@test, ING au moment des dépôts puis passé au groupe SAV en v1.14, garde ses alertes d'alors)
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM notification WHERE destinataire_id = pg_temp.u('ing@test'))
  AND EXISTS (SELECT 1 FROM notification WHERE destinataire_id = pg_temp.u('pm@test'))
  AND NOT EXISTS (SELECT 1 FROM notification WHERE destinataire_id = pg_temp.u('sav@test'))
  AND NOT EXISTS (SELECT 1 FROM notification n JOIN utilisateur u ON u.utilisateur_id = n.destinataire_id WHERE u.role_defaut IN ('FOU','ADM')),
  'v1.17 · Alerte adressée aux ING et PM du projet : ni au SAV, ni à un fournisseur, ni à l''ADM');
SELECT pg_temp.verifier((SELECT count(*) FROM notification n JOIN offre o ON o.offre_id = n.objet_id JOIN rfq r ON r.rfq_id = o.rfq_id
    WHERE n.texte = 'Offre déposée · BRANNEC · version 1 · ' || r.numero_rfq) > 0
  AND EXISTS (SELECT 1 FROM notification WHERE texte LIKE 'Offre déposée · % · version finale · RFQ-%'),
  'v1.17 · Texte de l''alerte : fournisseur, version (ou « version finale ») et numéro de RFQ, sans prix');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO notification (destinataire_id, projet_id, type_notification, objet_type, objet_id, texte)
  SELECT pg_temp.u('pm@test'), projet_id, 'OFFRE_DEPOSEE', 'offre', 1, 'Fausse alerte' FROM projet LIMIT 1$$,
  'v1.17 · Une alerte n''est créée que par la base');
SELECT pg_temp.refus($$UPDATE notification SET lue_le = now() WHERE notification_id = (SELECT min(notification_id) FROM notification WHERE destinataire_id = pg_temp.u('ing@test'))$$,
  'v1.17 · Une alerte n''est marquée lue que par son destinataire');
SELECT pg_temp.qui('ing@test');
UPDATE notification SET lue_le = now() WHERE notification_id = (SELECT min(notification_id) FROM notification WHERE destinataire_id = pg_temp.u('ing@test'));
SELECT pg_temp.verifier((SELECT lue_le IS NOT NULL FROM notification WHERE notification_id = (SELECT min(notification_id) FROM notification WHERE destinataire_id = pg_temp.u('ing@test'))),
  'v1.17 · Le destinataire marque son alerte lue');
SELECT pg_temp.refus($$UPDATE notification SET lue_le = now() WHERE notification_id = (SELECT min(notification_id) FROM notification WHERE destinataire_id = pg_temp.u('ing@test'))$$,
  'v1.17 · Une alerte se marque lue une seule fois');
SELECT pg_temp.refus($$UPDATE notification SET texte = 'Modifié', lue_le = now() WHERE notification_id = (SELECT max(notification_id) FROM notification WHERE destinataire_id = pg_temp.u('ing@test'))$$,
  'v1.17 · Le contenu d''une alerte ne se modifie pas');
SELECT pg_temp.refus($$DELETE FROM notification WHERE destinataire_id = pg_temp.u('ing@test')$$,
  'v1.17 · Une alerte n''est jamais supprimée');

-- v1.18 · Clés d'idempotence des dépôts (C41) : propres à chaque compte, posées au nom du compte connecté
SELECT pg_temp.qui('ing@test');
INSERT INTO cle_idempotence (utilisateur_id, cle, requete) VALUES (0, 'essai-cle-idempotence-0001', 'POST /api/interne/projets/1/documents');
SELECT pg_temp.verifier((SELECT utilisateur_id = pg_temp.u('ing@test') FROM cle_idempotence WHERE cle = 'essai-cle-idempotence-0001'),
  'v1.18 · Clé d''idempotence posée au nom du compte connecté, quelle que soit la valeur envoyée');
SELECT pg_temp.refus($$INSERT INTO cle_idempotence (utilisateur_id, cle, requete) VALUES (0, 'essai-cle-idempotence-0001', 'POST /api/interne/projets/1/documents')$$,
  'v1.18 · Une même clé n''est réservée qu''une fois par compte');
SELECT pg_temp.refus($$INSERT INTO cle_idempotence (utilisateur_id, cle, requete) VALUES (0, 'courte', 'POST /x')$$,
  'v1.18 · Clé d''idempotence de 16 à 128 caractères sûrs seulement');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE cle_idempotence SET statut_http = 201, reponse = '{}' WHERE cle = 'essai-cle-idempotence-0001'$$,
  'v1.18 · Un compte ne complète pas la clé d''un autre');
SELECT pg_temp.refus($$DELETE FROM cle_idempotence WHERE cle = 'essai-cle-idempotence-0001'$$,
  'v1.18 · Un compte ne retire pas la clé d''un autre');
SELECT pg_temp.qui('ing@test');
UPDATE cle_idempotence SET statut_http = 201, reponse = '{"document_id": 1}' WHERE cle = 'essai-cle-idempotence-0001';
SELECT pg_temp.refus($$UPDATE cle_idempotence SET requete = 'POST /api/autre' WHERE cle = 'essai-cle-idempotence-0001'$$,
  'v1.18 · La requête liée à une clé ne change pas');
DELETE FROM cle_idempotence WHERE cle = 'essai-cle-idempotence-0001';
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM cle_idempotence),
  'v1.18 · Le compte complète puis retire sa propre clé (réservation d''un dépôt en échec)');

-- v1.19 · Réactivation d'un compte avec motif (retour d'Axel du 12/11)
SELECT pg_temp.qui('adm@test');
UPDATE utilisateur SET actif = false WHERE email = 'brannec@test';
SELECT pg_temp.refus($$UPDATE utilisateur SET actif = true WHERE email = 'brannec@test'$$,
  'v1.19 · Réactiver un compte sans motif : refusé');
SELECT set_config('phoenix.motif', 'Fournisseur de nouveau consulté sur un projet de 2028', true);
UPDATE utilisateur SET actif = true WHERE email = 'brannec@test';
SELECT pg_temp.verifier((SELECT actif FROM utilisateur WHERE email = 'brannec@test')
  AND EXISTS (SELECT 1 FROM journal WHERE action = 'REACTIVATION' AND objet_id = pg_temp.u('brannec@test')::text
                AND utilisateur_id = pg_temp.u('adm@test') AND details ->> 'motif' = 'Fournisseur de nouveau consulté sur un projet de 2028'),
  'v1.19 · Compte réactivé par l''ADM, motif gardé au journal avec son auteur');
SELECT pg_temp.refus($$UPDATE utilisateur SET actif = true WHERE email LIKE 'anonyme-%@invalid'$$,
  'v1.19 · Un compte anonymisé ne se réactive jamais (RGPD)');
SELECT set_config('phoenix.motif', '', true);

-- v1.20 · Annulation d'une RFQ en brouillon (retour d'Axel du 12/11) : refusée jusqu'en v1.19 par rfq_check
SELECT pg_temp.qui('pm@test');
CREATE TEMP TABLE r20 AS SELECT r.rfq_id AS id FROM rfq r JOIN package pk USING (package_id)
  WHERE pk.projet_id = (SELECT id FROM p18) AND pk.code_package = 'FAN-01';
SELECT pg_temp.verifier((SELECT statut = 'BROUILLON' AND publiee_le IS NULL FROM rfq WHERE rfq_id = (SELECT id FROM r20)),
  'v1.20 · Point de départ : une RFQ en brouillon, jamais publiée');
UPDATE rfq SET statut = 'ANNULEE' WHERE rfq_id = (SELECT id FROM r20);
SELECT pg_temp.verifier((SELECT statut = 'ANNULEE' FROM rfq WHERE rfq_id = (SELECT id FROM r20)),
  'v1.20 · Une RFQ en brouillon s''annule');
SELECT pg_temp.refus($$UPDATE rfq SET date_limite = now() + interval '30 days' WHERE rfq_id = (SELECT id FROM r20)$$,
  'v1.20 · Une RFQ annulée est figée');
UPDATE rfq SET statut = 'BROUILLON' WHERE rfq_id = (SELECT id FROM r20);
SELECT pg_temp.verifier((SELECT statut = 'BROUILLON' FROM rfq WHERE rfq_id = (SELECT id FROM r20)),
  'v1.20 · Un brouillon annulé, jamais publié, se reprend');
SELECT pg_temp.refus($$UPDATE rfq SET statut = 'ANNULEE' WHERE statut = 'ATTRIBUEE'$$,
  'v1.20 · Une RFQ attribuée ne s''annule pas');

-- v1.21 · E-127 étape 1 : le rôle de l'API fournisseur, seule exposée à Internet
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.note', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.critere', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.prix_normalise', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.valeur_offre', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.ecart', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.composant', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.journal', 'SELECT')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.v_comparaison', 'SELECT'),
  'v1.21 · E-127 · L''API fournisseur ne lit ni la grille, ni les notes, ni les prix normalisés, ni les valeurs et écarts, ni les composants, ni le journal');
SELECT pg_temp.verifier(has_column_privilege('phoenix_api_fournisseur', 'phoenix.decision', 'statut', 'SELECT')
  AND NOT has_column_privilege('phoenix_api_fournisseur', 'phoenix.decision', 'justification', 'SELECT'),
  'v1.21 · E-127 · D''une décision, l''API fournisseur ne lit que le statut, jamais la justification');
SELECT pg_temp.verifier(NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.rfq', 'UPDATE')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.panel', 'DELETE')
  AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.note', 'INSERT')
  AND NOT has_function_privilege('phoenix_api_fournisseur', 'phoenix.resultat_antivirus(bigint, boolean, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('phoenix_api_fournisseur', 'phoenix.archiver_projets(date)', 'EXECUTE'),
  'v1.21 · E-127 · L''API fournisseur ne modifie ni RFQ ni panel, ne note pas, ne pose aucun résultat antivirus');
SELECT set_config('test.ing', pg_temp.u('pm@test')::text, true), set_config('test.fou', pg_temp.u('wendar@test')::text, true);
SET ROLE phoenix_api_fournisseur;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  BEGIN
    PERFORM phoenix.utilisateur_courant();
    PERFORM set_config('test.e127_ing', 'accepte', true);
  EXCEPTION WHEN raise_exception THEN PERFORM set_config('test.e127_ing', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.fou'), true);
  PERFORM set_config('test.e127_fou', (phoenix.utilisateur_courant() = current_setting('test.fou')::bigint)::text, true);
  BEGIN
    PERFORM count(*) FROM phoenix.note;
    PERFORM set_config('test.e127_note', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege THEN PERFORM set_config('test.e127_note', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.e127_ing') = 'refuse',
  'v1.21 · E-127 · Sur le compte de l''API fournisseur, l''identité d''un interne est refusée par la base');
SELECT pg_temp.verifier(current_setting('test.e127_fou') = 'true',
  'v1.21 · E-127 · Sur le même compte, un compte fournisseur agit normalement');
SELECT pg_temp.verifier(current_setting('test.e127_note') = 'refuse',
  'v1.21 · E-127 · Lecture des notes par le compte de l''API fournisseur : permission refusée');

-- v1.22 · Demande de réactivation d'un contact fournisseur désactivé (ING ou PM du projet → alerte aux ADM)
SELECT pg_temp.qui('adm@test');
UPDATE utilisateur SET actif = false WHERE email = 'brannec@test';
SELECT pg_temp.qui('ing@test');
SELECT set_config('test.demandes', demander_reactivation(pg_temp.u('brannec@test'), (SELECT id FROM r20))::text, true);
SELECT pg_temp.verifier(current_setting('test.demandes')::int = (SELECT count(*) FROM utilisateur WHERE role_defaut = 'ADM' AND actif)
  AND EXISTS (SELECT 1 FROM notification WHERE destinataire_id = pg_temp.u('adm@test') AND type_notification = 'REACTIVATION_DEMANDEE'
                AND objet_type = 'utilisateur' AND objet_id = pg_temp.u('brannec@test') AND texte LIKE 'Réactivation demandée · %BRANNEC%'),
  'v1.22 · L''ING du projet demande la réactivation d''un contact désactivé : chaque ADM actif reçoit l''alerte');
SELECT pg_temp.verifier(demander_reactivation(pg_temp.u('brannec@test'), (SELECT id FROM r20)) = 0,
  'v1.22 · Une seconde demande, avant lecture par l''ADM, ne crée pas de doublon');
SELECT pg_temp.refus($$SELECT demander_reactivation(pg_temp.u('wendar@test'), (SELECT id FROM r20))$$,
  'v1.22 · Demande pour un compte actif : refusée');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$SELECT demander_reactivation(pg_temp.u('brannec@test'), (SELECT id FROM r20))$$,
  'v1.22 · Demande par le SAV du projet : refusée (ING ou PM seulement)');
SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$SELECT demander_reactivation(pg_temp.u('brannec@test'), (SELECT id FROM r20))$$,
  'v1.22 · Demande par un ING d''un autre projet : refusée');
SELECT pg_temp.verifier(has_function_privilege('phoenix_api', 'phoenix.demander_reactivation(bigint, bigint)', 'EXECUTE')
  AND NOT has_function_privilege('phoenix_api_fournisseur', 'phoenix.demander_reactivation(bigint, bigint)', 'EXECUTE'),
  'v1.22 · Demande de réactivation : API interne seulement, jamais l''API fournisseur (E-127)');
SELECT pg_temp.qui('adm@test');
SELECT set_config('phoenix.motif', 'Demande de l''ingénieur du projet, contact de nouveau consulté', true);
UPDATE utilisateur SET actif = true WHERE email = 'brannec@test';
SELECT set_config('phoenix.motif', '', true);

-- v1.23 · E-146 · Habilitation par personne, fixée par l'ADM avec motif ; niveau d'un document qui ne baisse jamais
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('ing3@test'), 'SECRET', 'Habilitation demandée par le PM', 0)$$,
  'v1.23 · E-146 · Habilitation fixée par le PM : refusée (ADM uniquement)');
SELECT pg_temp.qui('adm@test');
INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active)
  VALUES (pg_temp.org('Orvaine Industrie'), 'ing4@test', 'Ingénieur 4', 'ING', true);
SELECT pg_temp.refus($$INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('wendar@test'), 'CONFIDENTIAL', 'Contact fournisseur habilité', 0)$$,
  'v1.23 · E-146 · Habilitation d''un compte fournisseur : refusée (il reste limité à ses pièces)');
SELECT pg_temp.refus($$INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('ing4@test'), 'SECRET', 'x', 0)$$,
  'v1.23 · E-146 · Habilitation sans motif réel : refusée');
INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('ing4@test'), 'RESTRICTED', 'Ingénieur en période d''essai, accès limité', 0);
SELECT pg_temp.verifier(habilitation_de(pg_temp.u('ing4@test')) = 'RESTRICTED'
  AND (SELECT fixee_par = pg_temp.u('adm@test') FROM habilitation WHERE utilisateur_id = pg_temp.u('ing4@test'))
  AND EXISTS (SELECT 1 FROM journal WHERE objet_type = 'habilitation' AND objet_id = pg_temp.u('ing4@test')::text),
  'v1.23 · E-146 · L''ADM fixe l''habilitation d''un ingénieur : auteur imposé, gardée au journal');
SELECT pg_temp.verifier(habilitation_de(pg_temp.u('ing2@test')) IS NULL,
  'v1.23 · E-146 · Sans habilitation fixée, seul le plafond du rôle s''applique (comptes existants inchangés)');
SELECT pg_temp.refus($$INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT projet_id, pg_temp.u('ing4@test'), 'ING' FROM projet WHERE projet_id = (SELECT id FROM p18)$$,
  'v1.23 · E-146 · Affectation à un projet Confidentiel d''une personne habilitée Restreint : refusée');
UPDATE habilitation SET niveau = 'CONFIDENTIAL', motif = 'Période d''essai terminée, habilitation relevée'
 WHERE utilisateur_id = pg_temp.u('ing4@test');
INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT projet_id, pg_temp.u('ing4@test'), 'ING' FROM projet WHERE projet_id = (SELECT id FROM p18);
SELECT pg_temp.verifier(role_sur_projet(pg_temp.u('ing4@test'), (SELECT projet_id FROM projet WHERE projet_id = (SELECT id FROM p18))) = 'ING',
  'v1.23 · E-146 · Habilitation relevée à Confidentiel : l''affectation au même projet est acceptée');
SELECT pg_temp.refus($$UPDATE habilitation SET niveau = 'RESTRICTED', motif = 'Retour en arrière demandé'
  WHERE utilisateur_id = pg_temp.u('ing4@test')$$,
  'v1.23 · E-146 · Habilitation abaissée sous le niveau d''un projet où la personne est affectée : refusée');
SELECT pg_temp.refus($$DELETE FROM habilitation$$, 'v1.23 · E-146 · Habilitation non supprimable');
SELECT pg_temp.qui('ing4@test');
SELECT pg_temp.refus($$INSERT INTO document (projet_id, titre, famille, classification, cree_par)
  SELECT projet_id, 'Note de calcul (savoir-faire)', 'SPEC', 'SECRET', 0 FROM projet WHERE projet_id = (SELECT id FROM p18)$$,
  'v1.23 · E-146 · Dépôt d''un document Secret par une personne habilitée Confidentiel : refusé');
INSERT INTO document (projet_id, titre, famille, classification, cree_par)
  SELECT projet_id, 'Note de calcul', 'SPEC', 'CONFIDENTIAL', 0 FROM projet WHERE projet_id = (SELECT id FROM p18);
SELECT pg_temp.refus($$UPDATE document SET classification = 'SECRET' WHERE titre = 'Note de calcul'$$,
  'v1.23 · E-146 · Niveau d''un document monté au-dessus de l''habilitation de qui le change : refusé');
SELECT pg_temp.qui('ing@test');
UPDATE document SET classification = 'SECRET' WHERE titre = 'Note de calcul';
SELECT pg_temp.verifier((SELECT classification = 'SECRET' FROM document WHERE titre = 'Note de calcul'),
  'v1.23 · E-146 · Le niveau d''un document peut monter (Confidentiel vers Secret)');
SELECT pg_temp.refus($$UPDATE document SET classification = 'CONFIDENTIAL' WHERE titre = 'Note de calcul'$$,
  'v1.23 · E-146 · Le niveau d''un document ne baisse jamais (Secret vers Confidentiel refusé)');

-- v1.23 · E-145 et E-147 · Matrice des droits
SELECT pg_temp.verifier((SELECT count(*) FROM permission) = 77
  AND EXISTS (SELECT 1 FROM permission WHERE role_code = 'PM' AND action = 'PRIX_NORMALISE')
  AND NOT EXISTS (SELECT 1 FROM permission WHERE role_code = 'ING' AND action = 'PRIX_NORMALISE')
  AND EXISTS (SELECT 1 FROM permission WHERE role_code = 'ING' AND action = 'JOURNAL_CONSULTER')
  AND EXISTS (SELECT 1 FROM permission WHERE role_code = 'ADM' AND action = 'JOURNAL_ANNOTER'),
  'v1.25 · Matrice de 77 droits : prix normalisé au PM (E-145), journal lu par l''ING et annoté par l''ADM (E-147)');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM permission i WHERE i.role_code = 'ING'
    AND NOT EXISTS (SELECT 1 FROM permission p WHERE p.role_code = 'PM' AND p.action = i.action)),
  'v1.25 · Le PM a chacun des droits de l''ING (règle d''Axel du 17/11)');

-- v1.23 · E-147 · Journal métier et technique ; annotations de l'ADM, l'entrée d'origine ne change jamais
SELECT pg_temp.verifier(categorie_journal_de('document', 'INSERT') = 'METIER'
  AND categorie_journal_de('composant', 'CONSULTATION') = 'TECHNIQUE'
  AND categorie_journal_de('fichier', 'INSERT') = 'TECHNIQUE'
  AND categorie_journal_de('revision_document', 'TELECHARGEMENT') = 'TECHNIQUE',
  'v1.23 · E-147 · Dépôt d''un document : métier ; consultation, téléchargement, fichier : technique');
SELECT pg_temp.refus($$INSERT INTO categorie_journal VALUES ('composant', 'CONSULTATION', 'METIER')$$,
  'v1.23 · E-147 · Catégories du journal gérées par l''ADM uniquement');
SELECT pg_temp.qui('adm@test');
INSERT INTO categorie_journal VALUES ('composant', 'CONSULTATION', 'METIER');
SELECT pg_temp.verifier(categorie_journal_de('composant', 'CONSULTATION') = 'METIER'
  AND categorie_journal_de('document', 'CONSULTATION') = 'TECHNIQUE',
  'v1.23 · E-147 · Une catégorie propre à un objet l''emporte sur la règle générale');
CREATE TEMP TABLE entree AS SELECT journal_id, horodatage, details FROM journal WHERE objet_type = 'document' ORDER BY journal_id LIMIT 1;
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO annotation_journal (journal_id, horodatage, texte, annote_par)
  SELECT journal_id, horodatage, 'Correction proposée par le PM', 0 FROM entree$$,
  'v1.23 · E-147 · Annotation du journal par le PM : refusée (ADM uniquement)');
SELECT pg_temp.qui('adm@test');
INSERT INTO annotation_journal (journal_id, horodatage, texte, annote_par)
  SELECT journal_id, horodatage, 'Titre saisi avec une faute, corrigé ensuite par l''ING', 0 FROM entree;
SELECT pg_temp.verifier((SELECT annote_par = pg_temp.u('adm@test') FROM annotation_journal)
  AND (SELECT j.details = e.details FROM journal j JOIN entree e USING (journal_id, horodatage)),
  'v1.23 · E-147 · L''ADM annote une entrée : auteur imposé, entrée d''origine inchangée');
SELECT pg_temp.refus($$UPDATE annotation_journal SET texte = 'Texte réécrit après coup'$$,
  'v1.23 · E-147 · Annotation non modifiable');
SELECT pg_temp.refus($$DELETE FROM annotation_journal$$, 'v1.23 · E-147 · Annotation non supprimable');
SELECT pg_temp.refus($$INSERT INTO annotation_journal (journal_id, horodatage, texte, annote_par)
  VALUES (-1, now(), 'Entrée qui n''existe pas', 0)$$,
  'v1.23 · E-147 · Annotation d''une entrée inconnue : refusée');
SELECT pg_temp.refus($$UPDATE journal SET details = '{}' WHERE journal_id = (SELECT journal_id FROM entree)$$,
  'v1.23 · E-147 · L''ADM ne modifie jamais le journal (D-26)');

-- v1.24 · R-DEV-06 · La confidentialité est décidée par la base, jouée sous le rôle de l'API (le superutilisateur des tests
-- ne voit pas la sécurité au niveau des lignes). Le document « Note de calcul » est Secret, projet p18 (Confidentiel).
SELECT set_config('test.p18', (SELECT id FROM p18)::text, true),
       set_config('test.pm', pg_temp.u('pm@test')::text, true), set_config('test.ing', pg_temp.u('ing@test')::text, true),
       set_config('test.ing4', pg_temp.u('ing4@test')::text, true), set_config('test.ing2', pg_temp.u('ing2@test')::text, true),
       set_config('test.adm', pg_temp.u('adm@test')::text, true);
-- v1.38 · E-181 · Le PM a le plafond de l'ING (SECRET) : sans habilitation plus basse, il lit et dépose du Secret.
-- Le dépôt est annulé aussitôt (code P0099) pour ne rien changer aux tests suivants.
SET ROLE phoenix_api;
DO $$
DECLARE vu integer; r record;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.pm'), true);
  SELECT count(*) INTO vu FROM phoenix.document WHERE titre = 'Note de calcul';
  PERFORM set_config('test.pm181_doc', vu::text, true);
  SELECT * INTO r FROM phoenix.acces_projet(current_setting('test.p18')::bigint, ARRAY['DOCUMENT_LIRE'], 'SECRET');
  PERFORM set_config('test.pm181_acces', r.statut::text, true);
  BEGIN
    INSERT INTO phoenix.document (projet_id, titre, famille, classification, cree_par)
      VALUES (current_setting('test.p18')::bigint, 'Secret du PM', 'SPEC', 'SECRET', 0);
    RAISE EXCEPTION 'annuler le dépôt d''essai' USING ERRCODE = 'P0099';
  EXCEPTION WHEN SQLSTATE 'P0099' THEN PERFORM set_config('test.pm181_depot', 'accepte', true);
            WHEN insufficient_privilege OR raise_exception THEN PERFORM set_config('test.pm181_depot', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.pm181_doc') = '1' AND current_setting('test.pm181_acces') = '200',
  'v1.38 · E-181 · Le PM sans habilitation plus basse voit le document Secret de son projet (plafond du rôle : SECRET)');
SELECT pg_temp.verifier(current_setting('test.pm181_depot') = 'accepte',
  'v1.38 · E-181 · Le PM sans habilitation plus basse dépose un document Secret');
SELECT pg_temp.verifier((SELECT count(*) FROM permission p JOIN permission i ON i.action = p.action AND i.role_code = 'ING'
                          WHERE p.role_code = 'PM' AND rang_niveau(p.niveau_max) < rang_niveau(i.niveau_max)) = 0
  AND NOT EXISTS (SELECT 1 FROM permission WHERE role_code = 'PM' AND niveau_max = 'CONFIDENTIAL'),
  'v1.38 · E-181 · Matrice : aucun droit du PM plafonné sous celui de l''ING');
-- Suite des tests : le PM est habilité Confidentiel par l'ADM ; c'est désormais son habilitation (E-146), et non son
-- rôle, qui lui ferme le Secret.
SELECT pg_temp.qui('adm@test');
INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('pm@test'), 'CONFIDENTIAL', 'PM non habilité Secret pour la suite des essais', 0);
SET ROLE phoenix_api;
DO $$
DECLARE vu integer; r record;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.pm'), true);
  SELECT count(*) INTO vu FROM phoenix.document WHERE titre = 'Note de calcul';
  PERFORM set_config('test.pm_doc', vu::text, true);
  SELECT count(*) INTO vu FROM phoenix.v_revision_fichier WHERE titre = 'Note de calcul';
  PERFORM set_config('test.pm_vue', vu::text, true);
  SELECT * INTO r FROM phoenix.acces_projet(current_setting('test.p18')::bigint, ARRAY['DOCUMENT_LIRE'], 'SECRET');
  PERFORM set_config('test.pm_acces', r.statut || ' ' || r.message, true);
  BEGIN
    INSERT INTO phoenix.document (projet_id, titre, famille, classification, cree_par)
      VALUES (current_setting('test.p18')::bigint, 'Secret du PM', 'SPEC', 'SECRET', 0);
    PERFORM set_config('test.pm_depot', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN PERFORM set_config('test.pm_depot', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  SELECT count(*) INTO vu FROM phoenix.document WHERE titre = 'Note de calcul';
  PERFORM set_config('test.ing_doc', vu::text, true);
  SELECT * INTO r FROM phoenix.acces_projet(current_setting('test.p18')::bigint, ARRAY['DOCUMENT_LIRE'], 'SECRET');
  PERFORM set_config('test.ing_acces', r.statut || ' ' || r.role, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing4'), true);
  SELECT count(*) INTO vu FROM phoenix.document WHERE titre = 'Note de calcul';
  PERFORM set_config('test.ing4_doc', vu::text, true);
  SELECT * INTO r FROM phoenix.acces_projet(current_setting('test.p18')::bigint, ARRAY['DOCUMENT_LIRE'], 'SECRET');
  PERFORM set_config('test.ing4_acces', r.statut || ' ' || r.message, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing2'), true);
  SELECT * INTO r FROM phoenix.acces_projet(current_setting('test.p18')::bigint, ARRAY['DOCUMENT_LIRE']);
  PERFORM set_config('test.ing2_acces', r.statut::text, true);
  SELECT * INTO r FROM phoenix.acces_projet(-1, ARRAY['DOCUMENT_LIRE']);
  PERFORM set_config('test.inconnu', r.statut::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.adm'), true);
  SELECT count(*) INTO vu FROM phoenix.document;
  PERFORM set_config('test.adm_doc', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.pm_doc') = '0' AND current_setting('test.pm_vue') = '0',
  'v1.24 · R-DEV-06 · Le PM (habilité Confidentiel, E-181) ne voit pas le document Secret de son projet, ni dans la table ni dans la vue des fichiers');
SELECT pg_temp.verifier(current_setting('test.pm_acces') LIKE '403 %ne couvre pas le niveau%',
  'v1.24 · R-DEV-06 · acces_projet : la base refuse au PM habilité Confidentiel la lecture Secret (403), l''API ne fait qu''appliquer');
SELECT pg_temp.verifier(current_setting('test.pm_depot') = 'refuse',
  'v1.24 · R-DEV-06 · Le PM ne dépose pas un document au-dessus de son plafond, même par une requête directe');
SELECT pg_temp.verifier(current_setting('test.ing_doc') = '1' AND current_setting('test.ing_acces') = '200 ING',
  'v1.24 · R-DEV-06 · Témoin : l''ING (plafond Secret, sans habilitation fixée) voit le document Secret');
SELECT pg_temp.verifier(current_setting('test.ing4_doc') = '0' AND current_setting('test.ing4_acces') LIKE '403 %habilitation%',
  'v1.24 · E-146 · Un ING habilité Confidentiel ne voit pas le document Secret : la base applique l''habilitation');
SELECT pg_temp.verifier(current_setting('test.ing2_acces') = '403' AND current_setting('test.inconnu') = '404',
  'v1.24 · R-DEV-06 · acces_projet : non affecté 403, projet inconnu 404');
SELECT pg_temp.verifier(current_setting('test.adm_doc') = '0',
  'v1.24 · E-121 · L''ADM ne voit aucun document, même par une requête directe');
SELECT pg_temp.verifier((SELECT count(*) FROM document WHERE titre = 'Note de calcul') = 1,
  'v1.24 · Le traitement et le diagnostic hors API voient tous les documents (règle limitée au rôle de l''API)');

-- 25. Version 1.25 : imports Excel d’Orvaine (US-03) ----------------------------------
-- Liste de composants : aperçu écrit par le traitement, composants créés par l'ING ou le PM
SELECT pg_temp.qui('pm@test');
CREATE TEMP TABLE i25 AS SELECT package_id, projet_id FROM document WHERE titre = 'Datasheet ventilateur';
CREATE TEMP TABLE f25 AS SELECT pg_temp.sha() AS s;
INSERT INTO import_liste (package_id, projet_id, fichier_id, demande_par)
  SELECT package_id, projet_id, pg_temp.fic_chemin('liste.xlsx', pg_temp.xlsx(), (SELECT s FROM f25),
         chemin_import(package_id, (SELECT s FROM f25), 'liste.xlsx')), 0 FROM i25;
CREATE TEMP TABLE imp25 AS SELECT import_id, fichier_id FROM import_liste;
SELECT pg_temp.verifier((SELECT statut = 'EN_ATTENTE' AND demande_par = pg_temp.u('pm@test') FROM import_liste),
  'v1.25 · US-03 · Import de liste demandé par le PM : en attente, auteur imposé');
SELECT pg_temp.refus($$INSERT INTO import_liste (package_id, projet_id, fichier_id, demande_par)
  SELECT package_id, projet_id, pg_temp.fic_chemin('liste.pdf', 'application/pdf', x.s, chemin_import(package_id, x.s, 'liste.pdf')), 0
    FROM i25, (SELECT pg_temp.sha() AS s) x$$, 'v1.25 · US-03 · Liste de composants : fichier .xlsx exigé');
SELECT pg_temp.qui('adm@test');
SELECT pg_temp.refus($$INSERT INTO import_liste (package_id, projet_id, fichier_id, demande_par)
  SELECT package_id, projet_id, pg_temp.fic_chemin('l2.xlsx', pg_temp.xlsx(), x.s, chemin_import(package_id, x.s, 'l2.xlsx')), 0
    FROM i25, (SELECT pg_temp.sha() AS s) x$$, 'v1.25 · US-03 · Import de liste refusé à l''ADM (ING ou PM du projet)');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_LISTE_COMPOSANTS'),
  'v1.25 · US-03 · Pas de lecture tant que l''antivirus n''a pas déclaré le fichier sain');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service antivirus, puis service Python
SELECT resultat_antivirus((SELECT fichier_id FROM imp25), true, 'ClamAV');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_LISTE_COMPOSANTS' AND fichier_id = (SELECT fichier_id FROM imp25)),
  'v1.25 · US-03 · Fichier sain : la base crée le travail de lecture de la liste');
INSERT INTO import_liste_ligne (import_id, numero, source, tag, designation, type_composant, erreur) VALUES
  ((SELECT import_id FROM imp25), 1, 'Composants!2', 'FN-301A', 'Ventilateur importé', 'VENTILATEUR', NULL),
  ((SELECT import_id FROM imp25), 2, 'Composants!3', 'FN-301B', NULL, NULL, 'désignation vide');
UPDATE import_liste SET statut = 'LU', message = '1 ligne à créer, 1 refusée';
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO import_liste_ligne (import_id, numero, source, designation)
  VALUES ((SELECT import_id FROM imp25), 3, 'x', 'Ajout à la main')$$, 'v1.25 · US-03 · L''aperçu n''est écrit que par le traitement');
SELECT pg_temp.refus($$UPDATE import_liste_ligne SET designation = 'Corrigé' WHERE numero = 2$$, 'v1.25 · US-03 · Aperçu non modifiable');
SELECT set_config('test.imp', import_id::text, true) FROM imp25;
-- joué sous le rôle réel de l'API (leçon du 17/11 : le superutilisateur ignore certaines règles)
SET ROLE phoenix_api;
SELECT set_config('test.n', phoenix.appliquer_import_liste(current_setting('test.imp')::bigint)::text, true);
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.n') = '1'
  AND (SELECT cree_par = pg_temp.u('pm@test') AND reference IS NOT NULL FROM composant WHERE tag = 'FN-301A')
  AND (SELECT composant_id IS NOT NULL FROM import_liste_ligne WHERE numero = 1)
  AND (SELECT statut = 'APPLIQUE' FROM import_liste),
  'v1.25 · US-03 · Application : une ligne valide = un composant créé sous l''identité du PM, ligne refusée ignorée');
SELECT pg_temp.refus($$SELECT appliquer_import_liste((SELECT import_id FROM imp25))$$, 'v1.25 · US-03 · Un import ne s''applique qu''une fois');
SELECT pg_temp.refus($$DELETE FROM import_liste$$, 'v1.25 · US-03 · Import non supprimable');

-- Exigences d'une datasheet Excel d’Orvaine : demande par l'ING ou le PM, lecture par le traitement
CREATE TEMP TABLE d25 AS SELECT document_id, projet_id, pg_temp.sha() AS s FROM document WHERE titre = 'Datasheet ventilateur';
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, 'A', pg_temp.fic_chemin('DS_FAN.xlsx', pg_temp.xlsx(), s, chemin_revision(document_id, 'A', s, 'DS_FAN.xlsx')), 0 FROM d25;
CREATE TEMP TABLE r25 AS SELECT rv.revision_id, rv.fichier_id FROM revision_document rv JOIN d25 USING (document_id) WHERE rv.indice_revision = 'A';
SELECT pg_temp.refus($$SELECT demander_import_exigences((SELECT revision_id FROM r25))$$,
  'v1.25 · US-03 · Import d''exigences refusé avant l''antivirus');
SELECT set_config('phoenix.utilisateur_id', '', true);
SELECT resultat_antivirus((SELECT fichier_id FROM r25), true, 'ClamAV');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_DATASHEET' AND fichier_id = (SELECT fichier_id FROM r25)),
  'v1.25 · US-03 · Une datasheet d’Orvaine saine n''est pas lue sans demande');
SELECT pg_temp.refus($$SELECT demander_import_exigences((SELECT revision_id FROM r25))$$,
  'v1.25 · US-03 · Import d''exigences refusé si la datasheet n''est liée à aucun composant');
INSERT INTO document_composant (document_id, composant_id, projet_id, lie_par)
  SELECT d25.document_id, k.composant_id, k.projet_id, 0 FROM d25, composant k WHERE k.tag = 'FN-301A';
SELECT set_config('test.rev', revision_id::text, true) FROM r25;
SET ROLE phoenix_api;
SELECT phoenix.demander_import_exigences(current_setting('test.rev')::bigint);
RESET ROLE;
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_DATASHEET' AND statut = 'EN_ATTENTE' AND fichier_id = (SELECT fichier_id FROM r25)),
  'v1.25 · US-03 · Demande du PM : la base crée le travail de lecture de la datasheet');
SELECT pg_temp.refus($$SELECT demander_import_exigences((SELECT revision_id FROM r25))$$,
  'v1.25 · US-03 · Une révision ne s''importe qu''une fois');
SELECT set_config('phoenix.utilisateur_id', '', true);   -- service Python
INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_min, source_revision_id, methode)
  SELECT k.composant_id, k.projet_id, 'PUISSANCE_NOMINALE', 'EGAL', 30, (SELECT revision_id FROM r25), 'IMPORT_EXCEL' FROM composant k WHERE k.tag = 'FN-301A';
SELECT pg_temp.verifier((SELECT methode = 'IMPORT_EXCEL' AND cree_par IS NULL AND unite = 'kW' FROM exigence
    WHERE composant_id = (SELECT composant_id FROM composant WHERE tag = 'FN-301A')),
  'v1.25 · US-03 · Exigence écrite par l''import, avec sa révision source et l''unité de la caractéristique');
SELECT pg_temp.qui('pm@test');

-- 26. Version 1.27 : documents cités dans la messagerie (R-08 étape 1, E-154) ----------------------
-- Repères : la RFQ du scénario, une pièce de son dossier publié, une révision hors dossier (datasheet, indice 0),
-- un document Secret créé par l'ING (plafond Secret), une révision d'un autre projet.
SELECT pg_temp.qui('ing@test');
SELECT set_config('test.c_rfq', min(rfq_id)::text, true) FROM rfq;
SELECT set_config('test.c_projet', projet_de_rfq(current_setting('test.c_rfq')::bigint)::text, true);
INSERT INTO document (projet_id, package_id, titre, famille, classification, cree_par)
  SELECT r.projet_id, r.package_id, 'Grille interne de dépouillement', 'SPEC', 'SECRET', 0
    FROM (SELECT pk.projet_id, pk.package_id FROM rfq JOIN package pk USING (package_id) WHERE rfq.rfq_id = current_setting('test.c_rfq')::bigint) r;
DO $$
DECLARE d bigint; s text := pg_temp.sha();
BEGIN
  SELECT document_id INTO d FROM phoenix.document WHERE titre = 'Grille interne de dépouillement';
  INSERT INTO phoenix.revision_document (document_id, indice_revision, fichier_id, deposee_par)
    VALUES (d, '0', pg_temp.fic_chemin('Grille_interne.pdf', 'application/pdf', s, phoenix.chemin_revision(d, '0', s, 'Grille_interne.pdf')), 0);
END $$;
SELECT set_config('test.c_secret', rv.revision_id::text, true)
  FROM revision_document rv JOIN document d USING (document_id) WHERE d.titre = 'Grille interne de dépouillement';
SELECT set_config('test.c_ds0', rv.revision_id::text, true)
  FROM revision_document rv WHERE rv.document_id = pg_temp.doc('ORV-DS-200-M-001') AND rv.indice_revision = '0';
SELECT set_config('test.c_dossier', min(revision_id)::text, true) FROM v_dossier_rfq_publie WHERE rfq_id = current_setting('test.c_rfq')::bigint;
SELECT set_config('test.c_autre', min(rv.revision_id)::text, true)
  FROM revision_document rv JOIN document d USING (document_id) WHERE d.projet_id <> current_setting('test.c_projet')::bigint;
SELECT pg_temp.verifier(current_setting('test.c_secret') <> '' AND current_setting('test.c_ds0') <> '' AND current_setting('test.c_dossier') <> ''
    AND current_setting('test.c_autre') <> ''
    AND NOT EXISTS (SELECT 1 FROM v_dossier_rfq_publie WHERE rfq_id = current_setting('test.c_rfq')::bigint
                     AND revision_id IN (current_setting('test.c_ds0')::bigint, current_setting('test.c_secret')::bigint)),
  'v1.27 · E-154 · Repères : une pièce du dossier publié, deux révisions hors dossier (datasheet indice 0, document Secret), une révision d''un autre projet');

-- Canal interne
WITH m AS (INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
           SELECT rfq_id, offre_id, 'INTERNE', 0, 'Voir la grille interne, critère 4' FROM offre WHERE offre_id = pg_temp.offre('WENDAR') RETURNING message_id)
SELECT set_config('test.c_m_ing', message_id::text, true) FROM m;
INSERT INTO citation_document (message_id, revision_id, page, section, cite_par)
  VALUES (current_setting('test.c_m_ing')::bigint, current_setting('test.c_secret')::bigint, 3, '4.2 Critères techniques', pg_temp.u('pm@test'));
SELECT pg_temp.verifier((SELECT cite_par = pg_temp.u('ing@test') AND page = 3 AND section = '4.2 Critères techniques' FROM citation_document
    WHERE message_id = current_setting('test.c_m_ing')::bigint),
  'v1.27 · E-154 · Canal interne : l''ING cite un document Secret qu''il peut lire, avec page et section ; auteur imposé par la base');
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, cite_par)
  VALUES (current_setting('test.c_m_ing')::bigint, current_setting('test.c_autre')::bigint, 0)$$,
  'v1.27 · E-154 · Canal interne : révision d''un autre projet refusée');
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, page, cite_par)
  VALUES (current_setting('test.c_m_ing')::bigint, current_setting('test.c_ds0')::bigint, 0, 0)$$,
  'v1.27 · E-154 · Page 0 refusée (une page commence à 1)');
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, section, cite_par)
  VALUES (current_setting('test.c_m_ing')::bigint, current_setting('test.c_ds0')::bigint, '   ', 0)$$,
  'v1.27 · E-154 · Section vide refusée');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, cite_par)
  VALUES (current_setting('test.c_m_ing')::bigint, current_setting('test.c_ds0')::bigint, 0)$$,
  'v1.27 · E-154 · Citation ajoutée par l''auteur du message uniquement');
WITH m AS (INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
           SELECT rfq_id, offre_id, 'INTERNE', 0, 'Comparer avec la datasheet indice 0' FROM offre WHERE offre_id = pg_temp.offre('WENDAR') RETURNING message_id)
SELECT set_config('test.c_m_pm', message_id::text, true) FROM m;
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, cite_par)
  VALUES (current_setting('test.c_m_pm')::bigint, current_setting('test.c_secret')::bigint, 0)$$,
  'v1.27 · E-154 · Canal interne : le PM (habilité Confidentiel, E-181) ne cite pas un document Secret');
INSERT INTO citation_document (message_id, revision_id, section, cite_par)
  VALUES (current_setting('test.c_m_pm')::bigint, current_setting('test.c_ds0')::bigint, 'Ligne M-201A', 0);
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM citation_document WHERE message_id = current_setting('test.c_m_pm')::bigint),
  'v1.27 · E-154 · Canal interne : une révision remplacée d''un document lisible du projet se cite (hors dossier publié)');
SELECT pg_temp.verifier(
  (SELECT count(*) FILTER (WHERE revision_id = current_setting('test.c_secret')::bigint) = 0
      AND count(*) FILTER (WHERE revision_id = current_setting('test.c_ds0')::bigint) = 1
      AND count(*) FILTER (WHERE revision_id = current_setting('test.c_autre')::bigint) = 0
     FROM revisions_citables(current_setting('test.c_rfq')::bigint, 'INTERNE')),
  'v1.27 · E-154 · Révisions citables en interne pour le PM : sans le Secret ni l''autre projet');

-- Canaux lus par le fournisseur : dossier publié seulement
SELECT pg_temp.verifier(
  (SELECT array_agg(revision_id ORDER BY revision_id) FROM revisions_citables(current_setting('test.c_rfq')::bigint, 'GENERAL'))
  = (SELECT array_agg(revision_id ORDER BY revision_id) FROM v_dossier_rfq_publie WHERE rfq_id = current_setting('test.c_rfq')::bigint),
  'v1.27 · E-154 · Canal général : les révisions citables sont exactement le dossier RFQ publié');
SELECT set_config('test.c_m_gen', min(message_id)::text, true) FROM message
 WHERE rfq_id = current_setting('test.c_rfq')::bigint AND canal = 'GENERAL' AND auteur_id = pg_temp.u('pm@test');
SELECT pg_temp.verifier(current_setting('test.c_m_gen') <> '', 'v1.27 · E-154 · Repère : un message du PM dans le canal général');
INSERT INTO citation_document (message_id, revision_id, page, cite_par)
  VALUES (current_setting('test.c_m_gen')::bigint, current_setting('test.c_dossier')::bigint, 2, 0);
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM citation_document WHERE message_id = current_setting('test.c_m_gen')::bigint),
  'v1.27 · E-154 · Canal général : une pièce du dossier publié se cite');
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, cite_par)
  VALUES (current_setting('test.c_m_gen')::bigint, current_setting('test.c_ds0')::bigint, 0)$$,
  'v1.27 · E-154 · Canal général : une révision hors du dossier publié est refusée');
SELECT pg_temp.qui('ing@test');
WITH m AS (INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu)
           SELECT rfq_id, offre_id, 'PRIVE', 0, 'Voir la pièce du dossier' FROM offre WHERE offre_id = pg_temp.offre('WENDAR') RETURNING message_id)
SELECT set_config('test.c_m_prive', message_id::text, true) FROM m;
SELECT pg_temp.refus($$INSERT INTO citation_document (message_id, revision_id, cite_par)
  VALUES (current_setting('test.c_m_prive')::bigint, current_setting('test.c_secret')::bigint, 0)$$,
  'v1.27 · E-154 · Canal privé : l''ING ne cite pas un document interne, même lisible par lui (la grille reste chez Orvaine)');
SELECT pg_temp.refus($$UPDATE citation_document SET page = 9 WHERE message_id = current_setting('test.c_m_ing')::bigint$$,
  'v1.27 · E-154 · Citation non modifiable');
SELECT pg_temp.refus($$DELETE FROM citation_document$$, 'v1.27 · E-154 · Citation non supprimable');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM journal WHERE objet_type = 'citation_document' AND action = 'INSERT'
    AND projet_id = current_setting('test.c_projet')::bigint),
  'v1.27 · E-154 · Citation gardée au journal, rattachée au projet');

-- Joué sous les rôles réels des deux API (le superutilisateur des tests ne voit pas la sécurité au niveau des lignes)
SELECT set_config('test.pm', pg_temp.u('pm@test')::text, true), set_config('test.ing', pg_temp.u('ing@test')::text, true),
       set_config('test.wendar', pg_temp.u('wendar@test')::text, true);
SELECT set_config('test.c_m_weg', min(message_id)::text, true) FROM message
 WHERE rfq_id = current_setting('test.c_rfq')::bigint AND canal = 'PRIVE' AND auteur_id = pg_temp.u('wendar@test');
SET ROLE phoenix_api;
DO $$
DECLARE n integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.pm'), true);
  SELECT count(*) INTO n FROM phoenix.citation_document WHERE revision_id = current_setting('test.c_secret')::bigint;
  PERFORM set_config('test.c_api_pm_vu', n::text, true);
  SELECT count(*) INTO n FROM phoenix.revisions_citables(current_setting('test.c_rfq')::bigint, 'INTERNE')
   WHERE revision_id = current_setting('test.c_secret')::bigint;
  PERFORM set_config('test.c_api_pm_citable', n::text, true);
  BEGIN
    INSERT INTO phoenix.citation_document (message_id, revision_id, cite_par)
      VALUES (current_setting('test.c_m_pm')::bigint, current_setting('test.c_secret')::bigint, 0);
    PERFORM set_config('test.c_api_pm_insert', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception OR foreign_key_violation THEN
    PERFORM set_config('test.c_api_pm_insert', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  SELECT count(*) INTO n FROM phoenix.citation_document WHERE revision_id = current_setting('test.c_secret')::bigint;
  PERFORM set_config('test.c_api_ing_vu', n::text, true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.c_api_pm_vu') = '0' AND current_setting('test.c_api_pm_citable') = '0'
    AND current_setting('test.c_api_pm_insert') = 'refuse' AND current_setting('test.c_api_ing_vu') = '1',
  'v1.27 · E-154 · Sous le rôle de l''API : le PM ne voit ni ne cite le document Secret, la citation de l''ING n''existe pas pour lui ; l''ING la voit');
SET ROLE phoenix_api_fournisseur;
DO $$
DECLARE n integer; hors integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.wendar'), true);
  SELECT count(*), count(*) FILTER (WHERE NOT dans_dossier) INTO n, hors
    FROM phoenix.revisions_citables(current_setting('test.c_rfq')::bigint, 'PRIVE');
  PERFORM set_config('test.c_fou_citables', n || ' ' || hors, true);
  SELECT count(*) INTO n FROM phoenix.revisions_citables(current_setting('test.c_rfq')::bigint, 'INTERNE');
  PERFORM set_config('test.c_fou_interne', n::text, true);
  BEGIN
    INSERT INTO phoenix.citation_document (message_id, revision_id, cite_par)
      VALUES (current_setting('test.c_m_weg')::bigint, current_setting('test.c_ds0')::bigint, 0);
    PERFORM set_config('test.c_fou_hors', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    PERFORM set_config('test.c_fou_hors', 'refuse', true);
  END;
  BEGIN
    INSERT INTO phoenix.citation_document (message_id, revision_id, page, section, cite_par)
      VALUES (current_setting('test.c_m_weg')::bigint, current_setting('test.c_dossier')::bigint, 4, 'Article 3', 0);
    PERFORM set_config('test.c_fou_dossier', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    PERFORM set_config('test.c_fou_dossier', 'refuse ' || SQLERRM, true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.c_fou_citables') = (SELECT count(*) || ' 0' FROM v_dossier_rfq_publie WHERE rfq_id = current_setting('test.c_rfq')::bigint)
    AND current_setting('test.c_fou_interne') = '0',
  'v1.27 · E-154 · Sous le rôle de l''API fournisseur : seules les pièces du dossier publié sont citables, rien en interne');
SELECT pg_temp.verifier(current_setting('test.c_fou_hors') = 'refuse' AND current_setting('test.c_fou_dossier') = 'accepte'
    AND (SELECT cite_par = pg_temp.u('wendar@test') FROM citation_document WHERE message_id = current_setting('test.c_m_weg')::bigint),
  'v1.27 · E-154 · Le fournisseur cite une pièce du dossier dans son canal privé ; une révision hors dossier est refusée par la base');
-- 27. Version 1.28 : commentaires sur les documents, liés aux révisions (R-08 étape 2, E-155) ------------------
-- Document « Datasheet ventilateur » du projet p18 (PM pm@test ; ING ing@test et ing4@test, habilité Confidentiel ;
-- SAV sav@test, réaffecté ici après son retrait de la partie 22 ; ing2@test non affecté), révision A (r25).
-- Les rôles et niveaux sont rejoués sous le rôle de l'API à la fin.
SELECT pg_temp.qui('pm@test');
UPDATE affectation SET actif = true WHERE projet_id = (SELECT id FROM p18) AND utilisateur_id = pg_temp.u('sav@test');
SELECT pg_temp.qui('ing@test');
CREATE TEMP TABLE c28 (nom text PRIMARY KEY, id bigint);
CREATE FUNCTION pg_temp.c(n text) RETURNS bigint LANGUAGE sql AS $$ SELECT id FROM c28 WHERE nom = n $$;
WITH x AS (
  INSERT INTO commentaire_document (revision_id, page, section, texte, statut)
  SELECT revision_id, 2, 'Tableau 3 · puissance', 'La puissance du moteur de la cellule A manque.', 'VALIDE' FROM r25
  RETURNING commentaire_id)
INSERT INTO c28 SELECT 'c1', commentaire_id FROM x;
SELECT pg_temp.verifier((SELECT c.statut = 'OUVERT' AND c.ouvert_par = pg_temp.u('ing@test') AND c.page = 2
    AND c.document_id = d25.document_id AND c.projet_id = d25.projet_id AND c.corrige_par IS NULL
  FROM commentaire_document c, d25 WHERE c.commentaire_id = pg_temp.c('c1')),
  'v1.28 · E-155 · Commentaire ouvert par l''ING sur la révision A, page et section : statut « ouvert », auteur, document et projet imposés par la base');
SELECT pg_temp.qui('adm@test');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte) SELECT revision_id, 'Avis de l''ADM' FROM r25$$,
  'v1.28 · E-155 · L''ADM ne commente pas un document (E-121)');
SELECT pg_temp.qui('ing2@test');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte) SELECT revision_id, 'Remarque' FROM r25$$,
  'v1.28 · E-155 · Un ingénieur non affecté au projet ne commente pas');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, page, texte) SELECT revision_id, 0, 'Page zéro' FROM r25$$,
  'v1.28 · E-155 · Page commentée : un nombre positif');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte) SELECT revision_id, '   ' FROM r25$$,
  'v1.28 · E-155 · Commentaire vide refusé');
SELECT pg_temp.qui('sav@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, section, texte)
  SELECT revision_id, 'Plaque signalétique', 'Le numéro de série du moteur B n''est pas lisible.' FROM r25 RETURNING commentaire_id)
INSERT INTO c28 SELECT 'c2', commentaire_id FROM x;
SELECT pg_temp.qui('pm@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, page, texte)
  SELECT revision_id, 1, 'Indice de protection à confirmer : IP55 exigé.' FROM r25 RETURNING commentaire_id)
INSERT INTO c28 SELECT 'c3', commentaire_id FROM x;
SELECT pg_temp.verifier((SELECT ouvert_par = pg_temp.u('sav@test') FROM commentaire_document WHERE commentaire_id = pg_temp.c('c2'))
  AND (SELECT ouvert_par = pg_temp.u('pm@test') FROM commentaire_document WHERE commentaire_id = pg_temp.c('c3')),
  'v1.28 · E-155 · Le SAV (document validé) et le PM commentent aussi');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET texte = 'Texte réécrit' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Le texte d''un commentaire ne se réécrit pas');
SELECT pg_temp.refus($$UPDATE commentaire_document SET section = 'Autre section' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · L''endroit commenté ne change pas');
SELECT pg_temp.refus($$DELETE FROM commentaire_document WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Commentaire non supprimable');

-- Réponses : le fil ; une réponse d'une autre personne fait passer le commentaire à « répondu »
SELECT pg_temp.qui('sav@test');
INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c('c1'), 'Valeur relevée sur site : 45 kW.');
INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c('c2'), 'Photo de la plaque jointe au dossier SAV.');
SELECT pg_temp.verifier((SELECT statut = 'REPONDU' FROM commentaire_document WHERE commentaire_id = pg_temp.c('c1'))
  AND (SELECT auteur_id = pg_temp.u('sav@test') AND projet_id = (SELECT projet_id FROM d25) FROM reponse_commentaire WHERE commentaire_id = pg_temp.c('c1')),
  'v1.28 · E-155 · Réponse du SAV au commentaire de l''ING : « répondu », auteur imposé');
SELECT pg_temp.verifier((SELECT statut = 'OUVERT' FROM commentaire_document WHERE commentaire_id = pg_temp.c('c2')),
  'v1.28 · E-155 · Un complément de l''auteur lui-même laisse le commentaire « ouvert »');
SELECT pg_temp.refus($$UPDATE reponse_commentaire SET texte = 'Corrigé' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Une réponse ne se modifie pas');
SELECT pg_temp.refus($$DELETE FROM reponse_commentaire$$, 'v1.28 · E-155 · Une réponse ne se supprime pas');
SELECT pg_temp.qui('ing@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'REPONDU' WHERE commentaire_id = pg_temp.c('c2')$$,
  'v1.28 · E-155 · « Répondu » est posé par la base, pas à la main');

-- Correction : révision postérieure du même document ; héritage tant que le commentaire est ouvert
SELECT pg_temp.qui('ing@test');
CREATE TEMP TABLE n28 AS SELECT document_id, pg_temp.sha() AS s FROM document WHERE titre = 'Note de calcul';
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, 'A', pg_temp.fic_chemin('note.pdf', 'application/pdf', s, chemin_revision(document_id, 'A', s, 'note.pdf')), 0 FROM n28;
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CORRIGE' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · « Corrigé » sans la révision qui corrige : refusé');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = (SELECT revision_id FROM r25)
  WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · La révision commentée ne corrige pas son propre commentaire (révision postérieure exigée)');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CORRIGE',
  revision_correction_id = (SELECT rv.revision_id FROM revision_document rv JOIN n28 USING (document_id))
  WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · La révision d''un autre document ne corrige pas le commentaire');
CREATE TEMP TABLE b28 AS SELECT pg_temp.sha() AS s;
INSERT INTO revision_document (document_id, indice_revision, fichier_id, deposee_par)
  SELECT document_id, 'B', pg_temp.fic_chemin('DS_FAN_B.xlsx', pg_temp.xlsx(), b28.s, chemin_revision(document_id, 'B', b28.s, 'DS_FAN_B.xlsx')), 0 FROM d25, b28;
CREATE TEMP TABLE rb28 AS SELECT rv.revision_id FROM revision_document rv JOIN d25 USING (document_id) WHERE rv.indice_revision = 'B';
SELECT pg_temp.verifier((SELECT indice_commente = 'A' AND indice_en_vigueur = 'B' AND a_verifier AND nb_reponses = 1
    FROM v_commentaires_document WHERE commentaire_id = pg_temp.c('c1'))
  AND (SELECT bool_and(a_verifier) FROM v_commentaires_document WHERE commentaire_id IN (pg_temp.c('c2'), pg_temp.c('c3'))),
  'v1.28 · E-155 · Héritage : la révision B en vigueur, les commentaires ouverts de A restent visibles, marqués « à vérifier »');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = (SELECT revision_id FROM rb28)
  WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Le SAV ne déclare pas une correction (ING ou PM)');
SELECT pg_temp.qui('ing@test');
UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = (SELECT revision_id FROM rb28), corrige_par = pg_temp.u('pm@test')
 WHERE commentaire_id = pg_temp.c('c1');
SELECT pg_temp.verifier((SELECT statut = 'CORRIGE' AND corrige_par = pg_temp.u('ing@test') AND indice_correction = 'B' AND NOT a_verifier
  FROM v_commentaires_document WHERE commentaire_id = pg_temp.c('c1')),
  'v1.28 · E-155 · L''ING déclare le commentaire corrigé par la révision B : auteur imposé, plus « à vérifier »');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'VALIDE' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Quatre yeux : celui qui a déclaré la correction ne la valide pas');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE', motif_cloture = 'Plus nécessaire' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Un commentaire corrigé ne se clôt pas sans suite (valider, ou refuser la correction)');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'VALIDE' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Le SAV ne valide pas une correction');
SELECT pg_temp.qui('pm@test');
UPDATE commentaire_document SET statut = 'VALIDE' WHERE commentaire_id = pg_temp.c('c1');
SELECT pg_temp.verifier((SELECT ouvert_par = pg_temp.u('ing@test') AND corrige_par = pg_temp.u('ing@test') AND valide_par = pg_temp.u('pm@test')
    AND indice_commente = 'A' AND indice_correction = 'B' AND ouvert_le IS NOT NULL AND corrige_le IS NOT NULL AND valide_le IS NOT NULL
  FROM v_commentaires_document WHERE commentaire_id = pg_temp.c('c1')),
  'v1.28 · E-155 · Le PM valide la correction : commentaire clos, trace complète (qui a ouvert, corrigé, par quelle révision, qui a validé, quand)');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'OUVERT' WHERE commentaire_id = pg_temp.c('c1')$$,
  'v1.28 · E-155 · Un commentaire validé ne se rouvre pas (ouvrir un nouveau commentaire)');
SELECT pg_temp.refus($$INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c('c1'), 'Encore une remarque')$$,
  'v1.28 · E-155 · On ne répond plus à un commentaire clos');

-- Clôture sans suite, avec motif
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE' WHERE commentaire_id = pg_temp.c('c2')$$,
  'v1.28 · E-155 · Clôture sans suite sans motif : refusée');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE', motif_cloture = 'x' WHERE commentaire_id = pg_temp.c('c2')$$,
  'v1.28 · E-155 · Clôture sans suite avec un motif de moins de 5 caractères : refusée');
UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE', motif_cloture = 'Plaque remplacée à la livraison, sans effet sur la datasheet'
 WHERE commentaire_id = pg_temp.c('c2');
SELECT pg_temp.verifier((SELECT statut = 'CLOS_SANS_SUITE' AND clos_par = pg_temp.u('pm@test') AND clos_le IS NOT NULL AND revision_correction_id IS NULL
  FROM commentaire_document WHERE commentaire_id = pg_temp.c('c2')),
  'v1.28 · E-155 · Le PM clôt sans suite avec un motif : qui et quand gardés');

-- Correction refusée : retour à « ouvert », motif écrit par la base dans le fil
SELECT pg_temp.qui('ing@test');
UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = (SELECT revision_id FROM rb28) WHERE commentaire_id = pg_temp.c('c3');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'OUVERT' WHERE commentaire_id = pg_temp.c('c3')$$,
  'v1.28 · E-155 · Refuser une correction exige un motif');
SELECT set_config('phoenix.motif', 'IP55 toujours absent de la révision B', true);
UPDATE commentaire_document SET statut = 'OUVERT' WHERE commentaire_id = pg_temp.c('c3');
SELECT set_config('phoenix.motif', '', true);
SELECT pg_temp.verifier((SELECT statut = 'OUVERT' AND revision_correction_id IS NULL AND corrige_par IS NULL FROM commentaire_document WHERE commentaire_id = pg_temp.c('c3'))
  AND EXISTS (SELECT 1 FROM reponse_commentaire WHERE commentaire_id = pg_temp.c('c3') AND auteur_id = pg_temp.u('pm@test')
              AND texte = 'Correction par la révision B refusée : IP55 toujours absent de la révision B'),
  'v1.28 · E-155 · Correction refusée par le PM : commentaire rouvert, la base écrit la révision refusée et le motif dans le fil (reste « ouvert »)');
SELECT pg_temp.qui('ing@test');
INSERT INTO validation (revision_id, etape, decision, commentaire, utilisateur_id)
  SELECT revision_id, 'AUTEUR', 'REFUSE', 'Mauvais modèle de datasheet', 0 FROM rb28;
UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = (SELECT revision_id FROM rb28) WHERE commentaire_id = pg_temp.c('c3');
SELECT pg_temp.qui('pm@test');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'VALIDE' WHERE commentaire_id = pg_temp.c('c3')$$,
  'v1.28 · E-155 · Une correction apportée par une révision refusée ne se valide pas');
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM v_commentaires_document WHERE revision_correction_id = (SELECT revision_id FROM rb28)),
  'v1.28 · E-155 · « Cette révision corrige » : la révision B est liée aux commentaires qu''elle corrige');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM journal WHERE objet_type = 'commentaire_document' AND objet_id = pg_temp.c('c1')::text
    AND action = 'UPDATE' AND projet_id = (SELECT projet_id FROM d25))
  AND EXISTS (SELECT 1 FROM journal WHERE objet_type = 'reponse_commentaire' AND objet_id = pg_temp.c('c3')::text),
  'v1.28 · E-155 · Chaque étape d''un commentaire et chaque réponse sont au journal, rattachées au projet');

-- Confidentialité jouée sous le rôle réel de l'API : un commentaire suit la lecture de son document (Note de calcul : Secret)
SELECT pg_temp.qui('ing@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, texte)
  SELECT rv.revision_id, 'Hypothèse de charge à justifier.' FROM revision_document rv JOIN n28 USING (document_id) RETURNING commentaire_id)
INSERT INTO c28 SELECT 'c5', commentaire_id FROM x;
SELECT set_config('test.c5', pg_temp.c('c5')::text, true), set_config('test.c3', pg_temp.c('c3')::text, true),
       set_config('test.note', (SELECT rv.revision_id FROM revision_document rv JOIN n28 USING (document_id))::text, true),
       set_config('test.d25', (SELECT document_id FROM d25)::text, true), set_config('test.n28', (SELECT document_id FROM n28)::text, true),
       set_config('test.sav', pg_temp.u('sav@test')::text, true);
SET ROLE phoenix_api;
DO $$
DECLARE vu integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  SELECT count(*) INTO vu FROM phoenix.v_commentaires_document WHERE document_id IN (current_setting('test.d25')::bigint, current_setting('test.n28')::bigint);
  PERFORM set_config('test.ing_com', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.pm'), true);
  SELECT count(*) INTO vu FROM phoenix.commentaire_document WHERE document_id = current_setting('test.n28')::bigint;
  PERFORM set_config('test.pm_note', vu::text, true);
  SELECT count(*) INTO vu FROM phoenix.v_commentaires_document WHERE document_id = current_setting('test.d25')::bigint;
  PERFORM set_config('test.pm_ds', vu::text, true);
  SELECT count(*) INTO vu FROM phoenix.reponse_commentaire WHERE commentaire_id = current_setting('test.c5')::bigint;
  BEGIN
    INSERT INTO phoenix.commentaire_document (revision_id, texte) VALUES (current_setting('test.note')::bigint, 'Lecture interdite');
    PERFORM set_config('test.pm_ecrit', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN PERFORM set_config('test.pm_ecrit', 'refuse', true);
  END;
  BEGIN
    INSERT INTO phoenix.reponse_commentaire (commentaire_id, texte) VALUES (current_setting('test.c5')::bigint, 'Réponse interdite');
    PERFORM set_config('test.pm_repond', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN PERFORM set_config('test.pm_repond', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing4'), true);
  SELECT count(*) INTO vu FROM phoenix.v_commentaires_document WHERE document_id = current_setting('test.n28')::bigint;
  PERFORM set_config('test.ing4_note', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.adm'), true);
  SELECT count(*) INTO vu FROM phoenix.commentaire_document;
  PERFORM set_config('test.adm_com', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.sav'), true);
  INSERT INTO phoenix.reponse_commentaire (commentaire_id, texte) VALUES (current_setting('test.c3')::bigint, 'Vu sur site : le moteur livré est IP55.');
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.ing_com') = '4',
  'v1.28 · E-155 · Sous le rôle de l''API, l''ING (plafond Secret) voit les commentaires de la datasheet et de la note Secret');
SELECT pg_temp.verifier(current_setting('test.pm_note') = '0' AND current_setting('test.pm_ds') = '3',
  'v1.28 · E-155 · Le PM (habilité Confidentiel, E-181) ne voit pas le commentaire du document Secret, mais voit ceux de la datasheet');
SELECT pg_temp.verifier(current_setting('test.pm_ecrit') = 'refuse' AND current_setting('test.pm_repond') = 'refuse',
  'v1.28 · E-155 · Le PM ne commente pas et ne répond pas sur un document Secret, même par une requête directe');
SELECT pg_temp.verifier(current_setting('test.ing4_note') = '0' AND current_setting('test.adm_com') = '0',
  'v1.28 · E-155 · Habilitation Confidentiel (ING) et ADM : aucun commentaire du document Secret visible');
SELECT pg_temp.verifier((SELECT count(*) = 2 FROM reponse_commentaire WHERE commentaire_id = pg_temp.c('c3'))
  AND (SELECT statut = 'CORRIGE' FROM commentaire_document WHERE commentaire_id = pg_temp.c('c3')),
  'v1.28 · E-155 · Sous le rôle de l''API, le SAV répond à un commentaire (corrigé : son statut ne change pas)');
SELECT pg_temp.qui('pm@test');

-- v1.30 · Alertes des commentaires (amélioration 16 du 20/11) : seulement à qui lit le document
SELECT pg_temp.verifier((SELECT array_agg(destinataire_id ORDER BY destinataire_id) FROM notification n, d25
    WHERE n.type_notification = 'COMMENTAIRE_OUVERT' AND n.objet_type = 'document' AND n.objet_id = d25.document_id AND n.texte LIKE '%par %')
    @> ARRAY[pg_temp.u('pm@test'), pg_temp.u('ing4@test')]
  AND NOT EXISTS (SELECT 1 FROM notification n, d25 WHERE n.type_notification = 'COMMENTAIRE_OUVERT' AND n.objet_id = d25.document_id
                    AND n.destinataire_id = pg_temp.u('sav@test')),
  'v1.30 · Commentaire ouvert : l''ING et le PM du projet sont prévenus ; le SAV n''est prévenu que des réponses à ses commentaires');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM notification n, d25 WHERE n.type_notification = 'COMMENTAIRE_REPONDU' AND n.objet_id = d25.document_id
                    AND n.destinataire_id = pg_temp.u('ing@test') AND n.texte LIKE 'Réponse à un commentaire · %')
  AND NOT EXISTS (SELECT 1 FROM notification n WHERE n.type_notification IN ('COMMENTAIRE_OUVERT','COMMENTAIRE_REPONDU','CORRECTION_A_VALIDER')
                    AND n.destinataire_id = pg_temp.u('sav@test') AND n.objet_id <> (SELECT document_id FROM d25)),
  'v1.30 · Réponse à un commentaire : son auteur est prévenu (réponse du SAV au commentaire de l''ING)');
SELECT pg_temp.verifier(EXISTS (SELECT 1 FROM notification n, d25 WHERE n.type_notification = 'CORRECTION_A_VALIDER' AND n.objet_id = d25.document_id
                    AND n.destinataire_id = pg_temp.u('pm@test') AND n.texte LIKE '%→ rév. B%')
  AND NOT EXISTS (SELECT 1 FROM notification n, d25 WHERE n.type_notification = 'CORRECTION_A_VALIDER' AND n.objet_id = d25.document_id
                    AND n.destinataire_id = pg_temp.u('ing@test')),
  'v1.30 · Correction déclarée par l''ING : le PM est prévenu qu''elle est à valider, pas l''ING lui-même (quatre yeux)');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM notification n, n28 WHERE n.objet_type = 'document' AND n.objet_id = n28.document_id
                    AND n.destinataire_id IN (pg_temp.u('pm@test'), pg_temp.u('ing4@test'), pg_temp.u('sav@test'))),
  'v1.30 · Commentaire sur la note Secret : ni le PM (habilité Confidentiel, E-181), ni l''ING habilité Confidentiel, ni le SAV ne reçoivent d''alerte');
SELECT pg_temp.verifier((SELECT count(*) = 0 FROM notification n WHERE n.objet_type = 'document'
                    AND NOT lit_document(n.destinataire_id, n.objet_id)),
  'v1.30 · Aucune alerte de document n''est adressée à un compte qui ne lit pas ce document');

-- 28. Version 1.31 : commentaires ouverts au fournisseur (remarque 7 d’Orvaine, N49 option A, E-158) ---------------------
-- Repères de la partie 26 : la RFQ du scénario (c_rfq), une pièce de son dossier publié (c_dossier), la datasheet
-- indice 0 hors dossier (c_ds0) ; WENDAR, BRANNEC et Halvorn invités (invitations activées) ; WENDAR commandé, son manuel O&M.
SELECT set_config('test.c_om', min(rv.revision_id)::text, true)
  FROM revision_document rv JOIN document d USING (document_id) WHERE d.titre = 'Manuel O&M M-201';
CREATE TEMP TABLE c31 (nom text PRIMARY KEY, id bigint);
CREATE FUNCTION pg_temp.c31(n text) RETURNS bigint LANGUAGE sql AS $$ SELECT id FROM c31 WHERE nom = n $$;
SELECT pg_temp.qui('wendar@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, page, section, texte, visibilite)
  VALUES (current_setting('test.c_dossier')::bigint, 3, '§ 4.2 Protection', 'Le § 4.2 exige IP66 ; notre moteur standard est IP55, merci de confirmer.', 'INTERNE')
  RETURNING commentaire_id)
INSERT INTO c31 SELECT 'wendar', commentaire_id FROM x;
SELECT pg_temp.verifier((SELECT visibilite = 'FOURNISSEUR' AND fournisseur_id = pg_temp.org('WENDAR') AND ouvert_par = pg_temp.u('wendar@test') AND statut = 'OUVERT'
  FROM commentaire_document WHERE commentaire_id = pg_temp.c31('wendar')),
  'v1.31 · E-158 · Le fournisseur commente une pièce du dossier publié : visibilité « fournisseur » et organisation imposées par la base, même s''il demande « interne »');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte) VALUES (current_setting('test.c_ds0')::bigint, 'Question')$$,
  'v1.31 · E-158 · Le fournisseur ne commente pas une révision hors du dossier publié');
WITH x AS (INSERT INTO commentaire_document (revision_id, texte)
  VALUES (current_setting('test.c_om')::bigint, 'Révision 0 du manuel : le chapitre 7 sera complété à la mise en service.') RETURNING commentaire_id)
INSERT INTO c31 SELECT 'weg_om', commentaire_id FROM x;
SELECT pg_temp.verifier(pg_temp.c31('weg_om') IS NOT NULL,
  'v1.31 · E-158 · Le fournisseur commandé commente un document final de sa commande');
SELECT pg_temp.qui('brannec@test');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte) VALUES (current_setting('test.c_om')::bigint, 'Vu')$$,
  'v1.31 · E-158 · Un concurrent ne commente pas le document final d''un autre fournisseur');
SELECT pg_temp.refus($$INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c31('wendar'), 'Nous aussi')$$,
  'v1.31 · E-158 · Un concurrent ne répond pas dans le fil d''un autre fournisseur');

SELECT pg_temp.qui('ing@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, texte, visibilite, fournisseur_id)
  VALUES (current_setting('test.c_dossier')::bigint, 'Merci de préciser la classe d''isolation proposée (F exigée).', 'FOURNISSEUR', pg_temp.org('BRANNEC'))
  RETURNING commentaire_id)
INSERT INTO c31 SELECT 'brannec', commentaire_id FROM x;
SELECT pg_temp.verifier((SELECT visibilite = 'FOURNISSEUR' AND fournisseur_id = pg_temp.org('BRANNEC') AND ouvert_par = pg_temp.u('ing@test')
  FROM commentaire_document WHERE commentaire_id = pg_temp.c31('brannec')),
  'v1.31 · E-158 · L''ING ouvre un commentaire pour BRANNEC sur une pièce du dossier publié');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte, visibilite, fournisseur_id)
  VALUES (current_setting('test.c_dossier')::bigint, 'Question', 'FOURNISSEUR', pg_temp.org('Corvel'))$$,
  'v1.31 · E-158 · Pas de commentaire pour un fournisseur non invité à la consultation');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte, visibilite, fournisseur_id)
  VALUES (current_setting('test.c_ds0')::bigint, 'Question', 'FOURNISSEUR', pg_temp.org('WENDAR'))$$,
  'v1.31 · E-158 · Pas de commentaire fournisseur sur une révision qu''il ne voit pas (hors dossier publié)');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte, visibilite)
  VALUES (current_setting('test.c_dossier')::bigint, 'Question', 'FOURNISSEUR')$$,
  'v1.31 · E-158 · Un commentaire « fournisseur » sans fournisseur est refusé');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte, fournisseur_id)
  VALUES (current_setting('test.c_dossier')::bigint, 'Note interne', pg_temp.org('WENDAR'))$$,
  'v1.31 · E-158 · Un commentaire interne ne désigne pas de fournisseur');
SELECT pg_temp.refus($$UPDATE commentaire_document SET visibilite = 'INTERNE', fournisseur_id = NULL WHERE commentaire_id = pg_temp.c31('wendar')$$,
  'v1.31 · E-158 · La visibilité d''un commentaire ne change pas');
SELECT pg_temp.refus($$UPDATE commentaire_document SET visibilite = 'FOURNISSEUR', fournisseur_id = pg_temp.org('WENDAR') WHERE commentaire_id = pg_temp.c('c3')$$,
  'v1.31 · E-158 · Un commentaire interne ne devient jamais visible d''un fournisseur');
SELECT pg_temp.verifier((SELECT array_agg(nom ORDER BY nom) FROM fournisseurs_de_revision(current_setting('test.c_dossier')::bigint))
    = ARRAY['BRANNEC','Halvorn','WENDAR']
  AND NOT EXISTS (SELECT 1 FROM fournisseurs_de_revision(current_setting('test.c_ds0')::bigint)),
  'v1.31 · E-158 · Fournisseurs proposés pour une pièce du dossier : les trois invités ; aucun pour une révision hors dossier');

-- Le fil : réponse d’Orvaine, puis du fournisseur ; les suites restent à Orvaine
INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c31('wendar'), 'IP66 obligatoire (zone de lavage). Merci de chiffrer l''option.');
SELECT pg_temp.qui('wendar@test');
INSERT INTO reponse_commentaire (commentaire_id, texte) VALUES (pg_temp.c31('wendar'), 'Option IP66 chiffrée dans la version 2 de notre offre.');
SELECT pg_temp.verifier((SELECT statut = 'REPONDU' FROM commentaire_document WHERE commentaire_id = pg_temp.c31('wendar'))
  AND (SELECT count(*) = 2 FROM reponse_commentaire WHERE commentaire_id = pg_temp.c31('wendar')),
  'v1.31 · E-158 · Fil entre l''ING et WENDAR : réponse d’Orvaine (« répondu »), puis du fournisseur');
SELECT pg_temp.refus($$UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE', motif_cloture = 'Réglé par la version 2' WHERE commentaire_id = pg_temp.c31('wendar')$$,
  'v1.31 · E-158 · Le fournisseur ne clôt pas un commentaire (suite réservée à Orvaine)');
SELECT pg_temp.qui('sav@test');
SELECT pg_temp.refus($$INSERT INTO commentaire_document (revision_id, texte, visibilite, fournisseur_id)
  VALUES (current_setting('test.c_dossier')::bigint, 'Question', 'FOURNISSEUR', pg_temp.org('WENDAR'))$$,
  'v1.31 · E-158 · Le SAV n''ouvre pas de commentaire au fournisseur');

-- Joué sous les rôles réels des deux API
SELECT set_config('test.brannec', pg_temp.u('brannec@test')::text, true), set_config('test.halvorn', pg_temp.u('halvorn@test')::text, true),
       set_config('test.c31_weg', pg_temp.c31('wendar')::text, true), set_config('test.c31_abb', pg_temp.c31('brannec')::text, true),
       set_config('test.c31_d', (SELECT document_id FROM revision_document WHERE revision_id = current_setting('test.c_dossier')::bigint)::text, true);
SELECT pg_temp.qui('ing@test');
WITH x AS (INSERT INTO commentaire_document (revision_id, texte, visibilite, fournisseur_id)
  VALUES (current_setting('test.c_dossier')::bigint, 'Délai de livraison à confirmer semaine par semaine.', 'FOURNISSEUR', pg_temp.org('WENDAR'))
  RETURNING commentaire_id)
SELECT set_config('test.c31_weg2', commentaire_id::text, true) FROM x;
SELECT set_config('phoenix.utilisateur_id', '', true);
SET ROLE phoenix_api_fournisseur;
DO $$
DECLARE n integer; i integer; r integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.wendar'), true);
  SELECT count(*), count(*) FILTER (WHERE visibilite = 'INTERNE') INTO n, i FROM phoenix.commentaire_document;
  SELECT count(*) INTO r FROM phoenix.reponse_commentaire;
  PERFORM set_config('test.f_weg', n || ' ' || i || ' ' || r, true);
  SELECT count(*) INTO n FROM phoenix.v_commentaires_document WHERE commentaire_id = current_setting('test.c31_abb')::bigint;
  PERFORM set_config('test.f_weg_abb', n::text, true);
  INSERT INTO phoenix.reponse_commentaire (commentaire_id, texte) VALUES (current_setting('test.c31_weg2')::bigint, 'Semaine 12 confirmée.');
  INSERT INTO phoenix.commentaire_document (revision_id, texte) VALUES (current_setting('test.c_dossier')::bigint, 'Plan d''encombrement : cote B à confirmer.');
  BEGIN
    INSERT INTO phoenix.reponse_commentaire (commentaire_id, texte) VALUES (current_setting('test.c31_abb')::bigint, 'Intrusion');
    PERFORM set_config('test.f_weg_intrus', 'accepte', true);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN PERFORM set_config('test.f_weg_intrus', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.brannec'), true);
  SELECT count(*) INTO n FROM phoenix.v_commentaires_document;
  PERFORM set_config('test.f_abb', n::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.halvorn'), true);
  SELECT count(*) INTO n FROM phoenix.commentaire_document;
  SELECT count(*) INTO r FROM phoenix.reponse_commentaire;
  PERFORM set_config('test.f_siemens', n || ' ' || r, true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.f_weg') = '3 0 2' AND current_setting('test.f_weg_abb') = '0',
  'v1.31 · E-158 · Sous le rôle de l''API fournisseur, WENDAR ne lit que ses 3 commentaires et leurs réponses : aucun commentaire interne, rien d''BRANNEC');
SELECT pg_temp.verifier(current_setting('test.f_abb') = '1' AND current_setting('test.f_siemens') = '0 0',
  'v1.31 · E-158 · BRANNEC ne voit que le commentaire ouvert pour lui ; Halvorn, invité sur la même pièce, ne voit rien');
SELECT pg_temp.verifier(current_setting('test.f_weg_intrus') = 'refuse'
    AND (SELECT statut = 'REPONDU' FROM commentaire_document WHERE commentaire_id = current_setting('test.c31_weg2')::bigint)
    AND EXISTS (SELECT 1 FROM commentaire_document WHERE ouvert_par = pg_temp.u('wendar@test') AND texte LIKE 'Plan d''encombrement%' AND visibilite = 'FOURNISSEUR'),
  'v1.31 · E-158 · Sous le rôle de l''API fournisseur : WENDAR répond (« répondu » posé par la base) et commente ; il ne répond pas dans le fil d''BRANNEC');
SELECT pg_temp.verifier(NOT EXISTS (SELECT 1 FROM notification n JOIN utilisateur u ON u.utilisateur_id = n.destinataire_id WHERE u.role_defaut = 'FOU')
  AND NOT EXISTS (SELECT 1 FROM notification WHERE objet_type = 'document' AND objet_id = current_setting('test.c31_d')::bigint
                    AND texte LIKE '%par WENDAR%'),
  'v1.31 · E-158 · Aucune alerte à un fournisseur ; une action du fournisseur n''envoie pas d''alerte (elle va dans « Mes tâches »)');
SET ROLE phoenix_api;
DO $$
DECLARE n integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing'), true);
  SELECT count(*) INTO n FROM phoenix.v_commentaires_document WHERE document_id = current_setting('test.c31_d')::bigint AND visibilite = 'FOURNISSEUR';
  PERFORM set_config('test.i_fou', n::text, true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.i_fou') = '4',
  'v1.31 · E-158 · Sous le rôle de l''API interne, l''ING voit les fils de tous les fournisseurs sur la pièce du dossier');

-- 29. Version 1.35 : fin de session après inactivité, décidée par la base (E-170, N59, T6) ---------------------------------------
-- now() est figé pendant la transaction des tests : l'ancienneté d'une activité est posée par le superutilisateur,
-- déclencheur coupé le temps de la préparation (la base date toujours elle-même l'activité).
SELECT set_config('test.s_ing', pg_temp.u('ing@test')::text, true), set_config('test.s_adm', pg_temp.u('adm@test')::text, true),
       set_config('test.s_weg', pg_temp.u('wendar@test')::text, true);
SET ROLE phoenix_api;
DO $$
DECLARE d integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_ing'), true);
  d := phoenix.toucher_session(now(), true);
  PERFORM set_config('test.s1_ing', COALESCE(d::text, 'NULL'), true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_adm'), true);
  d := phoenix.toucher_session(now(), true);
  PERFORM set_config('test.s1_adm', COALESCE(d::text, 'NULL'), true);
  -- Le compte connecté n'écrit que sa propre ligne
  BEGIN
    UPDATE phoenix.session_activite SET ouverte_le = now() WHERE utilisateur_id = current_setting('test.s_ing')::bigint;
    PERFORM set_config('test.s1_intrus', 'accepte', true);
  EXCEPTION WHEN raise_exception THEN PERFORM set_config('test.s1_intrus', 'refuse', true);
  END;
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.s1_ing') = '30' AND current_setting('test.s1_adm') = '15'
    AND (SELECT count(*) FROM session_activite) = 2,
  'v1.35 · E-170 · Sous le rôle de l''API, une session s''ouvre au premier appel : délai de 30 min, 15 min pour l''administration');
SELECT pg_temp.verifier(current_setting('test.s1_intrus') = 'refuse',
  'v1.35 · E-170 · Sous le rôle de l''API, un compte ne modifie pas la session d''un autre compte');

-- Activité vieille de 31 minutes : session de l'ING fermée
ALTER TABLE session_activite DISABLE TRIGGER b_regle;
UPDATE session_activite SET derniere_activite = now() - interval '31 minutes' WHERE utilisateur_id = pg_temp.u('ing@test');
ALTER TABLE session_activite ENABLE TRIGGER b_regle;
SET ROLE phoenix_api;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_ing'), true);
  PERFORM set_config('test.s2_ancien', COALESCE(phoenix.toucher_session(now() - interval '1 hour', true)::text, 'NULL'), true);
  PERFORM set_config('test.s2_sans', COALESCE(phoenix.toucher_session(NULL, true)::text, 'NULL'), true);
  PERFORM set_config('test.s2_auto', COALESCE(phoenix.toucher_session(now() - interval '1 hour', false)::text, 'NULL'), true);
  -- Nouvelle connexion : jeton émis après la fermeture
  PERFORM set_config('test.s2_neuf', COALESCE(phoenix.toucher_session(now(), true)::text, 'NULL'), true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.s2_ancien') = 'NULL' AND current_setting('test.s2_sans') = 'NULL'
    AND current_setting('test.s2_auto') = 'NULL',
  'v1.35 · E-170 · Après 31 min sans activité, la session est fermée : un jeton émis avant la fermeture est refusé, même encore valable');
SELECT pg_temp.verifier(current_setting('test.s2_neuf') = '30'
    AND (SELECT derniere_activite = now() AND ouverte_le = now() FROM session_activite WHERE utilisateur_id = pg_temp.u('ing@test')),
  'v1.35 · E-170 · Une nouvelle connexion (jeton émis après la fermeture) rouvre la session, datée par la base');

-- Activité vieille de 10 minutes : une interrogation automatique ne prolonge pas, un appel de la personne prolonge
ALTER TABLE session_activite DISABLE TRIGGER b_regle;
UPDATE session_activite SET derniere_activite = now() - interval '10 minutes' WHERE utilisateur_id = pg_temp.u('ing@test');
UPDATE session_activite SET derniere_activite = now() - interval '16 minutes' WHERE utilisateur_id = pg_temp.u('adm@test');
ALTER TABLE session_activite ENABLE TRIGGER b_regle;
SET ROLE phoenix_api;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_ing'), true);
  PERFORM set_config('test.s3_auto', COALESCE(phoenix.toucher_session(now() - interval '1 hour', false)::text, 'NULL'), true);
  PERFORM set_config('test.s3_auto_le', (SELECT derniere_activite::text FROM phoenix.session_activite WHERE utilisateur_id = current_setting('test.s_ing')::bigint), true);
  PERFORM phoenix.toucher_session(now() - interval '1 hour', true);
  PERFORM set_config('test.s3_actif_le', (SELECT derniere_activite::text FROM phoenix.session_activite WHERE utilisateur_id = current_setting('test.s_ing')::bigint), true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_adm'), true);
  PERFORM set_config('test.s3_adm', COALESCE(phoenix.toucher_session(now() - interval '1 hour', true)::text, 'NULL'), true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.s3_auto') = '30'
    AND current_setting('test.s3_auto_le')::timestamptz = now() - interval '10 minutes'
    AND current_setting('test.s3_actif_le')::timestamptz = now(),
  'v1.35 · E-170 · Une interrogation automatique de l''écran est acceptée sans prolonger la session ; un appel de la personne la prolonge');
SELECT pg_temp.verifier(current_setting('test.s3_adm') = 'NULL',
  'v1.35 · E-170 · Une session d''administration est fermée après 16 min sans activité (délai de 15 min)');

-- API fournisseur : même règle pour les comptes fournisseurs
SET ROLE phoenix_api_fournisseur;
DO $$
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.s_weg'), true);
  PERFORM set_config('test.s4_weg', COALESCE(phoenix.toucher_session(now(), true)::text, 'NULL'), true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.s4_weg') = '30',
  'v1.35 · E-170 · Sous le rôle de l''API fournisseur, la session d''un compte fournisseur s''ouvre avec le délai de 30 min');
SELECT pg_temp.refus($$SELECT pg_temp.qui('adm@test'); UPDATE parametre SET valeur = '2' WHERE code = 'SESSION_INACTIVITE_MIN'$$,
  'v1.35 · E-170 · Le délai d''inactivité reste entre 5 et 499 minutes (2 refusé)');

-- =============================================================================
-- v1.40 · R-07, E-182 · MODIFIER WORD ET EXCEL DANS PHOENIX : sessions d'édition en ligne
-- Comptes et projet propres à cette partie : un PM, un ING sans habilitation fixée, un ING habilité Confidentiel.
-- =============================================================================
SELECT pg_temp.qui('adm@test');
INSERT INTO utilisateur (organisation_id, email, nom, role_defaut, mfa_active) VALUES
  (pg_temp.org('Orvaine Industrie'), 'pm39@test', 'PM édition', 'PM', true),
  (pg_temp.org('Orvaine Industrie'), 'ing39@test', 'Ingénieur édition', 'ING', true),
  (pg_temp.org('Orvaine Industrie'), 'ing39c@test', 'Ingénieur édition habilité Confidentiel', 'ING', true);
INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par)
  VALUES (pg_temp.u('ing39c@test'), 'CONFIDENTIAL', 'Ingénieur non habilité Secret, essais v1.39', 0);
SELECT pg_temp.qui('pm39@test');
INSERT INTO projet (nom, client_id, cree_par) VALUES ('Projet v1.39 édition', pg_temp.org('MARSA'), 0);
CREATE TEMP TABLE p39 AS SELECT projet_id AS id FROM projet WHERE nom = 'Projet v1.39 édition';
INSERT INTO affectation (projet_id, utilisateur_id, role_code)
  SELECT id, pg_temp.u(m), 'ING' FROM p39, unnest(ARRAY['ing39@test','ing39c@test']) m;
SELECT pg_temp.qui('ing39@test');
INSERT INTO document (projet_id, titre, famille, classification, cree_par)
  SELECT id, t, 'SPEC', c, 0 FROM p39,
  (VALUES ('Spécification éditable', 'CONFIDENTIAL'), ('Note Secret éditable', 'SECRET'),
          ('Plan en PDF', 'CONFIDENTIAL'), ('Tableur en attente d''antivirus', 'CONFIDENTIAL')) v(t, c);
CREATE FUNCTION pg_temp.d39(t text) RETURNS bigint LANGUAGE sql AS
$$ SELECT document_id FROM phoenix.document WHERE titre = t AND projet_id = (SELECT id FROM p39) $$;
-- Révision d'un document du projet, déposée par le compte connecté (fichier + révision)
CREATE FUNCTION pg_temp.rev39(t text, indice text, nom text, mime text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE s text := pg_temp.sha(); f bigint; r bigint;
BEGIN
  f := pg_temp.fic_chemin(nom, mime, s, phoenix.chemin_revision(pg_temp.d39(t), indice, s, nom));
  INSERT INTO phoenix.revision_document (document_id, indice_revision, fichier_id, deposee_par)
    VALUES (pg_temp.d39(t), indice, f, 0) RETURNING revision_id INTO r;
  RETURN r;
END $$;
CREATE FUNCTION pg_temp.docx() RETURNS text LANGUAGE sql AS
$$ SELECT 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'::text $$;
CREATE FUNCTION pg_temp.vig39(t text) RETURNS bigint LANGUAGE sql AS
$$ SELECT revision_id FROM phoenix.revision_document WHERE document_id = pg_temp.d39(t) AND en_vigueur $$;
CREATE FUNCTION pg_temp.s39(t text) RETURNS bigint LANGUAGE sql AS
$$ SELECT session_id FROM phoenix.session_edition WHERE document_id = pg_temp.d39(t) AND statut = 'OUVERTE' $$;
SELECT pg_temp.rev39('Spécification éditable', 'A', 'spec.docx', pg_temp.docx());
SELECT pg_temp.rev39('Note Secret éditable', 'A', 'note.xlsx', pg_temp.xlsx());
SELECT pg_temp.rev39('Plan en PDF', 'A', 'plan.pdf', 'application/pdf');
SELECT pg_temp.rev39('Tableur en attente d''antivirus', 'A', 'attente.xlsx', pg_temp.xlsx());
SELECT pg_temp.qui('');
SELECT resultat_antivirus(f.fichier_id, true, 'ClamAV')
  FROM revision_document rv JOIN fichier f USING (fichier_id)
 WHERE rv.document_id IN (pg_temp.d39('Spécification éditable'), pg_temp.d39('Note Secret éditable'), pg_temp.d39('Plan en PDF'));

-- Ouverture : périmètre (Word ou Excel, sain, révision en vigueur, document interne), droits, éditeur choisi par la base
SELECT pg_temp.qui('ing39@test');
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Plan en PDF'), 'SHAREPOINT', 0)$$, 'un PDF ou un dessin ne se modifie pas en ligne',
  'v1.40 · E-182 · Édition en ligne d''un PDF : refusée (Word ou Excel seulement)');
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Tableur en attente d''antivirus'), 'SHAREPOINT', 0)$$, 'pas encore déclaré sain',
  'v1.40 · E-182 · Édition en ligne d''un fichier que l''antivirus n''a pas encore déclaré sain : refusée');
SELECT pg_temp.qui('adm@test');
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Spécification éditable'), 'SHAREPOINT', 0)$$, 'réservé à ING ou PM',
  'v1.40 · E-182 · Édition en ligne par l''ADM : refusée (ING ou PM affecté au projet)');
SELECT pg_temp.qui('ing39c@test');
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Note Secret éditable'), 'INTEGRE', 0)$$, 'au-dessus de votre niveau',
  'v1.40 · E-182 · Édition en ligne d''un document Secret par un ING habilité Confidentiel : refusée (habilitation, E-146)');
SELECT pg_temp.qui('ing39@test');
INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Spécification éditable'), 'INTEGRE', 0);
INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Note Secret éditable'), 'SHAREPOINT', 0);
SELECT pg_temp.verifier((SELECT editeur = 'INTEGRE' AND ouverte_par = pg_temp.u('ing39@test') AND statut = 'OUVERTE'
                                AND projet_id = (SELECT id FROM p39)
                           FROM session_edition WHERE session_id = pg_temp.s39('Spécification éditable')),
  'v1.40 · E-182 · Document Confidentiel : la base choisit l''éditeur intégré, quel que soit l''éditeur demandé (SharePoint abandonné le 03/12) ; auteur imposé');
SELECT pg_temp.verifier((SELECT editeur = 'INTEGRE' FROM session_edition WHERE session_id = pg_temp.s39('Note Secret éditable')),
  'v1.40 · E-182 · Document Secret : la base choisit l''éditeur intégré (le fichier ne sort jamais de Phoenix)');
SELECT pg_temp.refus($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES (pg_temp.vig39('Spécification éditable'), 'SHAREPOINT', 0)$$,
  'v1.40 · E-182 · Seconde session ouverte sur le même document : refusée (une seule à la fois)');

-- Pendant la session : pas de révision déposée à côté, classification figée, identité non modifiable
SELECT pg_temp.refus_motif($$SELECT pg_temp.rev39('Spécification éditable', 'B', 'spec-b.docx', pg_temp.docx())$$,
  'en cours de modification en ligne',
  'v1.40 · E-182 · Dépôt d''une révision pendant une session ouverte : refusé (figer ou abandonner d''abord)');
SELECT pg_temp.refus_motif($$UPDATE document SET classification = 'SECRET' WHERE document_id = pg_temp.d39('Spécification éditable')$$,
  'classification figée',
  'v1.40 · E-182 · Classification relevée pendant une session ouverte : refusée (le niveau ne change pas en cours de modification)');
SELECT pg_temp.refus($$UPDATE session_edition SET editeur = 'SHAREPOINT' WHERE session_id = pg_temp.s39('Spécification éditable')$$,
  'v1.40 · E-182 · Éditeur d''une session non modifiable');
UPDATE session_edition SET reference_externe = 'phx-cle-0001' WHERE session_id = pg_temp.s39('Spécification éditable');
SELECT pg_temp.refus($$UPDATE session_edition SET reference_externe = 'sharepoint:item-0002' WHERE session_id = pg_temp.s39('Spécification éditable')$$,
  'v1.40 · E-182 · Référence de l''éditeur posée une seule fois');
SELECT pg_temp.refus($$UPDATE session_edition SET statut = 'FIGEE', revision_creee_id = pg_temp.vig39('Spécification éditable')
  WHERE session_id = pg_temp.s39('Spécification éditable')$$,
  'v1.40 · E-182 · Figer avec la révision de départ : refusé (la révision produite est déposée pendant la session)');

-- Figer : la révision produite, déclarée par la session, devient la révision en vigueur
CREATE TEMP TABLE source39 AS SELECT pg_temp.vig39('Spécification éditable') AS id, pg_temp.s39('Spécification éditable') AS s;
SELECT set_config('phoenix.session_edition', (SELECT s FROM source39)::text, true);
SELECT pg_temp.rev39('Spécification éditable', 'B', 'spec-b.docx', pg_temp.docx());
SELECT set_config('phoenix.session_edition', '', true);
UPDATE session_edition SET statut = 'FIGEE', revision_creee_id = pg_temp.vig39('Spécification éditable')
 WHERE session_id = (SELECT s FROM source39);
SELECT pg_temp.verifier((SELECT statut = 'FIGEE' AND fermee_par = pg_temp.u('ing39@test') AND fermee_le IS NOT NULL
                                AND revision_creee_id = pg_temp.vig39('Spécification éditable')
                                AND revision_creee_id <> (SELECT id FROM source39)
                           FROM session_edition WHERE session_id = (SELECT s FROM source39))
  AND (SELECT indice_revision FROM revision_document WHERE revision_id = pg_temp.vig39('Spécification éditable')) = 'B',
  'v1.40 · E-182 · Session figée : la révision B produite par l''éditeur est en vigueur, qui a figé et quand sont gardés');
SELECT pg_temp.refus_motif($$UPDATE session_edition SET statut = 'ABANDONNEE' WHERE session_id = (SELECT s FROM source39)$$,
  'session d''édition close',
  'v1.40 · E-182 · Session figée : elle ne change plus');
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES ((SELECT id FROM source39), 'SHAREPOINT', 0)$$, 'révision en vigueur',
  'v1.40 · E-182 · Session ouverte sur une ancienne révision : refusée (on part de la révision en vigueur)');
SELECT pg_temp.accepte($$SELECT pg_temp.rev39('Spécification éditable', 'C', 'spec-c.docx', pg_temp.docx())$$,
  'v1.40 · E-182 · Après la session figée, le dépôt classique d''une révision est de nouveau permis');

-- Abandonner : rien n'est déposé ; motif exigé d'une autre personne que celle qui a ouvert la session
SELECT pg_temp.qui('pm39@test');
SELECT pg_temp.refus_motif($$UPDATE session_edition SET statut = 'ABANDONNEE' WHERE session_id = pg_temp.s39('Note Secret éditable')$$,
  'motif obligatoire',
  'v1.40 · E-182 · Abandon de la session d''une autre personne sans motif : refusé');
SELECT set_config('phoenix.motif', 'Modifications reprises dans la note de calcul révisée', true);
CREATE TEMP TABLE secret39 AS SELECT pg_temp.s39('Note Secret éditable') AS s, pg_temp.vig39('Note Secret éditable') AS rv;
UPDATE session_edition SET statut = 'ABANDONNEE' WHERE session_id = (SELECT s FROM secret39);
SELECT set_config('phoenix.motif', '', true);
SELECT pg_temp.verifier((SELECT statut = 'ABANDONNEE' AND fermee_par = pg_temp.u('pm39@test') AND revision_creee_id IS NULL
                                AND motif_abandon = 'Modifications reprises dans la note de calcul révisée'
                           FROM session_edition WHERE session_id = (SELECT s FROM secret39))
  AND pg_temp.vig39('Note Secret éditable') = (SELECT rv FROM secret39),
  'v1.40 · E-182 · Session abandonnée par le PM (habilitation du rôle : Secret, E-181) avec motif : aucune révision déposée');
SELECT pg_temp.refus($$DELETE FROM session_edition WHERE session_id = (SELECT s FROM secret39)$$,
  'v1.40 · E-182 · Session d''édition non supprimable');
SELECT pg_temp.verifier((SELECT count(*) FROM journal WHERE objet_type = 'session_edition'
                           AND objet_id IN ((SELECT s FROM secret39)::text, (SELECT s FROM source39)::text)) >= 5,
  'v1.40 · E-182 · Ouverture, référence de l''éditeur, figer et abandon : chaque écriture est au journal');

-- Document du fournisseur : jamais modifiable en ligne (un ING ou un PM de son projet essaie)
CREATE TEMP TABLE fou39 AS
SELECT rv.revision_id, a.utilisateur_id FROM document d
  JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
  JOIN affectation a ON a.projet_id = d.projet_id AND a.actif AND a.role_code IN ('ING','PM')
  JOIN projet p ON p.projet_id = d.projet_id AND p.statut NOT IN ('ARCHIVE','ANNULE')
 WHERE d.origine = 'FOURNISSEUR' AND d.classification <> 'SECRET' LIMIT 1;
SELECT set_config('phoenix.utilisateur_id', (SELECT utilisateur_id FROM fou39)::text, true);
SELECT pg_temp.refus_motif($$INSERT INTO session_edition (revision_source_id, editeur, ouverte_par)
  VALUES ((SELECT revision_id FROM fou39), 'SHAREPOINT', 0)$$, 'ne se modifie jamais',
  'v1.40 · E-182 · Édition en ligne d''un document du fournisseur : refusée (il prouve son engagement)');

-- Sous le rôle de l'API : une session suit la lecture du document
SELECT pg_temp.qui('ing39@test');
INSERT INTO session_edition (revision_source_id, editeur, ouverte_par) VALUES (pg_temp.vig39('Note Secret éditable'), 'INTEGRE', 0);
SELECT set_config('test.ing39', pg_temp.u('ing39@test')::text, true), set_config('test.ing39c', pg_temp.u('ing39c@test')::text, true),
       set_config('test.p39', (SELECT id FROM p39)::text, true);
SET ROLE phoenix_api;
DO $$
DECLARE vu integer;
BEGIN
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing39c'), true);
  SELECT count(*) INTO vu FROM phoenix.session_edition WHERE projet_id = current_setting('test.p39')::bigint AND statut = 'OUVERTE';
  PERFORM set_config('test.vu39c', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', current_setting('test.ing39'), true);
  SELECT count(*) INTO vu FROM phoenix.session_edition WHERE projet_id = current_setting('test.p39')::bigint AND statut = 'OUVERTE';
  PERFORM set_config('test.vu39', vu::text, true);
  PERFORM set_config('phoenix.utilisateur_id', '', true);
END $$;
RESET ROLE;
SELECT pg_temp.verifier(current_setting('test.vu39c') = '0' AND current_setting('test.vu39') = '1',
  'v1.40 · E-182 · Sous le rôle de l''API, la session d''un document Secret n''existe pas pour l''ING habilité Confidentiel ; l''ING habilité la voit');
SELECT pg_temp.qui('');

\o
SELECT n AS "#", regle AS "Règle vérifiée" FROM resultat ORDER BY n;
ROLLBACK;
