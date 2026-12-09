-- Migration 0022 · passe une base v1.33 en v1.34 (29/11/2026). Extraction des offres par l'IA, à côté de Python (N50,
--  F10) : l'IA lit, Python contrôle chaque valeur de l'IA (E-124), l'ingénieur valide toujours. Service retenu le 29/11 :
--  Azure OpenAI en zone de données UE ; essais d'abord sur un modèle ouvert en local (aucun document ne sort du poste).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Colonnes ajoutées avec leur valeur par défaut et objets nouveaux (même texte que le script complet) :
-- aucune valeur existante ne change (les extractions déjà faites restent « PYTHON »).
-- =============================================================================
-- v1.34 · EXTRACTION PAR L'IA, CONTRÔLÉE PAR PYTHON (N50, F10, E-124)
-- Une seule ligne par champ, comme avant : la valeur retenue. Sa source dit qui l'a lue (PYTHON ou IA). Une valeur
-- de l'IA porte toujours un contrôle : CONCORDANTE si Python a lu la même chose, A_VERIFIER sinon (Python en désaccord,
-- ou n'a rien trouvé, cas des scans) ; la valeur de Python est gardée à côté pour l'ingénieur, avec la phrase citée
-- par l'IA. Les écarts proposés par l'IA et son résumé sont rangés à part (analyse_ia, ecart_ia) : ils ne deviennent
-- jamais des écarts de la grille, et l'IA ne note ni ne classe (TR-26). Réservés aux internes : l'API fournisseur
-- n'a aucun droit sur ces tables. Un projet SECRET n'est jamais envoyé à l'IA : la base refuse le résultat.
-- =============================================================================
ALTER TABLE valeur_extraite
  ADD COLUMN source text NOT NULL DEFAULT 'PYTHON' CONSTRAINT valeur_extraite_source CHECK (source IN ('PYTHON','IA')),
  ADD COLUMN controle text CONSTRAINT valeur_extraite_controle CHECK (controle IN ('CONCORDANTE','A_VERIFIER')),
  ADD COLUMN valeur_python text CONSTRAINT valeur_extraite_valeur_python CHECK (length(valeur_python) <= 200),
  ADD COLUMN citation text CONSTRAINT valeur_extraite_citation CHECK (length(citation) <= 300),
  ADD CONSTRAINT valeur_extraite_ia_controlee CHECK ((source = 'IA') = (controle IS NOT NULL)),
  ADD CONSTRAINT valeur_extraite_ia_trouvee CHECK (source = 'PYTHON' OR trouve),
  ADD CONSTRAINT valeur_extraite_python_seul CHECK (source = 'IA' OR (valeur_python IS NULL AND citation IS NULL));

-- Un projet SECRET ne passe jamais par l'IA (C-05) : refus du résultat, même si le service se trompe de réglage
CREATE FUNCTION exiger_ia_autorisee(v bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT p.classification FROM projet p WHERE p.projet_id = projet_de_rfq(rfq_de_version(v))) = 'SECRET' THEN
    PERFORM refuser('IA : un projet SECRET n''est jamais envoyé à l''IA');
  END IF;
END $$;

