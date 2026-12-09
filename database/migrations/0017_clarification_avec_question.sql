-- Migration 0017 · passe une base v1.28 en v1.29 (19/11/2026). Décision d'Axel du 18/11 (N32, E-156) :
--  une demande de clarification porte toujours sa question : la base la dépose dans le fil privé du fournisseur
--  et passe l'offre « en clarification », d'un seul bloc ; un changement de statut sans question est refusé.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- =============================================================================
-- v1.29 · N32 · E-156 (19/11) : une demande de clarification porte toujours sa question
-- La question est déposée dans le fil privé du fournisseur et l'offre passe « en clarification », d'un seul bloc.
-- Rôles, transition du statut et canal restent contrôlés par les règles existantes (trg_offre, trg_message).
-- =============================================================================
CREATE FUNCTION demander_clarification(p_offre bigint, p_question text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r bigint; m bigint;
BEGIN
  SELECT rfq_id INTO r FROM offre WHERE offre_id = p_offre;
  IF r IS NULL THEN PERFORM refuser('demande de clarification : offre introuvable'); END IF;
  IF length(trim(COALESCE(p_question, ''))) = 0 THEN
    PERFORM refuser('demande de clarification : la question au fournisseur est obligatoire');
  END IF;
  -- Le message d'abord : la règle ci-dessous vérifie, au changement de statut, que la question existe
  INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu) VALUES (r, p_offre, 'PRIVE', 0, trim(p_question))
    RETURNING message_id INTO m;
  UPDATE offre SET statut = 'EN_CLARIFICATION' WHERE offre_id = p_offre;
  RETURN m;
END $$;

-- Garde-fou : passer une offre « en clarification » sans question dans son fil privé, dans la même transaction, est refusé
CREATE FUNCTION trg_clarification_avec_question() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.statut = 'EN_CLARIFICATION' AND OLD.statut IS DISTINCT FROM 'EN_CLARIFICATION' AND NOT est_auto()
     AND NOT EXISTS (SELECT 1 FROM message m
                      WHERE m.offre_id = NEW.offre_id AND m.canal = 'PRIVE' AND m.envoye_le = now()
                        AND m.auteur_id = utilisateur_courant()) THEN
    PERFORM refuser('demande de clarification sans question au fournisseur : utiliser demander_clarification');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_clarification BEFORE UPDATE OF statut ON offre FOR EACH ROW EXECUTE FUNCTION trg_clarification_avec_question();

COMMENT ON FUNCTION demander_clarification(bigint, text) IS 'Demande de clarification : question déposée dans le fil privé et offre « en clarification », d''un seul bloc (N32, E-156)';

-- Mêmes droits, dans le même ordre, que le script complet (API et traitement, puis API fournisseur)
REVOKE ALL ON FUNCTION demander_clarification(bigint, text), trg_clarification_avec_question() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION demander_clarification(bigint, text), trg_clarification_avec_question() TO phoenix_api, phoenix_traitement;
GRANT EXECUTE ON FUNCTION demander_clarification(bigint, text), trg_clarification_avec_question() TO phoenix_api_fournisseur;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.29 (19/11/2026), script unique Phoenix_BDD_v1.29.sql';
