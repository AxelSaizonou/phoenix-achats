-- Migration 0029 · passe une base v1.40 en v1.41 (05/12/2026). L'IA dans le MVP1, usage 2 (E-172, décision d'Axel
--  du 29/11) : exigences proposées par l'IA depuis une datasheet PDF d’Orvaine, avec la phrase lue et sa page,
--  à vérifier par l'ING ou le PM ; RFQ non publiable tant qu'une exigence de l'IA n'est pas vérifiée.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Colonnes nouvelles et vides, deux fonctions remplacées, une règle de publication ajoutée : aucune donnée
-- existante ne change (le script complet définit les mêmes objets à leur place, E-112).
-- =============================================================================
-- v1.41 · IA, USAGE 2 : EXIGENCES PROPOSÉES PAR L'IA DEPUIS UNE DATASHEET PDF DE ORVAINE (E-172, E-184)
-- Une datasheet d’Orvaine en PDF (et non en Excel) est lue par l'IA, qui propose les exigences de chaque composant lié,
-- chacune avec la phrase recopiée et sa page (vérifiées par Python avant l'écriture). L'humain garde la main :
--  - une exigence de l'IA (methode IMPORT_IA) est écrite par le traitement seul, jamais créée par une personne ;
--  - elle reste « à vérifier » tant que l'ING ou le PM ne l'a pas vérifiée (auteur et date posés par la base) ;
--  - la RFQ ne se publie pas tant qu'une exigence active de l'IA n'est pas vérifiée : rien ne part chez le
--    fournisseur sans relecture humaine ;
--  - hébergement de l'IA contrôlé comme pour les offres (exiger_ia_hebergement) : un projet SECRET n'est jamais envoyé.
-- =============================================================================
ALTER TABLE exigence DROP CONSTRAINT exigence_methode_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE exigence ADD CONSTRAINT exigence_methode_check CHECK (methode IN ('SAISIE','IMPORT_EXCEL','IMPORT_IA'));
ALTER TABLE exigence ADD COLUMN ia_hebergement text CHECK (ia_hebergement IN ('LOCAL','UE'));
ALTER TABLE exigence ADD COLUMN ia_page integer CHECK (ia_page > 0);
ALTER TABLE exigence ADD COLUMN ia_citation text CHECK (length(ia_citation) BETWEEN 1 AND 300);
ALTER TABLE exigence ADD COLUMN ia_verifiee_par bigint REFERENCES utilisateur;
ALTER TABLE exigence ADD COLUMN ia_verifiee_le timestamptz;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE exigence ADD CONSTRAINT exigence_ia_coherente CHECK (
      (methode = 'IMPORT_IA') = (ia_hebergement IS NOT NULL)
  AND (methode <> 'IMPORT_IA' OR (ia_citation IS NOT NULL AND ia_page IS NOT NULL))   -- jamais sans la phrase lue
  AND (methode = 'IMPORT_IA' OR (ia_page IS NULL AND ia_citation IS NULL AND ia_verifiee_le IS NULL))
  AND ((ia_verifiee_le IS NULL) = (ia_verifiee_par IS NULL)));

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
    -- v1.41 : l'import de l'IA (IMPORT_IA) écrit aussi sans utilisateur, comme l'import Excel
    IF TG_OP <> 'INSERT' OR NEW.methode NOT IN ('IMPORT_EXCEL','IMPORT_IA') THEN
      PERFORM refuser('exigence : seul l''import automatique de la datasheet écrit sans utilisateur');
    END IF;
  ELSE
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'exigence');
    IF TG_OP = 'INSERT' THEN
      NEW.cree_par := utilisateur_courant();
      IF NEW.methode = 'IMPORT_IA' THEN
        PERFORM refuser('exigence de l''IA : écrite par le traitement seulement, jamais par une personne');
      END IF;
    END IF;
  END IF;
  -- v1.41 · E-172 (usage 2) : origine et phrase lue non modifiables ; la vérification est posée par la base, une fois
  IF TG_OP = 'UPDATE' THEN
    IF NEW.methode <> OLD.methode OR NEW.ia_hebergement IS DISTINCT FROM OLD.ia_hebergement
       OR NEW.ia_page IS DISTINCT FROM OLD.ia_page OR NEW.ia_citation IS DISTINCT FROM OLD.ia_citation THEN
      PERFORM refuser('exigence : origine et phrase lue par l''IA non modifiables');
    END IF;
    IF NEW.ia_verifiee_le IS DISTINCT FROM OLD.ia_verifiee_le OR NEW.ia_verifiee_par IS DISTINCT FROM OLD.ia_verifiee_par THEN
      IF NEW.methode <> 'IMPORT_IA' OR OLD.ia_verifiee_le IS NOT NULL OR NEW.ia_verifiee_le IS NULL THEN
        PERFORM refuser('exigence de l''IA : vérifiée une seule fois, par l''ING ou le PM');
      END IF;
      NEW.ia_verifiee_par := utilisateur_courant();
      NEW.ia_verifiee_le := now();
    END IF;
  ELSIF NEW.methode = 'IMPORT_IA' THEN
    PERFORM exiger_ia_hebergement(NEW.projet_id, NEW.ia_hebergement);
    NEW.ia_verifiee_par := NULL;
    NEW.ia_verifiee_le := NULL;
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

