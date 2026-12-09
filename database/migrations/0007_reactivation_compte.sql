-- Migration 0007 · passe une base v1.18 en v1.19 (12/11/2026).
-- Réactivation d'un compte (retour d'Axel du 12/11) : un compte désactivé, interne ou fournisseur, se réactive avec
-- un motif gardé au journal, plutôt que d'en créer un second (son historique reste rattaché au même compte).
-- Un compte anonymisé ne se réactive jamais : ses données personnelles ont été effacées (RGPD).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

CREATE FUNCTION trg_utilisateur_reactivation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- v1.19 · Réactivation : motif obligatoire (phoenix.motif, 5 caractères au moins), gardé au journal non modifiable
  IF OLD.email LIKE 'anonyme-%@invalid' THEN
    PERFORM refuser('compte anonymisé : il ne se réactive pas (RGPD), créer un nouveau compte');
  END IF;
  INSERT INTO journal (utilisateur_id, action, objet_type, objet_id, details)
  VALUES (utilisateur_courant(), 'REACTIVATION', 'utilisateur', NEW.utilisateur_id::text,
          jsonb_build_object('motif', exiger_motif('réactivation du compte')));
  RETURN NEW;
END $$;
CREATE TRIGGER d_reactivation BEFORE UPDATE OF actif ON utilisateur FOR EACH ROW
  WHEN (NEW.actif AND NOT OLD.actif) EXECUTE FUNCTION trg_utilisateur_reactivation();
REVOKE ALL ON FUNCTION trg_utilisateur_reactivation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_utilisateur_reactivation() TO phoenix_api, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.19 (12/11/2026), script unique Phoenix_BDD_v1.19.sql';
