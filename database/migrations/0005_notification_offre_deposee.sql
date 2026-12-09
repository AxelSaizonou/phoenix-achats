-- Migration 0005 · passe une base v1.16 en v1.17 (12/11/2026).
-- Alerte « offre déposée » (C40, docs/Phoenix_Trajet_Requete_v1.0.md, partie 4.5) : à chaque version d'offre
-- déposée, la base prévient l'ingénieur et le PM du projet ; le portail la montre sous la cloche.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- v1.17 · Notifications : créées par la base seulement, lues et marquées « lues » par leur destinataire,
-- jamais supprimées. Elles ne contiennent que ce que le destinataire voit déjà dans Phoenix : ni prix, ni pièce.
CREATE TABLE notification (
  notification_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  destinataire_id   bigint NOT NULL REFERENCES utilisateur,
  projet_id         bigint NOT NULL REFERENCES projet,
  type_notification text NOT NULL CHECK (type_notification IN ('OFFRE_DEPOSEE')),
  objet_type        text NOT NULL CHECK (objet_type IN ('offre')),
  objet_id          bigint NOT NULL,
  texte             text NOT NULL,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  lue_le            timestamptz
);
CREATE INDEX notification_destinataire_id_idx ON notification (destinataire_id, lue_le);  -- cloche d’un compte
COMMENT ON TABLE notification IS 'Alertes pour un compte (v1.17, C40) : créées par la base, marquées lues par leur destinataire, jamais supprimées';

CREATE FUNCTION trg_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT est_auto() THEN PERFORM refuser('notification : créée par Phoenix seulement'); END IF;
    NEW.cree_le := now(); NEW.lue_le := NULL;
    RETURN NEW;
  END IF;
  -- Seule la lecture se marque, une fois, par le destinataire ; le reste ne change jamais
  IF OLD.lue_le IS NOT NULL OR NEW.lue_le IS NULL
     OR (NEW.destinataire_id, NEW.projet_id, NEW.type_notification, NEW.objet_type, NEW.objet_id, NEW.texte, NEW.cree_le)
        IS DISTINCT FROM (OLD.destinataire_id, OLD.projet_id, OLD.type_notification, OLD.objet_type, OLD.objet_id, OLD.texte, OLD.cree_le) THEN
    PERFORM refuser('notification : seule la lecture se marque, une fois');
  END IF;
  IF OLD.destinataire_id IS DISTINCT FROM utilisateur_courant() THEN
    PERFORM refuser('notification : marquée lue par son destinataire seulement');
  END IF;
  NEW.lue_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON notification FOR EACH ROW EXECUTE FUNCTION trg_notification();
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON notification FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();

CREATE FUNCTION trg_notifier_offre_deposee() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o offre%ROWTYPE; r rfq%ROWTYPE; p bigint; fou text;
BEGIN
  -- Destinataires : les ING et PM actifs du projet, au moment du dépôt
  SELECT * INTO o FROM offre WHERE offre_id = NEW.offre_id;
  SELECT * INTO r FROM rfq WHERE rfq_id = o.rfq_id;
  SELECT pk.projet_id INTO p FROM package pk WHERE pk.package_id = r.package_id;
  SELECT nom INTO fou FROM organisation WHERE organisation_id = o.fournisseur_id;
  PERFORM auto(true);
  INSERT INTO notification (destinataire_id, projet_id, type_notification, objet_type, objet_id, texte)
  SELECT a.utilisateur_id, p, 'OFFRE_DEPOSEE', 'offre', o.offre_id,
         'Offre déposée · ' || fou || ' · ' || CASE WHEN NEW.est_finale THEN 'version finale' ELSE 'version ' || NEW.numero END
         || ' · ' || r.numero_rfq
    FROM affectation a WHERE a.projet_id = p AND a.actif AND a.role_code IN ('ING','PM');
  PERFORM auto(false);
  RETURN NEW;
END $$;
CREATE TRIGGER d_notifier AFTER INSERT ON version_offre FOR EACH ROW EXECUTE FUNCTION trg_notifier_offre_deposee();

REVOKE ALL ON FUNCTION trg_notification(), trg_notifier_offre_deposee() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_notification(), trg_notifier_offre_deposee() TO phoenix_api, phoenix_traitement;
GRANT SELECT, INSERT ON notification TO phoenix_api;
GRANT UPDATE (lue_le) ON notification TO phoenix_api;
GRANT SELECT ON notification TO phoenix_traitement, phoenix_lecture;
GRANT USAGE ON SEQUENCE notification_notification_id_seq TO phoenix_api, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.17 (12/11/2026), script unique Phoenix_BDD_v1.17.sql';
