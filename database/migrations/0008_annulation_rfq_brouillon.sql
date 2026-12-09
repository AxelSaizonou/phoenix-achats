-- Migration 0008 · passe une base v1.19 en v1.20 (12/11/2026).
-- Annulation d'une RFQ en brouillon (retour d'Axel du 12/11) : elle était refusée par la contrainte rfq_check
-- (« Donnée refusée par une règle de cohérence de la base »), qui exigeait une date limite et une publication pour
-- tout statut autre que BROUILLON. Un brouillon annulé se reprend ensuite, tant qu'il n'a jamais été publié.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- La contrainte est remplacée aussitôt, dans la même transaction, par une version qui n'assouplit que l'annulation
-- d'un brouillon ; la table rfq compte une ligne par package : sa vérification est instantanée.
-- squawk-ignore ban-drop-constraint
ALTER TABLE rfq DROP CONSTRAINT rfq_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE rfq ADD CONSTRAINT rfq_check CHECK (statut IN ('BROUILLON','ANNULEE') OR (date_limite IS NOT NULL AND publiee_le IS NOT NULL));

CREATE OR REPLACE FUNCTION trg_rfq() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint;
BEGIN
  SELECT projet_id INTO p FROM package WHERE package_id = NEW.package_id;
  IF est_auto() THEN RETURN NEW; END IF;
  PERFORM exiger_role(p, ARRAY['ING','PM'], 'RFQ');
  IF TG_OP = 'UPDATE' THEN
    IF OLD.statut = 'ATTRIBUEE' THEN PERFORM refuser('dossier figé après l''attribution'); END IF;
    -- v1.20 · Un brouillon annulé, jamais envoyé aux fournisseurs, se reprend (un package n'a qu'une RFQ, D-17) ;
    -- une RFQ annulée après sa publication reste figée.
    IF OLD.statut = 'ANNULEE' AND NOT (NEW.statut = 'BROUILLON' AND OLD.publiee_le IS NULL) THEN
      PERFORM refuser('RFQ annulée : dossier figé (seul un brouillon jamais publié se reprend)');
    END IF;
    IF NEW.statut = 'ANNULEE' AND OLD.statut <> 'ANNULEE' AND OLD.revision_en_cours THEN
      PERFORM refuser('révision en cours : la publier ou l''abandonner avant d''annuler la RFQ');
    END IF;
    IF NEW.statut IN ('ATTRIBUEE') OR NEW.poids_verrouilles_le IS DISTINCT FROM OLD.poids_verrouilles_le THEN
      PERFORM refuser('attribution et verrou des poids : posés par Phoenix uniquement');
    END IF;
    -- v1.9 · E-104 : l'indice ne change que par publier_revision_rfq() ; une révision s'ouvre
    -- sur une RFQ publiée et se referme seulement en la publiant ou en l'abandonnant.
    IF NEW.indice_revision IS DISTINCT FROM OLD.indice_revision THEN
      PERFORM refuser('indice de révision : posé par Phoenix à la publication d''une révision');
    END IF;
    IF NEW.revision_en_cours AND NOT OLD.revision_en_cours AND OLD.statut NOT IN ('PUBLIEE','CLOTUREE') THEN
      PERFORM refuser('révision : seulement sur une RFQ publiée, avant l''attribution');
    END IF;
    IF OLD.revision_en_cours AND NOT NEW.revision_en_cours THEN
      PERFORM refuser('révision en cours : la publier (publier_revision_rfq) ou l''abandonner (abandonner_revision_rfq)');
    END IF;
    IF OLD.statut = 'BROUILLON' AND NEW.statut = 'PUBLIEE' THEN
      PERFORM verifier_dossier_rfq(NEW.rfq_id);
      NEW.publiee_par := utilisateur_courant(); NEW.publiee_le := now();
      PERFORM auto(true);
      UPDATE package SET statut = 'EN_CONSULTATION' WHERE package_id = NEW.package_id;
      PERFORM auto(false);
    END IF;
  END IF;
  RETURN NEW;
END $$;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.20 (12/11/2026), script unique Phoenix_BDD_v1.20.sql';
