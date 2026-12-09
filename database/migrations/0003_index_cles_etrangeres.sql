-- Migration 0003 · passe une base v1.14 en v1.15 (11/11/2026).
-- Index des clés étrangères lues par l'application. Création simple (sans CONCURRENTLY) : la migration
-- s'exécute dans une transaction, et les tables restent petites (quelques milliers de lignes par an).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

-- Une base en service n'attend pas un verrou indéfiniment : la migration échoue proprement et rien n'est appliqué.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

CREATE INDEX affectation_utilisateur_id_idx ON affectation (utilisateur_id);  -- projets d’un compte (session, droits, pilotage)
CREATE INDEX composant_package_id_idx ON composant (package_id);  -- composants d’un package
CREATE INDEX document_package_id_idx ON document (package_id);  -- documents d’un package
CREATE INDEX document_commande_id_idx ON document (commande_id);  -- documents finaux d’une commande
CREATE INDEX document_composant_composant_id_idx ON document_composant (composant_id);  -- documents d’un composant (fiche, SAV)
CREATE INDEX alias_composant_composant_id_idx ON alias_composant (composant_id);  -- autres écritures d’un composant
CREATE INDEX valeur_offre_exigence_id_idx ON valeur_offre (exigence_id);  -- comparaison exigence ↔ valeur offerte
CREATE INDEX ecart_version_id_idx ON ecart (version_id);  -- écarts d’une version d’offre
CREATE INDEX decision_offre_id_idx ON decision (offre_id);  -- circuit de décision d’une offre
CREATE INDEX commande_offre_id_idx ON commande (offre_id);  -- commande d’une offre attribuée
CREATE INDEX message_offre_id_idx ON message (offre_id);  -- canal privé d’une offre
CREATE INDEX message_rfq_id_idx ON message (rfq_id);  -- canal général d’une RFQ
CREATE INDEX invitation_fournisseur_id_idx ON invitation (fournisseur_id);  -- consultations d’un fournisseur (portail)
CREATE INDEX offre_fournisseur_id_idx ON offre (fournisseur_id);  -- offres d’un fournisseur (portail)
CREATE INDEX utilisateur_organisation_id_idx ON utilisateur (organisation_id);  -- comptes d’une organisation

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.15 (11/11/2026), script unique Phoenix_BDD_v1.15.sql';
