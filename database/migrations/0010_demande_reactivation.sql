-- Migration 0010 · passe une base v1.21 en v1.22 (14/11/2026).
-- Demande de réactivation (suite du retour d'Axel du 12/11) : l'ING ou le PM qui invite un contact fournisseur désactivé
-- prévient les administrateurs ; l'alerte arrive dans leur cloche (table notification, v1.17) avec un lien vers le compte.
-- La réactivation reste à l'ADM, avec un motif gardé au journal (v1.19).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Les deux listes de la table notification s'élargissent ; chaque contrainte est remplacée aussitôt, dans la même
-- transaction, et la table compte quelques centaines de lignes : sa vérification est instantanée.
-- squawk-ignore ban-drop-constraint
ALTER TABLE notification DROP CONSTRAINT notification_type_notification_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE notification ADD CONSTRAINT notification_type_notification_check
  CHECK (type_notification IN ('OFFRE_DEPOSEE','REACTIVATION_DEMANDEE'));
-- squawk-ignore ban-drop-constraint
ALTER TABLE notification DROP CONSTRAINT notification_objet_type_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE notification ADD CONSTRAINT notification_objet_type_check CHECK (objet_type IN ('offre','utilisateur'));

CREATE FUNCTION demander_reactivation(p_utilisateur bigint, p_rfq bigint) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE c utilisateur%ROWTYPE; p bigint; code text; org text; demandeur text; n integer;
BEGIN
  -- v1.22 · L'ING ou le PM du projet prévient les ADM actifs qu'un contact désactivé doit être réactivé pour être invité.
  -- La réactivation reste à l'ADM, avec un motif (v1.19). Pas de doublon tant que l'ADM n'a pas lu la première alerte.
  SELECT pk.projet_id, pr.code_projet INTO p, code
    FROM rfq r JOIN package pk USING (package_id) JOIN projet pr ON pr.projet_id = pk.projet_id WHERE r.rfq_id = p_rfq;
  IF p IS NULL THEN PERFORM refuser('demande de réactivation : consultation inconnue'); END IF;
  IF NOT EXISTS (SELECT 1 FROM affectation a WHERE a.utilisateur_id = utilisateur_courant() AND a.projet_id = p
                   AND a.actif AND a.role_code IN ('ING','PM')) THEN
    PERFORM refuser('demande de réactivation : réservée à l''ING ou au PM du projet');
  END IF;
  SELECT * INTO c FROM utilisateur WHERE utilisateur_id = p_utilisateur;
  IF c.utilisateur_id IS NULL OR c.role_defaut <> 'FOU' OR c.actif OR c.email LIKE 'anonyme-%@invalid' THEN
    PERFORM refuser('demande de réactivation : seulement pour un contact fournisseur désactivé et non anonymisé');
  END IF;
  SELECT nom INTO org FROM organisation WHERE organisation_id = c.organisation_id;
  SELECT trim(coalesce(prenom || ' ', '') || nom) INTO demandeur FROM utilisateur WHERE utilisateur_id = utilisateur_courant();
  PERFORM auto(true);
  INSERT INTO notification (destinataire_id, projet_id, type_notification, objet_type, objet_id, texte)
  SELECT a.utilisateur_id, p, 'REACTIVATION_DEMANDEE', 'utilisateur', c.utilisateur_id,
         'Réactivation demandée · ' || trim(coalesce(c.prenom || ' ', '') || c.nom) || ' (' || org || ') · par ' || demandeur || ' · ' || code
    FROM utilisateur a
   WHERE a.role_defaut = 'ADM' AND a.actif
     AND NOT EXISTS (SELECT 1 FROM notification x WHERE x.destinataire_id = a.utilisateur_id AND x.lue_le IS NULL
                       AND x.type_notification = 'REACTIVATION_DEMANDEE' AND x.objet_id = c.utilisateur_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM auto(false);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION demander_reactivation(bigint, bigint) FROM PUBLIC;
-- API interne seulement : jamais l'API fournisseur (E-127)
GRANT EXECUTE ON FUNCTION demander_reactivation(bigint, bigint) TO phoenix_api;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.22 (14/11/2026), script unique Phoenix_BDD_v1.22.sql';
