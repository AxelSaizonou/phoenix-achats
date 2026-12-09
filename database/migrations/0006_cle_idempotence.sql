-- Migration 0006 · passe une base v1.17 en v1.18 (12/11/2026).
-- Idempotence des dépôts (C41, docs/Phoenix_Trajet_Requete_v1.0.md, partie 4.4) : une requête rejouée avec la
-- même clé (en-tête Idempotency-Key) reçoit la réponse de la première, sans créer un second dépôt.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- v1.18 · Clés d'idempotence : donnée technique de l'API, propre à chaque compte. La réponse gardée est celle que
-- le compte a déjà reçue ; une réservation dont le traitement échoue est retirée, pour qu'on puisse réessayer.
CREATE TABLE cle_idempotence (
  utilisateur_id bigint NOT NULL REFERENCES utilisateur,
  cle            text NOT NULL CHECK (cle ~ '^[A-Za-z0-9_-]{16,128}$'),
  requete        text NOT NULL,
  -- code HTTP (200 à 299) : un entier 32 bits ne déborde jamais, d'où l'exception à Squawk
  -- squawk-ignore prefer-bigint-over-int
  statut_http    integer CHECK (statut_http BETWEEN 200 AND 299),
  reponse        jsonb,
  creee_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, cle)
);
COMMENT ON TABLE cle_idempotence IS 'Clés Idempotency-Key des dépôts (v1.18, C41) : une requête rejouée reçoit la même réponse ; propres à chaque compte, valables 24 h';

CREATE FUNCTION trg_cle_idempotence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Le compte est celui de la transaction (R-DEV-02) ; un compte ne touche jamais la clé d'un autre
  IF TG_OP = 'DELETE' THEN
    IF OLD.utilisateur_id IS DISTINCT FROM utilisateur_courant() THEN PERFORM refuser('clé d''idempotence d''un autre compte'); END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.utilisateur_id IS DISTINCT FROM utilisateur_courant() OR NEW.utilisateur_id <> OLD.utilisateur_id
                           OR NEW.cle <> OLD.cle OR NEW.requete <> OLD.requete) THEN
    PERFORM refuser('clé d''idempotence : compte, clé et requête non modifiables');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON cle_idempotence FOR EACH ROW EXECUTE FUNCTION trg_auteur('utilisateur_id');
CREATE TRIGGER b_regle BEFORE UPDATE OR DELETE ON cle_idempotence FOR EACH ROW EXECUTE FUNCTION trg_cle_idempotence();

REVOKE ALL ON FUNCTION trg_cle_idempotence() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_cle_idempotence() TO phoenix_api, phoenix_traitement;
GRANT SELECT, INSERT, UPDATE, DELETE ON cle_idempotence TO phoenix_api;
GRANT SELECT ON cle_idempotence TO phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.18 (12/11/2026), script unique Phoenix_BDD_v1.18.sql';
