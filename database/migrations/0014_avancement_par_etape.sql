-- Migration 0014 · passe une base v1.25 en v1.26 (18/11/2026). Décision d'Axel du 18/11 (E-153) :
--  l'avancement d'un projet devient la moyenne des étapes d'achat de ses packages, de 10 % (en préparation)
--  à 100 % (commandé), lues dans les données du processus ; une RFQ annulée ne compte pas.
--  Remplace « packages commandés ÷ packages du projet » (A7), qui affichait 0 % pour une consultation à 90 %.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- La vue du projet lit désormais la vue des packages : on la recrée, avec les mêmes colonnes et les mêmes droits.
DROP VIEW v_projet_avancement;

-- v1.26 · E-153 : étape d'achat de chaque package, de 10 à 100 %, lue dans les données du processus (jamais saisie).
-- On retient l'étape la plus avancée atteinte. Un package dont la RFQ est annulée ne compte pas (avancement NULL).
CREATE VIEW v_package_etape AS
SELECT pk.package_id, pk.projet_id, pk.code_package, e.etape, e.avancement_pct
  FROM package pk
  LEFT JOIN rfq r ON r.package_id = pk.package_id
 CROSS JOIN LATERAL (
   SELECT CASE
     WHEN r.statut = 'ANNULEE' THEN 'ANNULE'
     WHEN pk.statut IN ('COMMANDE','CLOTURE') THEN 'COMMANDE'
     WHEN pk.statut = 'ATTRIBUE' OR r.statut = 'ATTRIBUEE' THEN 'ATTRIBUE'
     WHEN EXISTS (SELECT 1 FROM decision d WHERE d.rfq_id = r.rfq_id AND d.type_decision = 'ATTRIBUTION'
                     AND d.statut <> 'ABANDONNEE') THEN 'VALIDATION'
     WHEN EXISTS (SELECT 1 FROM decision d WHERE d.rfq_id = r.rfq_id AND d.type_decision = 'PRESELECTION'
                     AND d.statut = 'VALIDEE') THEN 'NEGOCIATION'
     WHEN EXISTS (SELECT 1 FROM offre o JOIN version_offre v ON v.offre_id = o.offre_id
                   WHERE o.rfq_id = r.rfq_id
                     AND (EXISTS (SELECT 1 FROM note n WHERE n.version_id = v.version_id)
                          OR EXISTS (SELECT 1 FROM prix_normalise p WHERE p.version_id = v.version_id))) THEN 'ANALYSE'
     WHEN EXISTS (SELECT 1 FROM offre o JOIN version_offre v ON v.offre_id = o.offre_id WHERE o.rfq_id = r.rfq_id) THEN 'OFFRES_RECUES'
     WHEN r.statut IN ('PUBLIEE','CLOTUREE') THEN 'PUBLIEE'
     WHEN r.statut = 'BROUILLON' AND EXISTS (SELECT 1 FROM invitation i WHERE i.rfq_id = r.rfq_id) THEN 'INVITATIONS'
     WHEN r.statut = 'BROUILLON' THEN 'BROUILLON'
     ELSE 'PREPARATION' END AS etape) s
 CROSS JOIN LATERAL (
   SELECT s.etape, CASE s.etape
     WHEN 'PREPARATION' THEN 10 WHEN 'BROUILLON' THEN 20 WHEN 'INVITATIONS' THEN 30 WHEN 'PUBLIEE' THEN 40
     WHEN 'OFFRES_RECUES' THEN 50 WHEN 'ANALYSE' THEN 60 WHEN 'NEGOCIATION' THEN 70 WHEN 'VALIDATION' THEN 80
     WHEN 'ATTRIBUE' THEN 90 WHEN 'COMMANDE' THEN 100 END AS avancement_pct) e;

-- Avancement d'un projet : moyenne des étapes de ses packages actifs (E-153, remplace « commandés ÷ total »).
CREATE VIEW v_projet_avancement AS
SELECT pr.projet_id, pr.code_projet, pr.statut,
       count(pe.avancement_pct) AS nb_packages,
       count(pe.package_id) FILTER (WHERE pe.etape = 'COMMANDE') AS nb_packages_commandes,
       COALESCE(round(avg(pe.avancement_pct))::int, 0) AS avancement_pct
  FROM projet pr LEFT JOIN v_package_etape pe ON pe.projet_id = pr.projet_id
 GROUP BY pr.projet_id, pr.code_projet, pr.statut;

GRANT SELECT, INSERT, UPDATE ON v_package_etape, v_projet_avancement TO phoenix_api;
GRANT SELECT ON v_package_etape, v_projet_avancement TO phoenix_traitement, phoenix_lecture;

COMMENT ON VIEW  v_package_etape     IS 'Étape d''achat d''un package et son avancement (10 préparation … 100 commandé), lue dans les données (E-153)';
COMMENT ON VIEW  v_projet_avancement IS 'Avancement calculé : moyenne des étapes des packages actifs du projet, RFQ annulée exclue (E-153, remplace A7)';
COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.26 (18/11/2026), script unique Phoenix_BDD_v1.26.sql';
