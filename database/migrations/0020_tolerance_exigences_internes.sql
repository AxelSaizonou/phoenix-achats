-- Migration 0020 · passe une base v1.32 en v1.32 (25/11/2026). Remarques d’Orvaine relevées par le pôle Cyber
--  (ticket #109), retenues par Axel le 24/11 :
--  P1-2 · tolérance en % sur une exigence chiffrée : 1 500 ± 5 % accepte 1 453 « dans la tolérance », que
--         l'ingénieur confirme (jamais compté conforme) ; écart au seuil calculé par la base ;
--  P1-6 · exigence interne, jamais envoyée au fournisseur : ni lettre RFQ, ni extraction, ni comparaison, ni écart.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Colonnes ajoutées en fin de table, comme dans le script complet ; les exigences existantes restent
-- sans tolérance et visibles du fournisseur (aucun changement pour elles).
ALTER TABLE exigence
  ADD COLUMN tolerance_pct numeric(4,1) CONSTRAINT exigence_tolerance_bornes CHECK (tolerance_pct > 0 AND tolerance_pct <= 50),
  ADD COLUMN visible_fournisseur boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT exigence_tolerance_hors_critique CHECK (tolerance_pct IS NULL OR NOT critique),
  ADD CONSTRAINT exigence_interne_non_critique CHECK (visible_fournisseur OR NOT critique);

-- Règle de l'exigence : une tolérance ne vaut que pour une valeur chiffrée (même texte que le script complet)
CREATE OR REPLACE FUNCTION trg_exigence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c caracteristique%ROWTYPE; st text;
BEGIN
  -- v1.8 · E-106 (A6) : suppression tant que la RFQ n'est pas publiée, motif gardé au journal ;
  -- après la publication, l'exigence fait partie du dossier envoyé : on la désactive seulement.
  IF TG_OP = 'DELETE' THEN
    PERFORM exiger_role(OLD.projet_id, ARRAY['ING','PM'], 'exigence');
    SELECT r.statut INTO st FROM rfq r JOIN composant k ON k.package_id = r.package_id
     WHERE k.composant_id = OLD.composant_id;
    IF st IS NOT NULL AND st <> 'BROUILLON' THEN
      PERFORM refuser('exigence : suppression impossible après la publication de la RFQ (la désactiver)');
    END IF;
    INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
    VALUES (utilisateur_courant(), OLD.projet_id, 'SUPPRESSION', 'exigence', OLD.exigence_id::text,
            jsonb_build_object('caracteristique', OLD.caracteristique, 'composant_id', OLD.composant_id,
                               'motif', exiger_motif('suppression d''une exigence')));
    RETURN OLD;
  END IF;
  IF utilisateur_courant() IS NULL THEN
    IF TG_OP <> 'INSERT' OR NEW.methode <> 'IMPORT_EXCEL' THEN
      PERFORM refuser('exigence : seul l''import automatique de la datasheet écrit sans utilisateur');
    END IF;
  ELSE
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'exigence');
    IF TG_OP = 'INSERT' THEN NEW.cree_par := utilisateur_courant(); END IF;
  END IF;
  SELECT r.statut INTO st FROM rfq r JOIN composant k ON k.package_id = r.package_id
   WHERE k.composant_id = NEW.composant_id;
  IF st IS NOT NULL AND st <> 'BROUILLON' THEN
    PERFORM refuser('exigences figées depuis la publication de la RFQ : publier une révision');
  END IF;
  SELECT * INTO c FROM caracteristique WHERE code = NEW.caracteristique;
  IF c.type_valeur = 'TEXTE' AND (NEW.operateur <> 'EGAL' OR NEW.valeur_texte IS NULL) THEN
    PERFORM refuser('caractéristique texte : opérateur EGAL et valeur texte');
  END IF;
  IF c.type_valeur = 'NUMERIQUE' AND NEW.valeur_texte IS NOT NULL THEN
    PERFORM refuser('caractéristique numérique : valeur chiffrée attendue');
  END IF;
  -- v1.32 · ticket #109 (P1-2) : une tolérance ne vaut que pour une valeur chiffrée
  IF NEW.tolerance_pct IS NOT NULL AND c.type_valeur <> 'NUMERIQUE' THEN
    PERFORM refuser('tolérance réservée à une caractéristique chiffrée');
  END IF;
  NEW.unite := COALESCE(NEW.unite, c.unite);
  IF TG_OP = 'UPDATE' AND (NEW.composant_id <> OLD.composant_id OR NEW.caracteristique <> OLD.caracteristique) THEN
    PERFORM refuser('exigence : composant et caractéristique non modifiables');
  END IF;
  RETURN NEW;
END $$;

