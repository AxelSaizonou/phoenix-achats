-- Migration 0025 · passe une base v1.36 en v1.37 (30/11/2026). Circuit de validation d'un document technique (N58,
--  ticket #109, P1-3, remarques T3 et T4 d’Orvaine) : vérification par le responsable technique du projet, approbation
--  par le PM ; « demande de modification » comptée comme indicateur qualité.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Une colonne nouvelle (fausse pour toutes les affectations existantes), deux fonctions remplacées, une vue nouvelle
-- (même texte que le script complet). Aucune donnée existante ne change ; les validations déjà signées restent valables.
-- =============================================================================
-- v1.37 · CIRCUIT DE VALIDATION D'UN DOCUMENT TECHNIQUE (N58 ; ticket #109, P1-3 ; remarques T3 et T4 d’Orvaine)
-- Orvaine : « l'ingénieur émet, le chef de l'ingénierie valide le calcul, puis le PM vérifie la cohérence (budget,
-- délais, transport) ; le PM ne valide pas les calculs ». Question 25 posée à Orvaine le 24/11, sans réponse le 29/11 :
-- proposition par défaut codée (un ingénieur désigné sur chaque projet, plutôt qu'un rôle à part).
--  - Cartouche « établi / vérifié / approuvé » inchangé : trois personnes distinctes, dans cet ordre (DV-05).
--  - Vérification : réservée au responsable technique du projet, un ING désigné par le PM (ou l'ADM), un seul à la
--    fois (affectation.responsable_technique). La marque ne donne aucun droit hors de son projet (moindre privilège)
--    et devient un rôle à part plus tard sans perte de données si Orvaine le demande.
--    Exception : quand le responsable technique est lui-même l'auteur de la révision, un autre ING du projet vérifie
--    (vérification par une personne autre que l'auteur, comme le niveau de contrôle DSL2 de l'annexe B de
--    l'Eurocode 0, NBN EN 1990, et la revue des documents d'ISO 9001, 7.5.2).
--  - Approbation : réservée au PM du projet (cohérence budget, délais, transport), qui ne vérifie plus les calculs.
--  - Le refus d'une étape s'appelle à l'écran « Demander une modification » (commentaire obligatoire, nouvelle
--    révision exigée : règle inchangée). Les demandes faites à la vérification ou à l'approbation sont comptées par
--    v_kpi_validation_documents (taux d'approbation au premier passage, demandes par document) ; un retrait par
--    l'auteur lui-même n'est pas une demande de modification et n'est pas compté.
-- =============================================================================

ALTER TABLE affectation ADD COLUMN responsable_technique boolean NOT NULL DEFAULT false;
ALTER TABLE affectation ADD CONSTRAINT affectation_responsable_technique_ing
  CHECK (NOT responsable_technique OR (role_code = 'ING' AND actif));
CREATE UNIQUE INDEX affectation_un_responsable_technique ON affectation (projet_id) WHERE responsable_technique;
COMMENT ON COLUMN affectation.responsable_technique IS
  'v1.37 · N58 : ING désigné par le PM pour vérifier les documents techniques du projet (un seul par projet)';

-- Affectation : la marque tombe d'elle-même quand la personne est retirée du projet ou change de rôle
CREATE OR REPLACE FUNCTION trg_affectation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE moi bigint := utilisateur_courant(); h text; np text;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.projet_id <> OLD.projet_id OR NEW.utilisateur_id <> OLD.utilisateur_id) THEN
    PERFORM refuser('affectation : projet et personne non modifiables (retirer puis affecter)');
  END IF;
  IF NOT est_auto() AND role_defaut_de(moi) IS DISTINCT FROM 'ADM' THEN
    IF NOT COALESCE(role_sur_projet(moi, NEW.projet_id) = 'PM', false) THEN
      PERFORM refuser('affectation : gérée par l''ADM ou par le PM du projet');
    END IF;
    PERFORM exiger_projet_modifiable(NEW.projet_id);
    IF NEW.utilisateur_id = moi THEN
      PERFORM refuser('affectation : un PM ne modifie pas sa propre affectation (demander à l''ADM)');
    END IF;
    IF NEW.role_code NOT IN ('ING','SAV') OR (TG_OP = 'UPDATE' AND OLD.role_code NOT IN ('ING','SAV')) THEN
      PERFORM refuser('affectation : le PM affecte des ingénieurs et des SAV ; un autre PM est affecté par l''ADM');
    END IF;
  END IF;
  IF role_defaut_de(NEW.utilisateur_id) IN ('ADM','FOU') THEN
    PERFORM refuser('ADM et fournisseurs ne sont pas affectés à un projet');
  END IF;
  -- v1.14 : le groupe SAV ne travaille pas sur un projet, il le consulte
  IF role_defaut_de(NEW.utilisateur_id) = 'SAV' AND NEW.role_code <> 'SAV' THEN
    PERFORM refuser('un compte du groupe SAV ne reçoit que le rôle SAV sur un projet (lecture seule)');
  END IF;
  -- v1.23 · E-146 : l'habilitation fixée pour la personne doit couvrir le niveau du projet
  h := habilitation_de(NEW.utilisateur_id);
  SELECT classification INTO np FROM projet WHERE projet_id = NEW.projet_id;
  IF NEW.actif AND h IS NOT NULL AND rang_niveau(h) < rang_niveau(np) THEN
    PERFORM refuser('affectation : habilitation de la personne (' || h || ') inférieure au niveau du projet (' || np || ')');
  END IF;
  -- v1.37 · N58 : responsable technique = un ING actif sur le projet ; la marque tombe au retrait ou au changement de rôle
  IF NEW.responsable_technique AND (NOT NEW.actif OR NEW.role_code <> 'ING') THEN
    IF TG_OP = 'UPDATE' AND OLD.responsable_technique THEN
      NEW.responsable_technique := false;
    ELSE
      PERFORM refuser('responsable technique : un ingénieur (ING) actif sur le projet');
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Responsable technique actif d'un projet (NULL = aucun désigné)
CREATE FUNCTION responsable_technique_de(p bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT a.utilisateur_id FROM phoenix.affectation a JOIN phoenix.utilisateur u USING (utilisateur_id)
   WHERE a.projet_id = p AND a.responsable_technique AND a.actif AND u.actif
$$;

-- Validation : auteur (ING ou PM), vérification (responsable technique), approbation (PM), trois personnes distinctes
CREATE OR REPLACE FUNCTION trg_validation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint; vig boolean; st text; prec text; rt bigint;
BEGIN
  SELECT d.projet_id, rv.en_vigueur, rv.statut_doc INTO p, vig, st
    FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = NEW.revision_id;
  PERFORM exiger_role(p, CASE NEW.etape WHEN 'AUTEUR' THEN ARRAY['ING','PM'] WHEN 'VERIFICATION' THEN ARRAY['ING']
                                        ELSE ARRAY['PM'] END,
                      'validation (' || lower(NEW.etape) || ')');
  IF NOT vig OR st = 'SUP' THEN PERFORM refuser('validation : seule la révision en vigueur se valide'); END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND decision = 'REFUSE') THEN
    PERFORM refuser('révision refusée : déposer une nouvelle révision');
  END IF;
  prec := CASE NEW.etape WHEN 'VERIFICATION' THEN 'AUTEUR' WHEN 'APPROBATION' THEN 'VERIFICATION' END;
  IF prec IS NOT NULL AND NOT EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id
                                         AND etape = prec AND decision = 'APPROUVE') THEN
    PERFORM refuser('validation : l''étape ' || prec || ' doit précéder l''étape ' || NEW.etape);
  END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND utilisateur_id = utilisateur_courant()) THEN
    PERFORM refuser('validation : trois personnes distinctes (auteur, vérificateur, approbateur)');
  END IF;
  -- v1.37 · N58 : la vérification revient au responsable technique du projet ; s'il est l'auteur, un autre ING vérifie
  IF NEW.etape = 'VERIFICATION' THEN
    rt := responsable_technique_de(p);
    IF rt IS NULL THEN
      PERFORM refuser('vérification : aucun responsable technique désigné sur ce projet (le PM le désigne dans l''équipe du projet)');
    END IF;
    IF rt <> utilisateur_courant() AND NOT EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id
                                                      AND etape = 'AUTEUR' AND utilisateur_id = rt) THEN
      PERFORM refuser('vérification : réservée au responsable technique du projet ('
                      || (SELECT trim(coalesce(prenom || ' ', '') || nom) FROM utilisateur WHERE utilisateur_id = rt) || ')');
    END IF;
  END IF;
  NEW.le := now();
  RETURN NEW;
