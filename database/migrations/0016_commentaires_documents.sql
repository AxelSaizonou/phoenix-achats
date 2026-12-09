-- Migration 0016 · passe une base v1.27 en v1.28 (18/11/2026). Demande d'Axel du 18/11 (N34, R-08 étape 2, E-155) :
--  commentaires sur les documents, liés aux révisions : ouverts sur une révision et un endroit précis (page, section),
--  réponses, correction par une révision postérieure du même document, validation par une seconde personne
--  (quatre yeux) ou clôture sans suite avec motif ; héritage par les révisions suivantes (« à vérifier »).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- =============================================================================
-- v1.28 · COMMENTAIRES SUR LES DOCUMENTS, LIÉS AUX RÉVISIONS (R-08 étape 2, N34, E-155) · demande d'Axel du 18/11
-- Un commentaire est ouvert sur une révision, avec si besoin un endroit précis (page, section) ; on y répond ;
-- il est déclaré corrigé par une révision POSTÉRIEURE du même document ; une seconde personne valide la
-- correction (quatre yeux) et le commentaire est clos ; ou il est clos sans suite, avec un motif. Un commentaire
-- ouvert reste visible sur les révisions suivantes, marqué « à vérifier » (héritage). Rien ne se supprime ;
-- le texte, l'endroit commenté, la révision et l'auteur ne changent jamais ; chaque étape garde qui et quand.
-- Qui : l'ING et le PM du projet font tout ; le SAV commente et répond sur les documents qu'il lit (validés) ;
-- l'ADM rien (E-121) ; le fournisseur rien dans cette version (documents fournisseur : E-127, étape 2).
-- Un commentaire suit la lecture de son document : sécurité au niveau des lignes, comme revision_document.
-- =============================================================================
CREATE TABLE commentaire_document (
  commentaire_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id            bigint NOT NULL,
  projet_id              bigint NOT NULL,
  revision_id            bigint NOT NULL REFERENCES revision_document,     -- révision commentée
  page                   integer CHECK (page > 0),                         -- endroit précis, facultatif
  section                text CHECK (section IS NULL OR length(trim(section)) BETWEEN 1 AND 200),
  texte                  text NOT NULL CHECK (length(trim(texte)) BETWEEN 1 AND 4000),
  statut                 text NOT NULL DEFAULT 'OUVERT'
                         CHECK (statut IN ('OUVERT','REPONDU','CORRIGE','VALIDE','CLOS_SANS_SUITE')),
  ouvert_par             bigint NOT NULL REFERENCES utilisateur,
  ouvert_le              timestamptz NOT NULL DEFAULT now(),
  revision_correction_id bigint REFERENCES revision_document,             -- révision qui apporte la correction
  corrige_par            bigint REFERENCES utilisateur,
  corrige_le             timestamptz,
  valide_par             bigint REFERENCES utilisateur,
  valide_le              timestamptz,
  motif_cloture          text,
  clos_par               bigint REFERENCES utilisateur,
  clos_le                timestamptz,
  FOREIGN KEY (document_id, projet_id) REFERENCES document (document_id, projet_id),
  CONSTRAINT commentaire_correction_coherente CHECK ((statut IN ('CORRIGE','VALIDE'))
    = (revision_correction_id IS NOT NULL AND corrige_par IS NOT NULL AND corrige_le IS NOT NULL)),
  CONSTRAINT commentaire_validation_coherente CHECK ((statut = 'VALIDE') = (valide_par IS NOT NULL AND valide_le IS NOT NULL)),
  CONSTRAINT commentaire_quatre_yeux CHECK (valide_par IS NULL OR valide_par <> corrige_par),
  CONSTRAINT commentaire_cloture_motivee CHECK ((statut = 'CLOS_SANS_SUITE')
    = (motif_cloture IS NOT NULL AND clos_par IS NOT NULL AND clos_le IS NOT NULL)),
  CONSTRAINT commentaire_motif_reel CHECK (motif_cloture IS NULL OR length(trim(motif_cloture)) >= 5)
);
CREATE INDEX commentaire_document_document ON commentaire_document (document_id);
CREATE INDEX commentaire_document_revision ON commentaire_document (revision_id);
CREATE INDEX commentaire_document_correction ON commentaire_document (revision_correction_id);

