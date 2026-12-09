-- Migration 0024 · passe une base v1.35 en v1.36 (30/11/2026). L'IA dans le MVP1 (E-172, E-173, décisions d'Axel
--  des 29 et 30/11) : projet CONFIDENTIAL jamais envoyé à l'IA hébergée tant qu’Orvaine n'a pas répondu (Q5) ;
--  notes proposées par l'IA rangées à part de la notation (usage 3) ; explication du classement calculé (usage 4).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Objets nouveaux et deux contraintes de la file de travaux élargies (même texte que le script complet) :
-- aucune donnée existante ne change.
-- =============================================================================
-- v1.36 · IA DANS LE MVP1 (E-172, E-173) : HÉBERGEMENT SELON LA CLASSIFICATION, AIDE À LA NOTATION, TOP 3 EXPLIQUÉ
-- Décisions d'Axel des 29 et 30/11 : l'IA lit, résume et explique ; l'humain note et choisit.
--  - E-173 : un projet CONFIDENTIAL n'est jamais envoyé à l'IA hébergée hors du poste (Azure UE) tant qu’Orvaine n'a pas
--    répondu à Q5 (D-28) ; SECRET jamais, quel que soit l'hébergement (v1.34). Le service le vérifie avant l'envoi,
--    la base refuse le résultat s'il passait quand même.
--  - E-172, usage 3 : l'IA propose une note par critère noté à la main, avec sa justification. La proposition est
--    rangée à part (suggestion_note_ia) : le traitement n'a aucun droit sur la table note, seule la note de
--    l'ingénieur entre dans le score et le top 3 (E-12, TR-26 inchangés).
--  - E-172, usage 4 : l'IA rédige une explication du classement déjà calculé (texte et tableau avantages et
--    inconvénients). Elle porte l'empreinte du classement expliqué : si une note change ensuite, l'écran la dit
--    périmée. Interne seulement : aucun droit pour le portail fournisseur (E-08, E-127).
--  - Demandes par l'ING ou le PM du projet (demander_ia_rfq) : un travail de la file, traité par le service Python
--    comme les extractions ; un seul travail actif par RFQ et par type.
-- =============================================================================

