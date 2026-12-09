-- Migration 0009 · passe une base v1.20 en v1.21 (14/11/2026).
-- E-127, étape 1 (relecture Cyber du 07/11, partie 3 bis ; R-DEV-21) : l'API fournisseur se connecte avec son propre rôle,
-- phoenix_api_fournisseur, limité aux objets du portail fournisseur ; la base y refuse un compte qui n'est pas fournisseur.
-- PRÉALABLE, par l'administrateur du serveur (phoenix_migration ne crée pas de rôle) : CREATE ROLE phoenix_api_fournisseur NOLOGIN;
-- Puis le compte de connexion de l'API fournisseur devient membre de ce rôle au lieu de phoenix_api (procédure Azure, partie 7.2).
-- Toute migration suivante qui crée une fonction l'accorde aussi à phoenix_api_fournisseur (comme à phoenix_api).
-- Étape 2, après le test d'intrusion : sécurité par ligne (RLS) par organisation sur les offres et les messages.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'phoenix_api_fournisseur') THEN
    RAISE EXCEPTION 'PHOENIX : créer d''abord le rôle, en tant qu''administrateur du serveur : CREATE ROLE phoenix_api_fournisseur NOLOGIN;';
  END IF;
END $$;

-- v1.21 · E-127 étape 1 (relecture Cyber du 07/11, partie 3 bis) : l'API fournisseur, seule exposée à Internet, se
-- connecte avec son propre rôle. Il ne voit que ce dont le portail fournisseur a besoin ; la grille, les notes, les prix
-- normalisés, les décisions, les valeurs et écarts, les composants et le journal restent hors de sa portée, quoi que
-- l'API pose comme identifiant. Les déclencheurs s'exécutent avec ses droits : il écrit là où ils écrivent.
GRANT USAGE ON SCHEMA phoenix TO phoenix_api_fournisseur;
GRANT SELECT ON utilisateur, organisation, projet, package, rfq, rfq_revision, rfq_document, piece_exigee, panel,
  invitation, offre, version_offre, piece_offre, message, piece_jointe, fichier, commande,
  document, revision_document, validation, type_piece, famille_document, statut_documentaire, niveau_classification,
  devise, parametre, permission, affectation, compteur_reference, cle_idempotence, travail, transition_offre,
  v_dossier_rfq_publie, v_piece_exigee_publiee
  TO phoenix_api_fournisseur;
-- decision : seulement de quoi savoir si une présélection est validée (messages) ; ni justification, ni auteur
GRANT SELECT (rfq_id, offre_id, type_decision, statut) ON decision TO phoenix_api_fournisseur;
GRANT INSERT ON offre, version_offre, piece_offre, message, piece_jointe, fichier, document,
  revision_document, compteur_reference, journal, travail, notification, cle_idempotence
  TO phoenix_api_fournisseur;
GRANT UPDATE ON invitation, offre, utilisateur, revision_document, compteur_reference, cle_idempotence TO phoenix_api_fournisseur;
GRANT DELETE ON cle_idempotence TO phoenix_api_fournisseur;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA phoenix TO phoenix_api_fournisseur;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA phoenix TO phoenix_api_fournisseur;
REVOKE EXECUTE ON FUNCTION resultat_antivirus(bigint, boolean, text, text), prendre_travail(text, text),
  terminer_travail(bigint, boolean, text), relancer_travaux_bloques(integer), archiver_projets(date)
  FROM phoenix_api_fournisseur;

CREATE OR REPLACE FUNCTION utilisateur_courant() RETURNS bigint LANGUAGE plpgsql STABLE AS $$
DECLARE uid bigint := NULLIF(current_setting('phoenix.utilisateur_id', true), '')::bigint;
BEGIN
  -- v1.21 · E-127 : sur le compte de l'API fournisseur, seul un compte fournisseur peut agir, même si l'API
  -- pose l'identifiant d'un interne. Test imbriqué : rien n'est évalué tant qu'aucun compte n'est posé (installation).
  IF uid IS NOT NULL THEN
    IF pg_has_role(current_user, 'phoenix_api_fournisseur', 'MEMBER') AND NOT pg_has_role(current_user, 'phoenix_api', 'MEMBER') THEN
      IF (SELECT role_defaut FROM utilisateur WHERE utilisateur_id = uid) IS DISTINCT FROM 'FOU' THEN
        RAISE EXCEPTION 'PHOENIX : API fournisseur : seul un compte fournisseur peut agir (E-127)' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;
  RETURN uid;
END $$;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.21 (14/11/2026), script unique Phoenix_BDD_v1.21.sql';