CREATE TABLE reponse_commentaire (
  reponse_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  commentaire_id bigint NOT NULL REFERENCES commentaire_document,
  projet_id      bigint NOT NULL REFERENCES projet,
  texte          text NOT NULL CHECK (length(trim(texte)) BETWEEN 1 AND 4000),
  auteur_id      bigint NOT NULL REFERENCES utilisateur,
  envoye_le      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reponse_commentaire_commentaire ON reponse_commentaire (commentaire_id);

-- Contrôle commun : rôle sur le projet (projet modifiable), niveau de lecture du document (plafond du rôle et
-- habilitation, E-146), SAV limité aux documents validés. Sous le rôle de l'API, un document illisible est introuvable.
CREATE FUNCTION exiger_lecture_commentaire(p_document bigint, p_roles text[], quoi text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record; uid bigint := utilisateur_courant(); r text;
BEGIN
  SELECT projet_id, classification, statut_validation INTO d FROM document WHERE document_id = p_document;
  IF NOT FOUND THEN PERFORM refuser(quoi || ' : document introuvable'); END IF;
  PERFORM exiger_role(d.projet_id, p_roles, quoi);
  r := role_sur_projet(uid, d.projet_id);
  IF NOT COALESCE(niveau_autorise(r, 'DOCUMENT_LIRE', d.classification, uid), false) THEN
    PERFORM refuser(quoi || ' : document au-dessus de votre niveau de lecture');
  END IF;
  IF r = 'SAV' AND d.statut_validation <> 'VALIDE' THEN
    PERFORM refuser(quoi || ' : le SAV ne voit que les documents validés');
  END IF;
END $$;

CREATE FUNCTION trg_commentaire_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); doc bigint; proj bigint;
        suivi text[] := ARRAY['statut','revision_correction_id','corrige_par','corrige_le','valide_par','valide_le',
                              'motif_cloture','clos_par','clos_le'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT rv.document_id, d.projet_id INTO doc, proj
      FROM revision_document rv JOIN document d ON d.document_id = rv.document_id WHERE rv.revision_id = NEW.revision_id;
    IF NOT FOUND THEN PERFORM refuser('commentaire : révision introuvable'); END IF;
    PERFORM exiger_lecture_commentaire(doc, ARRAY['ING','PM','SAV'], 'commentaire sur un document');
    NEW.document_id := doc; NEW.projet_id := proj; NEW.statut := 'OUVERT'; NEW.ouvert_le := now();
    NEW.revision_correction_id := NULL; NEW.corrige_par := NULL; NEW.corrige_le := NULL;
    NEW.valide_par := NULL; NEW.valide_le := NULL; NEW.motif_cloture := NULL; NEW.clos_par := NULL; NEW.clos_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - suivi) <> (to_jsonb(OLD) - suivi) THEN
    PERFORM refuser('commentaire : texte, endroit commenté, révision et auteur non modifiables (ouvrir un nouveau commentaire)');
  END IF;
  IF est_auto() THEN   -- réponse d'une autre personne que l'auteur : « répondu », posé par la base
    IF NOT (OLD.statut = 'OUVERT' AND NEW.statut = 'REPONDU' AND (to_jsonb(NEW) - 'statut') = (to_jsonb(OLD) - 'statut')) THEN
      PERFORM refuser('commentaire : changement automatique interdit');
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.statut IN ('VALIDE','CLOS_SANS_SUITE') THEN
    PERFORM refuser('commentaire clos : il ne change plus, sa trace est conservée (ouvrir un nouveau commentaire)');
  END IF;
  PERFORM exiger_lecture_commentaire(OLD.document_id, ARRAY['ING','PM'], 'suite d''un commentaire');
  IF NEW.statut = 'CORRIGE' AND OLD.statut IN ('OUVERT','REPONDU') THEN
    IF NEW.revision_correction_id IS NULL THEN
      PERFORM refuser('commentaire corrigé : indiquer la révision qui apporte la correction');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM revision_document WHERE revision_id = NEW.revision_correction_id
                    AND document_id = OLD.document_id AND revision_id > OLD.revision_id) THEN
      PERFORM refuser('commentaire corrigé : la correction est une révision déposée après la révision commentée, du même document');
    END IF;
    NEW.corrige_par := uid; NEW.corrige_le := now();
    NEW.valide_par := NULL; NEW.valide_le := NULL; NEW.motif_cloture := NULL; NEW.clos_par := NULL; NEW.clos_le := NULL;
  ELSIF NEW.statut = 'VALIDE' AND OLD.statut = 'CORRIGE' THEN
    IF uid = OLD.corrige_par THEN
      PERFORM refuser('validation d''une correction : par une autre personne que celle qui l''a déclarée (quatre yeux)');
    END IF;
    IF EXISTS (SELECT 1 FROM validation WHERE revision_id = OLD.revision_correction_id AND decision = 'REFUSE') THEN
      PERFORM refuser('validation d''une correction : la révision qui corrige a été refusée');
    END IF;
    NEW.revision_correction_id := OLD.revision_correction_id; NEW.corrige_par := OLD.corrige_par; NEW.corrige_le := OLD.corrige_le;
    NEW.valide_par := uid; NEW.valide_le := now(); NEW.motif_cloture := NULL; NEW.clos_par := NULL; NEW.clos_le := NULL;
  ELSIF NEW.statut = 'CLOS_SANS_SUITE' AND OLD.statut IN ('OUVERT','REPONDU') THEN
    IF length(trim(COALESCE(NEW.motif_cloture, ''))) < 5 THEN
      PERFORM refuser('clôture sans suite : motif obligatoire (5 caractères au moins)');
    END IF;
    NEW.motif_cloture := trim(NEW.motif_cloture); NEW.clos_par := uid; NEW.clos_le := now();
    NEW.revision_correction_id := NULL; NEW.corrige_par := NULL; NEW.corrige_le := NULL; NEW.valide_par := NULL; NEW.valide_le := NULL;
  ELSIF NEW.statut = 'OUVERT' AND OLD.statut = 'CORRIGE' THEN   -- correction refusée : retour à « ouvert », motif écrit au fil
    PERFORM exiger_motif('correction refusée');
    NEW.revision_correction_id := NULL; NEW.corrige_par := NULL; NEW.corrige_le := NULL;
    NEW.valide_par := NULL; NEW.valide_le := NULL; NEW.motif_cloture := NULL; NEW.clos_par := NULL; NEW.clos_le := NULL;
  ELSE
    PERFORM refuser('commentaire : transition interdite ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('ouvert_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_commentaire_document();

-- Correction refusée : la base écrit le motif dans le fil, avec la révision refusée (la trace reste visible de tous)
CREATE FUNCTION trg_commentaire_reouvert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto();
BEGIN
  IF OLD.statut = 'CORRIGE' AND NEW.statut = 'OUVERT' THEN
    PERFORM auto(true);
    INSERT INTO reponse_commentaire (commentaire_id, projet_id, texte, auteur_id)
    VALUES (NEW.commentaire_id, NEW.projet_id,
            'Correction par la révision ' || (SELECT indice_revision FROM revision_document WHERE revision_id = OLD.revision_correction_id)
            || ' refusée : ' || left(trim(current_setting('phoenix.motif', true)), 500), 0);
    PERFORM auto(avant);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER c_suite AFTER UPDATE ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_commentaire_reouvert();

CREATE FUNCTION trg_reponse_commentaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c commentaire_document%ROWTYPE;
BEGIN
  SELECT * INTO c FROM commentaire_document WHERE commentaire_id = NEW.commentaire_id;
  IF NOT FOUND THEN PERFORM refuser('réponse : commentaire introuvable'); END IF;
  NEW.projet_id := c.projet_id; NEW.envoye_le := now();
  IF est_auto() THEN RETURN NEW; END IF;   -- trace écrite par la base (correction refusée)
  IF c.statut IN ('VALIDE','CLOS_SANS_SUITE') THEN
    PERFORM refuser('réponse : commentaire clos (ouvrir un nouveau commentaire)');
  END IF;
  PERFORM exiger_lecture_commentaire(c.document_id, ARRAY['ING','PM','SAV'], 'réponse à un commentaire');
  RETURN NEW;
END $$;
-- Une réponse d'une autre personne que l'auteur fait passer le commentaire de « ouvert » à « répondu »
CREATE FUNCTION trg_reponse_commentaire_suite() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto();
BEGIN
  IF NOT avant AND EXISTS (SELECT 1 FROM commentaire_document WHERE commentaire_id = NEW.commentaire_id
                            AND statut = 'OUVERT' AND ouvert_par <> NEW.auteur_id) THEN
    PERFORM auto(true);
    UPDATE commentaire_document SET statut = 'REPONDU' WHERE commentaire_id = NEW.commentaire_id;
    PERFORM auto(avant);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_auteur('auteur_id');
CREATE TRIGGER b_regle  BEFORE INSERT ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_reponse_commentaire();
CREATE TRIGGER c_suite  AFTER INSERT ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_reponse_commentaire_suite();

-- Rien ne se supprime ; une réponse ne se modifie pas ; chaque écriture est journalisée
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();
CREATE TRIGGER z_fige BEFORE UPDATE OR DELETE ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_journaliser('commentaire_id');
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_journaliser('commentaire_id');

-- Héritage : chaque commentaire avec sa révision commentée, la révision en vigueur du document et l'indicateur
-- « à vérifier » (commentaire encore ouvert alors qu'une révision plus récente est en vigueur)
CREATE VIEW v_commentaires_document AS
SELECT c.commentaire_id, c.document_id, c.projet_id, c.revision_id, rc.indice_revision AS indice_commente,
       c.page, c.section, c.texte, c.statut, c.ouvert_par, c.ouvert_le,
       c.revision_correction_id, rx.indice_revision AS indice_correction, c.corrige_par, c.corrige_le,
       c.valide_par, c.valide_le, c.motif_cloture, c.clos_par, c.clos_le,
       rv.revision_id AS revision_en_vigueur_id, rv.indice_revision AS indice_en_vigueur,
       (c.statut IN ('OUVERT','REPONDU') AND rv.revision_id IS NOT NULL AND rv.revision_id <> c.revision_id) AS a_verifier,
       (SELECT count(*) FROM reponse_commentaire r WHERE r.commentaire_id = c.commentaire_id) AS nb_reponses
  FROM commentaire_document c
  JOIN revision_document rc ON rc.revision_id = c.revision_id
  LEFT JOIN revision_document rx ON rx.revision_id = c.revision_correction_id
  LEFT JOIN revision_document rv ON rv.document_id = c.document_id AND rv.en_vigueur;
ALTER VIEW v_commentaires_document SET (security_invoker = true);

-- Un commentaire et ses réponses suivent la lecture du document (la sous-requête est filtrée par la règle du document)
ALTER TABLE commentaire_document ENABLE ROW LEVEL SECURITY;
ALTER TABLE reponse_commentaire ENABLE ROW LEVEL SECURITY;
CREATE POLICY commentaire_confidentialite ON commentaire_document TO phoenix_api
  USING (EXISTS (SELECT 1 FROM document d WHERE d.document_id = commentaire_document.document_id))
  WITH CHECK (EXISTS (SELECT 1 FROM document d WHERE d.document_id = commentaire_document.document_id));
CREATE POLICY commentaire_autres_roles ON commentaire_document TO phoenix_traitement, phoenix_lecture
  USING (true) WITH CHECK (true);
CREATE POLICY reponse_confidentialite ON reponse_commentaire TO phoenix_api
  USING (EXISTS (SELECT 1 FROM commentaire_document c WHERE c.commentaire_id = reponse_commentaire.commentaire_id))
  WITH CHECK (EXISTS (SELECT 1 FROM commentaire_document c WHERE c.commentaire_id = reponse_commentaire.commentaire_id));
CREATE POLICY reponse_autres_roles ON reponse_commentaire TO phoenix_traitement, phoenix_lecture
  USING (true) WITH CHECK (true);

COMMENT ON TABLE commentaire_document IS 'Commentaire sur une révision de document (page, section) : ouvert, répondu, corrigé par une révision postérieure, validé par une seconde personne, ou clos sans suite avec motif ; jamais supprimé (R-08, E-155)';
COMMENT ON TABLE reponse_commentaire IS 'Fil de réponses d''un commentaire de document, non modifiable ; la base y écrit le motif d''une correction refusée (R-08, E-155)';
COMMENT ON VIEW v_commentaires_document IS 'Commentaires avec révision commentée, révision en vigueur et indicateur « à vérifier » (héritage d''une révision à la suivante, E-155)';

REVOKE ALL ON FUNCTION exiger_lecture_commentaire(bigint, text[], text), trg_commentaire_document(), trg_commentaire_reouvert(),
  trg_reponse_commentaire(), trg_reponse_commentaire_suite() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION exiger_lecture_commentaire(bigint, text[], text), trg_commentaire_document(), trg_commentaire_reouvert(),
  trg_reponse_commentaire(), trg_reponse_commentaire_suite() TO phoenix_api, phoenix_traitement;
GRANT SELECT, INSERT, UPDATE ON commentaire_document TO phoenix_api;
GRANT SELECT, INSERT ON reponse_commentaire TO phoenix_api;
GRANT SELECT ON v_commentaires_document TO phoenix_api;
GRANT SELECT ON commentaire_document, reponse_commentaire, v_commentaires_document TO phoenix_traitement, phoenix_lecture;
GRANT USAGE ON SEQUENCE commentaire_document_commentaire_id_seq, reponse_commentaire_reponse_id_seq TO phoenix_api;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.28 (18/11/2026), script unique Phoenix_BDD_v1.28.sql';
