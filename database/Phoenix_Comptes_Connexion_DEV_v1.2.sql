-- =============================================================================
-- PROJET PHOENIX · Comptes de connexion de DÉVELOPPEMENT · version 1.2 · PostgreSQL 16
-- Fichier : Phoenix_Comptes_Connexion_DEV_v1.2.sql · 14/11/2026
-- v1.2 : compte propre à l'API fournisseur, phx_api_fou_dev, membre de phoenix_api_fournisseur (E-127, base v1.21).
-- v1.1 : renvois mis à jour (base v1.8, comptes v1.2, droits v1.2) ; contenu inchangé.
-- À exécuter par l'administrateur du serveur, APRÈS Phoenix_BDD_v1.21.sql. Rejouable.
--
-- Crée les trois comptes de connexion utilisés en local (rôles de groupe de Phoenix_BDD_v1.21) :
--   phx_api_dev        LOGIN, membre de phoenix_api             : API interne (et API ESPACE=tous des tests)
--   phx_api_fou_dev    LOGIN, membre de phoenix_api_fournisseur : API fournisseur (même mot de passe que phx_api_dev)
--   phx_traitement_dev LOGIN, membre de phoenix_traitement      : service Python (antivirus, extraction)
-- Ni superutilisateur, ni propriétaire du schéma, ni droit de créer une base ou un rôle.
-- Ne modifie AUCUNE table, fonction ni donnée du schéma phoenix.
--
-- Les mots de passe sont passés en paramètre (jamais écrits ici) :
--   psql -U postgres -d phoenix -v api_mdp=... -v traitement_mdp=... -f Phoenix_Comptes_Connexion_DEV_v1.2.sql
-- En production, ces comptes sont créés par le pôle Cloud (identité managée ou Key Vault).
-- =============================================================================
\set ON_ERROR_STOP 1
SELECT set_config('phoenix_dev.api_mdp', :'api_mdp', false) IS NOT NULL
   AND set_config('phoenix_dev.traitement_mdp', :'traitement_mdp', false) IS NOT NULL AS parametres_recus;

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES ('phx_api_dev', 'phoenix_dev.api_mdp'), ('phx_api_fou_dev', 'phoenix_dev.api_mdp'),
                                 ('phx_traitement_dev', 'phoenix_dev.traitement_mdp')) v(nom, mdp) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = c.nom) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', c.nom, current_setting(c.mdp));
    ELSE
      EXECUTE format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', c.nom, current_setting(c.mdp));
    END IF;
  END LOOP;
END $$;

-- Héritage des droits du rôle de groupe (les droits sont portés par les rôles de groupe)
ALTER ROLE phx_api_dev INHERIT;
ALTER ROLE phx_api_fou_dev INHERIT;
GRANT phoenix_api TO phx_api_dev;
GRANT phoenix_api_fournisseur TO phx_api_fou_dev;
GRANT phoenix_traitement TO phx_traitement_dev;
GRANT CONNECT ON DATABASE phoenix TO phx_api_dev, phx_api_fou_dev, phx_traitement_dev;
-- Le compte de l'API fournisseur n'est membre d'aucun autre rôle de Phoenix (E-127)
DO $$
BEGIN
  IF pg_has_role('phx_api_fou_dev', 'phoenix_api', 'MEMBER') THEN
    RAISE EXCEPTION 'phx_api_fou_dev ne doit pas être membre de phoenix_api (E-127)';
  END IF;
END $$;

SELECT rolname, rolsuper, rolcanlogin, rolcreaterole, rolcreatedb
  FROM pg_roles WHERE rolname IN ('phx_api_dev', 'phx_api_fou_dev', 'phx_traitement_dev') ORDER BY rolname;