-- La RFQ ne part pas chez les fournisseurs tant qu'une exigence active proposée par l'IA n'est pas vérifiée
CREATE FUNCTION trg_rfq_exigences_ia() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE manque text;
BEGIN
  IF NEW.statut = 'PUBLIEE' AND OLD.statut = 'BROUILLON' THEN
    SELECT string_agg(COALESCE(k.tag, k.reference) || ' · ' || e.caracteristique, ', ' ORDER BY k.composant_id, e.caracteristique)
      INTO manque
      FROM exigence e JOIN composant k ON k.composant_id = e.composant_id
     WHERE k.package_id = NEW.package_id AND e.actif AND e.methode = 'IMPORT_IA' AND e.ia_verifiee_le IS NULL;
    IF manque IS NOT NULL THEN
      PERFORM refuser('exigences proposées par l''IA non vérifiées, publication impossible : ' || manque);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_exigences_ia BEFORE UPDATE ON rfq FOR EACH ROW EXECUTE FUNCTION trg_rfq_exigences_ia();

-- L'import se demande aussi pour une datasheet PDF (lue par l'IA si elle est activée ; sinon, saisie à la main)
CREATE OR REPLACE FUNCTION demander_import_exigences(p_revision bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record;
BEGIN
  SELECT dc.projet_id, dc.famille, f.fichier_id, f.statut_antivirus, f.type_mime, dc.document_id INTO d
    FROM revision_document rv JOIN document dc ON dc.document_id = rv.document_id JOIN fichier f ON f.fichier_id = rv.fichier_id
   WHERE rv.revision_id = p_revision;
  IF NOT FOUND THEN PERFORM refuser('révision ' || p_revision || ' introuvable'); END IF;
  PERFORM exiger_role(d.projet_id, ARRAY['ING','PM'], 'import d''une datasheet');
  IF d.famille <> 'DS' THEN PERFORM refuser('import : seule une datasheet (famille DS) se lit'); END IF;
  IF d.type_mime NOT IN ('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf') THEN
    PERFORM refuser('import : datasheet Excel (.xlsx) ou PDF attendue');
  END IF;
  IF d.statut_antivirus <> 'SAIN' THEN PERFORM refuser('import : fichier pas encore déclaré sain par l''antivirus'); END IF;
  IF NOT EXISTS (SELECT 1 FROM document_composant WHERE document_id = d.document_id) THEN
    PERFORM refuser('import : datasheet liée à aucun composant (la lier d''abord)');
  END IF;
  IF EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_DATASHEET' AND fichier_id = d.fichier_id) THEN
    PERFORM refuser('import déjà demandé pour cette révision : voir son résultat');
  END IF;
  PERFORM creer_travail('IMPORT_DATASHEET', d.fichier_id, d.projet_id);
END $$;

REVOKE ALL ON FUNCTION trg_rfq_exigences_ia() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_rfq_exigences_ia() TO phoenix_api, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.41 (05/12/2026), script unique Phoenix_BDD_v1.41.sql';
