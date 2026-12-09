-- Migration 0004 · passe une base v1.15 en v1.16 (11/11/2026).
-- Numéro de RFQ attribué par la base (RFQ-<projet>-<package>), comme les autres identifiants (E-97).
-- Les RFQ existantes gardent leur numéro. Exécutée par backend/scripts/migrer-base.mjs, dans une
-- transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

CREATE FUNCTION trg_identifiant_rfq() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cp text; ck text;
BEGIN
  -- v1.16 · Numéro attribué par Phoenix, comme les autres identifiants (E-97) : RFQ-<projet>-<package>,
  -- unique puisqu'un package a une seule RFQ (D-17). Toute valeur fournie est remplacée ; jamais modifié.
  IF TG_OP = 'INSERT' THEN
    SELECT pr.code_projet, pk.code_package INTO cp, ck
      FROM package pk JOIN projet pr ON pr.projet_id = pk.projet_id WHERE pk.package_id = NEW.package_id;
    NEW.numero_rfq := 'RFQ-' || cp || '-' || ck;
  ELSIF NEW.numero_rfq IS DISTINCT FROM OLD.numero_rfq THEN
    PERFORM refuser('RFQ : numéro non modifiable (identifiant attribué par Phoenix, E-97)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON rfq FOR EACH ROW EXECUTE FUNCTION trg_identifiant_rfq();
REVOKE ALL ON FUNCTION trg_identifiant_rfq() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_identifiant_rfq() TO phoenix_api, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.16 (11/11/2026), script unique Phoenix_BDD_v1.16.sql';