-- E-173 : l'IA est-elle permise pour ce projet et cet hébergement ?
CREATE FUNCTION exiger_ia_hebergement(p_projet bigint, p_hebergement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c text := (SELECT classification FROM projet WHERE projet_id = p_projet);
BEGIN
  IF c = 'SECRET' THEN
    PERFORM refuser('IA : un projet SECRET n''est jamais envoyé à l''IA');
  END IF;
  IF c = 'CONFIDENTIAL' AND p_hebergement = 'UE' THEN
    PERFORM refuser('IA : un projet CONFIDENTIAL n''est pas envoyé à l''IA hébergée (E-173, en attente d’Orvaine, Q5)');
  END IF;
END $$;

CREATE FUNCTION trg_analyse_ia_hebergement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM exiger_ia_hebergement(projet_de_rfq(rfq_de_version(NEW.version_id)), NEW.hebergement);
  RETURN NEW;
END $$;
CREATE TRIGGER c_hebergement BEFORE INSERT ON analyse_ia FOR EACH ROW EXECUTE FUNCTION trg_analyse_ia_hebergement();

-- File de travaux : deux travaux qui portent sur une RFQ, pas sur un fichier
ALTER TABLE travail ADD COLUMN rfq_id bigint REFERENCES rfq;
ALTER TABLE travail DROP CONSTRAINT travail_type_travail_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE travail ADD CONSTRAINT travail_type_travail_check CHECK (type_travail IN
  ('ANTIVIRUS','EXTRACTION_OFFRE','IMPORT_DATASHEET','IMPORT_LISTE_COMPOSANTS','VERROUILLAGE_ARCHIVE',
   'SUGGESTION_NOTES_IA','EXPLICATION_CLASSEMENT_IA'));
ALTER TABLE travail DROP CONSTRAINT travail_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE travail ADD CONSTRAINT travail_check CHECK (
     (type_travail = 'VERROUILLAGE_ARCHIVE' AND projet_id IS NOT NULL AND fichier_id IS NULL AND rfq_id IS NULL)
  OR (type_travail IN ('SUGGESTION_NOTES_IA','EXPLICATION_CLASSEMENT_IA') AND rfq_id IS NOT NULL AND fichier_id IS NULL)
  OR (type_travail NOT IN ('VERROUILLAGE_ARCHIVE','SUGGESTION_NOTES_IA','EXPLICATION_CLASSEMENT_IA')
      AND fichier_id IS NOT NULL AND rfq_id IS NULL));
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX travail_un_seul_actif_rfq ON travail (type_travail, rfq_id)
  WHERE statut IN ('EN_ATTENTE','EN_COURS') AND rfq_id IS NOT NULL;

-- Classement notable : toutes les offres encore en lice sont notées sur tous les critères
CREATE FUNCTION empreinte_classement(p_rfq bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT md5(COALESCE(string_agg(offre_id || ':' || version_id || ':' || COALESCE(score_sur_5::text, '-') || ':'
                                 || COALESCE(rang::text, '-'), ';' ORDER BY offre_id), ''))
    FROM phoenix.v_classement WHERE rfq_id = p_rfq
$$;

-- Demande de l'ING ou du PM : SUGGESTION_NOTES_IA (usage 3) ou EXPLICATION_CLASSEMENT_IA (usage 4)
CREATE FUNCTION demander_ia_rfq(p_rfq bigint, p_type text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE p bigint := projet_de_rfq(p_rfq); avant boolean := est_auto();
BEGIN
  IF p_type NOT IN ('SUGGESTION_NOTES_IA','EXPLICATION_CLASSEMENT_IA') THEN
    PERFORM refuser('IA : demande inconnue');
  END IF;
  PERFORM exiger_role(p, ARRAY['ING','PM'], 'demande à l''IA');
  PERFORM exiger_rfq_ouverte(p_rfq);
  IF (SELECT classification FROM projet WHERE projet_id = p) = 'SECRET' THEN
    PERFORM refuser('IA : un projet SECRET n''est jamais envoyé à l''IA');
  END IF;
  IF p_type = 'EXPLICATION_CLASSEMENT_IA'
     AND NOT EXISTS (SELECT 1 FROM v_classement WHERE rfq_id = p_rfq AND rang IS NOT NULL) THEN
    PERFORM refuser('IA : aucune offre entièrement notée, rien à expliquer');
  END IF;
  IF p_type = 'SUGGESTION_NOTES_IA'
     AND NOT EXISTS (SELECT 1 FROM critere WHERE rfq_id = p_rfq AND mode_notation = 'MANUELLE') THEN
    PERFORM refuser('IA : aucun critère noté à la main');
  END IF;
  IF EXISTS (SELECT 1 FROM travail WHERE type_travail = p_type AND rfq_id = p_rfq AND statut IN ('EN_ATTENTE','EN_COURS')) THEN
    RETURN 'DEJA_DEMANDE';
  END IF;
  PERFORM auto(true);
  INSERT INTO travail (type_travail, rfq_id) VALUES (p_type, p_rfq);
  PERFORM auto(avant);
  RETURN 'DEMANDE';
END $$;

-- Usage 3 : note proposée par l'IA, jamais une note (la table note reste fermée au traitement)
CREATE TABLE suggestion_note_ia (
  version_id    bigint NOT NULL REFERENCES version_offre,
  critere_id    bigint NOT NULL REFERENCES critere,
  note_suggeree numeric(2,1) NOT NULL CHECK (note_suggeree BETWEEN 0 AND 5 AND note_suggeree * 2 = trunc(note_suggeree * 2)),
  justification text NOT NULL CHECK (length(justification) BETWEEN 1 AND 1000),
  citation      text CHECK (length(citation) <= 300),
  page_offre    integer CHECK (page_offre > 0),
  modele        text NOT NULL CHECK (length(modele) BETWEEN 1 AND 100),
  hebergement   text NOT NULL CHECK (hebergement IN ('LOCAL','UE')),
  suggere_le    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version_id, critere_id)
);

CREATE FUNCTION trg_suggestion_note_ia() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM refuser('suggestion de l''IA : jamais modifiée ni supprimée');
  END IF;
  r := rfq_de_version(NEW.version_id);
  IF r <> (SELECT rfq_id FROM critere WHERE critere_id = NEW.critere_id) THEN
    PERFORM refuser('suggestion de l''IA : critère d''une autre RFQ');
  END IF;
  IF (SELECT mode_notation FROM critere WHERE critere_id = NEW.critere_id) <> 'MANUELLE' THEN
    PERFORM refuser('suggestion de l''IA : seulement pour un critère noté à la main');
  END IF;
  PERFORM exiger_rfq_ouverte(r);
  PERFORM exiger_ia_hebergement(projet_de_rfq(r), NEW.hebergement);
  NEW.suggere_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON suggestion_note_ia
  FOR EACH ROW EXECUTE FUNCTION trg_suggestion_note_ia();

-- Usage 4 : explication du classement calculé, jamais un classement
CREATE TABLE explication_ia (
  explication_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfq_id               bigint NOT NULL REFERENCES rfq,
  empreinte_classement text NOT NULL CHECK (length(empreinte_classement) = 32),
  texte                text NOT NULL CHECK (length(texte) BETWEEN 1 AND 4000),
  -- [{"fournisseur": "...", "rang": 1, "avantages": ["..."], "inconvenients": ["..."]}, ...]
  tableau              jsonb NOT NULL CHECK (jsonb_typeof(tableau) = 'array' AND jsonb_array_length(tableau) BETWEEN 1 AND 50),
  modele               text NOT NULL CHECK (length(modele) BETWEEN 1 AND 100),
  hebergement          text NOT NULL CHECK (hebergement IN ('LOCAL','UE')),
  duree_ms             integer CHECK (duree_ms BETWEEN 0 AND 600000),
  explique_le          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX explication_ia_rfq ON explication_ia (rfq_id, explique_le DESC);

CREATE FUNCTION trg_explication_ia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM refuser('explication de l''IA : jamais modifiée ni supprimée');
  END IF;
  PERFORM exiger_rfq_ouverte(NEW.rfq_id);
  PERFORM exiger_ia_hebergement(projet_de_rfq(NEW.rfq_id), NEW.hebergement);
  -- Le classement a changé pendant que l'IA écrivait : l'explication ne correspond plus, elle n'est pas rangée
  IF NEW.empreinte_classement <> empreinte_classement(NEW.rfq_id) THEN
    PERFORM refuser('explication de l''IA : le classement a changé pendant la rédaction, à redemander');
  END IF;
  NEW.explique_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON explication_ia
  FOR EACH ROW EXECUTE FUNCTION trg_explication_ia();

-- Dernière explication de chaque RFQ, et si elle correspond encore au classement affiché
CREATE VIEW v_explication_ia AS
SELECT DISTINCT ON (e.rfq_id) e.*, (e.empreinte_classement = empreinte_classement(e.rfq_id)) AS a_jour
  FROM explication_ia e
 ORDER BY e.rfq_id, e.explique_le DESC, e.explication_id DESC;

-- Droits : lecture par l'API interne seulement (le portail fournisseur n'a aucun droit : E-08, E-127),
-- écriture par le traitement seulement. Le traitement n'a toujours aucun droit sur la table note.
REVOKE ALL ON suggestion_note_ia, explication_ia, v_explication_ia FROM PUBLIC;
GRANT SELECT ON suggestion_note_ia, explication_ia, v_explication_ia TO phoenix_api, phoenix_lecture;
GRANT SELECT, INSERT ON suggestion_note_ia, explication_ia TO phoenix_traitement;
GRANT SELECT ON v_explication_ia TO phoenix_traitement;
REVOKE ALL ON FUNCTION exiger_ia_hebergement(bigint, text), trg_analyse_ia_hebergement(), empreinte_classement(bigint),
                       demander_ia_rfq(bigint, text), trg_suggestion_note_ia(), trg_explication_ia() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION exiger_ia_hebergement(bigint, text), trg_analyse_ia_hebergement(), empreinte_classement(bigint),
                          trg_suggestion_note_ia(), trg_explication_ia() TO phoenix_api, phoenix_traitement;
GRANT EXECUTE ON FUNCTION demander_ia_rfq(bigint, text) TO phoenix_api;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.36 (30/11/2026), script unique Phoenix_BDD_v1.36.sql';
