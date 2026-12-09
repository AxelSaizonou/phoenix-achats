-- Migration 0027 · passe une base v1.38 en v1.39 (02/12/2026). Projets CONFIDENTIAL et IA hébergée en UE (E-184) :
--  réponse d’Orvaine à la question client 26 (accord oral d’Orvaine à la réunion du 29/11, confirmation écrite demandée) : Azure OpenAI dans le compte
--  d’Orvaine, en zone de données UE, est conforme à D-28 jusqu'à CONFIDENTIAL. Le refus ajouté par la v1.36 (E-173) est
--  levé ; un projet SECRET reste refusé quel que soit l'hébergement (v1.34).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.
-- Pour revenir en arrière (si Orvaine revenait sur sa réponse) : nouvelle migration qui remet la condition de la v1.36.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Même signature : les trois déclencheurs (analyse_ia, suggestion_note_ia, explication_ia) l'appellent toujours.
CREATE OR REPLACE FUNCTION exiger_ia_hebergement(p_projet bigint, p_hebergement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c text := (SELECT classification FROM projet WHERE projet_id = p_projet);
BEGIN
  IF c = 'SECRET' THEN
    PERFORM refuser('IA : un projet SECRET n''est jamais envoyé à l''IA');
  END IF;
END $$;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.39 (02/12/2026), script unique Phoenix_BDD_v1.39.sql';
