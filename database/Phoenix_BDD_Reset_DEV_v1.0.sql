-- PROJET PHOENIX · Remise à zéro de la base, ENVIRONNEMENT DE DÉVELOPPEMENT UNIQUEMENT · version 1.0
-- Fichier : Phoenix_BDD_Reset_DEV_v1.0.sql (anciennement Phoenix_BDD_Reset_DEV.sql)
-- Refuse de s'exécuter sans la confirmation explicite :
--   psql -v ON_ERROR_STOP=1 -c "SET phoenix.environnement = 'DEV'" -f Phoenix_BDD_Reset_DEV_v1.0.sql
-- (ou SET phoenix.environnement = 'DEV'; dans la même session avant \i)
-- Jamais en test d'acceptation ni en production : la conservation (P-16) interdit toute suppression.
DO $$
BEGIN
  IF current_setting('phoenix.environnement', true) IS DISTINCT FROM 'DEV' THEN
    RAISE EXCEPTION 'PHOENIX : remise à zéro refusée (phoenix.environnement <> DEV)';
  END IF;
END $$;
DROP SCHEMA IF EXISTS phoenix CASCADE;