CREATE FUNCTION trg_valeur_extraite_ia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source = 'IA' THEN
    PERFORM exiger_ia_autorisee(NEW.version_id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_ia BEFORE INSERT ON valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_valeur_extraite_ia();

CREATE TABLE analyse_ia (
  version_id  bigint PRIMARY KEY REFERENCES version_offre,
  modele      text NOT NULL CHECK (length(modele) BETWEEN 1 AND 100),
  -- LOCAL : modèle ouvert sur le poste ou le serveur d’Orvaine ; UE : Azure OpenAI, zone de données UE
  hebergement text NOT NULL CHECK (hebergement IN ('LOCAL','UE')),
  resume      text NOT NULL CHECK (length(resume) BETWEEN 1 AND 1500),
  -- TEXTE : texte des pages ; IMAGES : pages rendues en images, pour une offre scannée (aucun texte, F9)
  lecture     text NOT NULL DEFAULT 'TEXTE' CHECK (lecture IN ('TEXTE','IMAGES')),
  duree_ms    integer CHECK (duree_ms BETWEEN 0 AND 600000),   -- temps de réponse du modèle (supervision, coûts)
  analyse_le  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ecart_ia (
  version_id   bigint NOT NULL REFERENCES analyse_ia,
  numero       integer NOT NULL CHECK (numero BETWEEN 1 AND 100),
  gravite      text NOT NULL CHECK (gravite IN ('BLOQUANT','MAJEUR','MINEUR')),
  description  text NOT NULL CHECK (length(description) BETWEEN 1 AND 1000),
  exigence_rfq text CHECK (length(exigence_rfq) <= 500),
  page_offre   integer CHECK (page_offre > 0),
  PRIMARY KEY (version_id, numero)
);

-- Écrites une seule fois par le traitement, jamais modifiées ni supprimées ; RFQ ouverte ; jamais pour un projet SECRET
CREATE FUNCTION trg_analyse_ia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM refuser('analyse de l''IA : jamais modifiée ni supprimée');
  END IF;
  PERFORM exiger_rfq_ouverte(rfq_de_version(NEW.version_id));
  PERFORM exiger_ia_autorisee(NEW.version_id);
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON analyse_ia FOR EACH ROW EXECUTE FUNCTION trg_analyse_ia();
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON ecart_ia FOR EACH ROW EXECUTE FUNCTION trg_analyse_ia();

-- Indicateurs (juges business et opérations) : la valeur lue est-elle corrigée par l'ingénieur, selon qui l'a lue ?
-- Et combien de temps l'IA met-elle par offre ? Mesure directe du gain, sans saisie de plus.
CREATE VIEW v_qualite_extraction_source AS
SELECT o.rfq_id, ve.source, ve.controle,
       count(*) AS nb_valeurs,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'VALIDEE') / count(*), 1)   AS pct_valide_tel_quel,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'CORRIGEE') / count(*), 1)  AS pct_corrige,
       round(100.0 * count(*) FILTER (WHERE ve.statut = 'A_VALIDER') / count(*), 1) AS pct_a_valider
  FROM valeur_extraite ve
  JOIN version_offre v USING (version_id)
  JOIN offre o USING (offre_id)
 WHERE ve.trouve
 GROUP BY o.rfq_id, ve.source, ve.controle;
CREATE VIEW v_kpi_ia AS
SELECT a.modele, a.hebergement, a.lecture,
       count(*) AS nb_analyses,
       round(avg(a.duree_ms) / 1000.0, 1) AS duree_moyenne_s,
       round((percentile_cont(0.95) WITHIN GROUP (ORDER BY a.duree_ms) / 1000.0)::numeric, 1) AS duree_p95_s,
       count(e.numero) AS nb_ecarts_proposes,
       min(a.analyse_le) AS premiere, max(a.analyse_le) AS derniere
  FROM analyse_ia a
  LEFT JOIN ecart_ia e ON e.version_id = a.version_id
 GROUP BY a.modele, a.hebergement, a.lecture;

COMMENT ON TABLE valeur_extraite IS 'Extraction des 7 informations d''en-tête : Python seul, ou IA contrôlée par Python (v1.34) ; toujours validée par l''ING. US-11';
COMMENT ON COLUMN valeur_extraite.source IS 'Qui a lu la valeur retenue : PYTHON (règles) ou IA (v1.34)';
COMMENT ON COLUMN valeur_extraite.controle IS 'Valeur de l''IA seulement : CONCORDANTE si Python lit la même, sinon A_VERIFIER (E-124, v1.34)';
COMMENT ON TABLE analyse_ia IS 'Résumé factuel d''une version d''offre par l''IA, sans note ni classement (TR-26) ; internes seulement (v1.34)';
COMMENT ON TABLE ecart_ia IS 'Écarts à la RFQ proposés par l''IA, à examiner par l''ING ; jamais recopiés dans la grille (v1.34)';
COMMENT ON VIEW v_qualite_extraction_source IS 'Valeurs extraites validées telles quelles ou corrigées, par source (Python ou IA) et contrôle (v1.34)';
COMMENT ON VIEW v_kpi_ia IS 'Analyses de l''IA par modèle : nombre, durée moyenne et p95, écarts proposés (v1.34)';

REVOKE ALL ON FUNCTION exiger_ia_autorisee(bigint), trg_valeur_extraite_ia(), trg_analyse_ia() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION exiger_ia_autorisee(bigint), trg_valeur_extraite_ia(), trg_analyse_ia() TO phoenix_api, phoenix_traitement;
GRANT SELECT ON analyse_ia, ecart_ia TO phoenix_api, phoenix_lecture;
GRANT SELECT, INSERT ON analyse_ia, ecart_ia TO phoenix_traitement;
GRANT SELECT ON v_qualite_extraction_source, v_kpi_ia TO phoenix_api, phoenix_traitement, phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.34 (29/11/2026), script unique Phoenix_BDD_v1.34.sql';