-- La vue gagne deux colonnes au milieu (tolerance_pct, ecart_pct) : on la recrée, avec les mêmes droits.
DROP VIEW v_comparaison;
-- Comparaison exigence ↔ valeur offerte, dernière version de chaque offre (P-04)
-- v1.32 · ticket #109 : exigences internes exclues (aucune valeur attendue du fournisseur) ; écart au seuil
-- dépassé en % (ecart_pct, nul si le seuil est tenu ou vaut 0) ; état TOLERANCE si l'écart reste dans la
-- tolérance de l'exigence : jamais compté conforme, l'ingénieur confirme.
CREATE VIEW v_comparaison AS
WITH base AS (
  SELECT o.rfq_id, o.offre_id, org.nom AS fournisseur, v.version_id, v.numero, k.tag, e.exigence_id,
         e.caracteristique, e.operateur, e.valeur_texte AS exige_texte, e.valeur_min, e.valeur_max,
         e.unite AS unite_exigee, e.critique, e.tolerance_pct, vo.unite AS unite_offerte, vo.statut AS statut_validation,
         COALESCE(vo.valeur_validee_texte, vo.valeur_texte) AS offert_texte,
         COALESCE(vo.valeur_validee_num, vo.valeur_num)     AS offert_num
    FROM offre o
    JOIN organisation org ON org.organisation_id = o.fournisseur_id
    JOIN rfq ON rfq.rfq_id = o.rfq_id
    JOIN version_offre v ON v.version_id = derniere_version(o.offre_id)
    JOIN composant k ON k.package_id = rfq.package_id
    JOIN exigence e ON e.composant_id = k.composant_id AND e.actif AND e.visible_fournisseur
    LEFT JOIN valeur_offre vo ON vo.version_id = v.version_id AND vo.exigence_id = e.exigence_id
)
SELECT b.*, round(d.ecart, 1) AS ecart_pct,
  CASE
    WHEN b.offert_texte IS NULL AND b.offert_num IS NULL THEN 'NON_TROUVE'
    WHEN b.unite_offerte IS NOT NULL AND b.unite_offerte IS DISTINCT FROM b.unite_exigee THEN 'A_VERIFIER'
    WHEN b.operateur = 'EGAL' AND b.exige_texte IS NOT NULL THEN
         CASE WHEN upper(trim(b.offert_texte)) = upper(trim(b.exige_texte)) THEN 'CONFORME' ELSE 'NON_CONFORME' END
    WHEN b.offert_num IS NULL THEN 'A_VERIFIER'
    WHEN (b.operateur = 'EGAL'  AND b.offert_num = b.valeur_min)
      OR (b.operateur = 'MIN'   AND b.offert_num >= b.valeur_min)
      OR (b.operateur = 'MAX'   AND b.offert_num <= b.valeur_max)
      OR (b.operateur = 'PLAGE' AND b.offert_num BETWEEN b.valeur_min AND b.valeur_max) THEN 'CONFORME'
    WHEN b.tolerance_pct IS NOT NULL AND abs(d.ecart) <= b.tolerance_pct THEN 'TOLERANCE'
    ELSE 'NON_CONFORME'
  END AS conformite
FROM base b
CROSS JOIN LATERAL (
  SELECT CASE
    WHEN b.offert_num IS NULL OR b.exige_texte IS NOT NULL THEN NULL
    WHEN b.operateur = 'EGAL' AND b.offert_num <> b.valeur_min AND b.valeur_min <> 0
      THEN 100 * (b.offert_num - b.valeur_min) / abs(b.valeur_min)
    WHEN b.operateur IN ('MIN','PLAGE') AND b.offert_num < b.valeur_min AND b.valeur_min <> 0
      THEN 100 * (b.offert_num - b.valeur_min) / abs(b.valeur_min)
    WHEN b.operateur IN ('MAX','PLAGE') AND b.offert_num > b.valeur_max AND b.valeur_max <> 0
      THEN 100 * (b.offert_num - b.valeur_max) / abs(b.valeur_max)
  END AS ecart) d;

GRANT SELECT, INSERT, UPDATE ON v_comparaison TO phoenix_api;
GRANT SELECT ON v_comparaison TO phoenix_traitement, phoenix_lecture;
COMMENT ON VIEW  v_comparaison      IS 'Conformité exigence ↔ valeur offerte, dernière version de chaque offre ; exigences internes exclues, état TOLERANCE à confirmer par l''ingénieur (v1.32)';

-- =============================================================================
-- v1.32 · TOLÉRANCE ET EXIGENCES INTERNES (remarques d’Orvaine, ticket #109, P1-2 et P1-6)
-- Tolérance : colonne exigence.tolerance_pct (plus haut) ; v_comparaison donne l'écart au seuil et l'état
-- TOLERANCE. Exigence interne : colonne exigence.visible_fournisseur. Elle ne part jamais chez le fournisseur :
-- la lettre RFQ ne la reprend pas (API), l'extraction de la datasheet ne la cherche pas (traitement),
-- la comparaison l'ignore (vue) et aucun écart ne peut la citer (ci-dessous), puisqu'un écart est envoyé.
-- L'API fournisseur n'a aucun droit sur la table exigence (v1.21, E-127).
-- =============================================================================
CREATE FUNCTION trg_ecart_exigence_interne() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.exigence_id IS NOT NULL AND EXISTS (SELECT 1 FROM exigence e
       WHERE e.exigence_id = NEW.exigence_id AND NOT e.visible_fournisseur) THEN
    PERFORM refuser('écart : exigence interne, jamais envoyée au fournisseur');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_exigence_interne BEFORE INSERT OR UPDATE OF exigence_id ON ecart
  FOR EACH ROW EXECUTE FUNCTION trg_ecart_exigence_interne();

COMMENT ON COLUMN exigence.tolerance_pct IS 'Écart accepté autour du seuil, en % (0 exclu, 50 au plus) ; jamais sur une exigence non négociable ni texte (v1.32, ticket #109)';
COMMENT ON COLUMN exigence.visible_fournisseur IS 'Faux = champ interne d’Orvaine : ni lettre RFQ, ni extraction, ni comparaison, ni écart ; jamais non négociable (v1.32, ticket #109)';

REVOKE ALL ON FUNCTION trg_ecart_exigence_interne() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_ecart_exigence_interne() TO phoenix_api, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.32 (25/11/2026), script unique Phoenix_BDD_v1.32.sql';