END $$;

-- Indicateur qualité de l'ingénierie (T4), par projet : documents internes soumis au circuit, approuvés, approuvés au
-- premier passage (aucune demande de modification sur aucune révision), demandes de modification (refus à la
-- vérification ou à l'approbation). security_invoker : la vue ne compte que les documents que le lecteur peut voir.
CREATE VIEW v_kpi_validation_documents WITH (security_invoker = true) AS
WITH par_document AS (
  SELECT d.projet_id, d.document_id,
         bool_or(v.etape = 'APPROBATION' AND v.decision = 'APPROUVE') AS approuve,
         count(*) FILTER (WHERE v.decision = 'REFUSE' AND v.etape <> 'AUTEUR') AS demandes_modification
    FROM document d JOIN revision_document rv USING (document_id) JOIN validation v USING (revision_id)
   WHERE d.origine <> 'FOURNISSEUR'
   GROUP BY d.projet_id, d.document_id)
SELECT projet_id,
       count(*) AS documents_soumis,
       count(*) FILTER (WHERE approuve) AS documents_approuves,
       count(*) FILTER (WHERE approuve AND demandes_modification = 0) AS approuves_premier_passage,
       round(100.0 * count(*) FILTER (WHERE approuve AND demandes_modification = 0)
             / NULLIF(count(*) FILTER (WHERE approuve), 0), 1) AS pct_premier_passage,
       sum(demandes_modification)::bigint AS demandes_modification,
       round(sum(demandes_modification)::numeric / count(*), 2) AS demandes_par_document
  FROM par_document
 GROUP BY projet_id;
COMMENT ON VIEW v_kpi_validation_documents IS
  'v1.37 · N58, T4 : taux d''approbation au premier passage et demandes de modification par document, par projet';

REVOKE ALL ON FUNCTION responsable_technique_de(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION responsable_technique_de(bigint) TO phoenix_api, phoenix_traitement;
REVOKE ALL ON v_kpi_validation_documents FROM PUBLIC;
GRANT SELECT ON v_kpi_validation_documents TO phoenix_api, phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.37 (30/11/2026), script unique Phoenix_BDD_v1.37.sql';
