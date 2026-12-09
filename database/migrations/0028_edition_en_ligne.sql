-- Migration 0028 · passe une base v1.39 en v1.40 (04/12/2026). Modifier Word et Excel dans Phoenix (R-07, E-182,
--  décisions d'Axel des 02 et 03/12) : sessions d'édition en ligne dans l'éditeur intégré (OnlyOffice), à plusieurs ;
--  une session ouverte par document, figée en nouvelle révision ou abandonnée.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Une table nouvelle (vide), quatre fonctions et trois déclencheurs nouveaux (même texte que le script complet).
-- Aucune donnée existante ne change.
-- =============================================================================
-- v1.40 · MODIFIER WORD ET EXCEL DANS PHOENIX (R-07, E-182 ; décision d'Axel du 02/12)
--  - Une session d'édition part de la révision en vigueur d'un document de travail interne (origine INTERNE,
--    CLIENT ou EPC ; jamais FOURNISSEUR : une offre ou un document final prouve un engagement), d'un fichier
--    Word (.docx) ou Excel (.xlsx) déclaré sain par l'antivirus. Un PDF ou un dessin ne se modifie pas en ligne.
--  - L'éditeur est choisi par la base : INTEGRE (OnlyOffice Docs hébergé par Phoenix) quelle que soit la
--    classification ; le fichier ne sort jamais de Phoenix et plusieurs personnes le modifient ensemble. SharePoint,
--    prévu jusqu'à CONFIDENTIAL, est abandonné (décision d'Axel du 03/12 : il attendait le consentement d’Orvaine).
--  - Ouvrir, figer ou abandonner : ING ou PM affecté au projet, avec le droit de dépôt au niveau du document
--    (plafond du rôle et habilitation de la personne, E-146, E-181), sur un projet modifiable.
--  - Une seule session ouverte par document. Tant qu'elle l'est, aucune révision n'est déposée à côté et la
--    classification du document ne change pas.
--  - Figer : la révision produite par l'éditeur, déposée dans la même transaction (phoenix.session_edition),
--    devient la révision en vigueur et suit le circuit de validation habituel. Abandonner : rien n'est déposé ;
--    une autre personne que celle qui a ouvert la session donne un motif.
--  - Rien ne se supprime ; chaque écriture est journalisée.
-- =============================================================================
CREATE TABLE session_edition (
  session_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id        bigint NOT NULL REFERENCES document,
  projet_id          bigint NOT NULL REFERENCES projet,
  revision_source_id bigint NOT NULL REFERENCES revision_document,
  editeur            text NOT NULL CHECK (editeur IN ('INTEGRE')),
  reference_externe  text CHECK (length(reference_externe) BETWEEN 1 AND 500),
  statut             text NOT NULL DEFAULT 'OUVERTE' CHECK (statut IN ('OUVERTE','FIGEE','ABANDONNEE')),
  ouverte_par        bigint NOT NULL REFERENCES utilisateur,
  ouverte_le         timestamptz NOT NULL DEFAULT now(),
  fermee_par         bigint REFERENCES utilisateur,
  fermee_le          timestamptz,
  motif_abandon      text,
  revision_creee_id  bigint UNIQUE REFERENCES revision_document,
  CHECK ((statut = 'OUVERTE') = (fermee_le IS NULL)),
  CHECK ((statut = 'OUVERTE') = (fermee_par IS NULL)),
  CHECK ((statut = 'FIGEE') = (revision_creee_id IS NOT NULL))
);
CREATE UNIQUE INDEX session_edition_une_ouverte ON session_edition (document_id) WHERE statut = 'OUVERTE';
CREATE INDEX session_edition_document ON session_edition (document_id);
CREATE INDEX session_edition_projet ON session_edition (projet_id);
CREATE INDEX session_edition_source ON session_edition (revision_source_id);

-- Contrôle commun : ING ou PM du projet (projet modifiable), droit de dépôt au niveau du document (plafond du rôle
-- et habilitation). Sous le rôle de l'API, un document illisible est introuvable.
CREATE FUNCTION exiger_edition_document(p_document bigint, quoi text) RETURNS document LANGUAGE plpgsql AS $$
DECLARE d document%ROWTYPE; uid bigint := utilisateur_courant();
BEGIN
  SELECT * INTO d FROM document WHERE document_id = p_document;
  IF NOT FOUND THEN PERFORM refuser(quoi || ' : document introuvable'); END IF;
  PERFORM exiger_role(d.projet_id, ARRAY['ING','PM'], quoi);
  IF NOT COALESCE(niveau_autorise(role_sur_projet(uid, d.projet_id), 'DOCUMENT_DEPOSER', d.classification, uid), false) THEN
    PERFORM refuser(quoi || ' : document au-dessus de votre niveau (droit de dépôt et habilitation)');
  END IF;
  RETURN d;
END $$;

CREATE FUNCTION trg_session_edition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d document%ROWTYPE; src record; uid bigint := utilisateur_courant();
        suivi text[] := ARRAY['statut','fermee_par','fermee_le','motif_abandon','revision_creee_id','reference_externe'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT rv.document_id, rv.en_vigueur, f.type_mime, f.statut_antivirus INTO src
      FROM revision_document rv JOIN fichier f ON f.fichier_id = rv.fichier_id WHERE rv.revision_id = NEW.revision_source_id;
    IF NOT FOUND THEN PERFORM refuser('édition en ligne : révision introuvable'); END IF;
    d := exiger_edition_document(src.document_id, 'édition en ligne');
    IF d.origine = 'FOURNISSEUR' THEN
      PERFORM refuser('édition en ligne : un document du fournisseur ne se modifie jamais (il prouve son engagement)');
    END IF;
    IF NOT src.en_vigueur THEN
      PERFORM refuser('édition en ligne : elle part de la révision en vigueur du document');
    END IF;
    IF src.type_mime NOT IN ('application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                             'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') THEN
      PERFORM refuser('édition en ligne : Word (.docx) ou Excel (.xlsx) seulement ; un PDF ou un dessin ne se modifie pas en ligne');
    END IF;
    IF src.statut_antivirus <> 'SAIN' THEN
      PERFORM refuser('édition en ligne : fichier pas encore déclaré sain par l''antivirus');
    END IF;
    NEW.document_id := d.document_id; NEW.projet_id := d.projet_id;
    NEW.editeur := 'INTEGRE'; -- quel que soit l'éditeur demandé (SharePoint abandonné le 03/12)
    NEW.statut := 'OUVERTE'; NEW.ouverte_le := now();
    NEW.fermee_par := NULL; NEW.fermee_le := NULL; NEW.motif_abandon := NULL; NEW.revision_creee_id := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - suivi) <> (to_jsonb(OLD) - suivi) THEN
    PERFORM refuser('session d''édition : document, révision de départ, éditeur et auteur non modifiables');
  END IF;
  IF OLD.statut <> 'OUVERTE' THEN
    PERFORM refuser('session d''édition close : elle ne change plus, sa trace est conservée');
  END IF;
  PERFORM exiger_edition_document(OLD.document_id, 'session d''édition');
  IF NEW.reference_externe IS DISTINCT FROM OLD.reference_externe AND OLD.reference_externe IS NOT NULL THEN
    PERFORM refuser('session d''édition : la référence de l''éditeur est posée une seule fois');
  END IF;
  IF NEW.statut = 'OUVERTE' THEN
    NEW.fermee_par := NULL; NEW.fermee_le := NULL; NEW.motif_abandon := NULL; NEW.revision_creee_id := NULL;
  ELSIF NEW.statut = 'FIGEE' THEN
    IF NOT EXISTS (SELECT 1 FROM revision_document WHERE revision_id = NEW.revision_creee_id
                    AND document_id = OLD.document_id AND en_vigueur AND revision_id > OLD.revision_source_id) THEN
      PERFORM refuser('figer : la révision produite est la révision en vigueur du même document, déposée pendant la session');
    END IF;
    NEW.fermee_par := uid; NEW.fermee_le := now(); NEW.motif_abandon := NULL;
  ELSIF NEW.statut = 'ABANDONNEE' THEN
    IF uid <> OLD.ouverte_par THEN
      NEW.motif_abandon := exiger_motif('abandon d''une session d''édition ouverte par une autre personne');
    ELSE
      NEW.motif_abandon := NULLIF(left(trim(COALESCE(current_setting('phoenix.motif', true), '')), 500), '');
    END IF;
    NEW.fermee_par := uid; NEW.fermee_le := now(); NEW.revision_creee_id := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON session_edition FOR EACH ROW EXECUTE FUNCTION trg_auteur('ouverte_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE ON session_edition FOR EACH ROW EXECUTE FUNCTION trg_session_edition();
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON session_edition FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON session_edition FOR EACH ROW EXECUTE FUNCTION trg_journaliser('session_id');

-- Pendant une session ouverte : pas de révision déposée à côté (sauf celle que la session fige), pas de changement
-- de classification (le niveau qui s'applique aux personnes de la session ne change pas en cours de route).
CREATE FUNCTION trg_revision_session_edition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s session_edition%ROWTYPE;
BEGIN
  SELECT * INTO s FROM session_edition WHERE document_id = NEW.document_id AND statut = 'OUVERTE';
  IF FOUND AND COALESCE(NULLIF(current_setting('phoenix.session_edition', true), ''), '0')::bigint <> s.session_id THEN
    PERFORM refuser('révision : le document est en cours de modification en ligne ; figer ou abandonner la session d''abord');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_session_edition BEFORE INSERT ON revision_document FOR EACH ROW EXECUTE FUNCTION trg_revision_session_edition();

CREATE FUNCTION trg_document_session_edition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.classification <> OLD.classification
     AND EXISTS (SELECT 1 FROM session_edition WHERE document_id = NEW.document_id AND statut = 'OUVERTE') THEN
    PERFORM refuser('document : classification figée pendant une modification en ligne ; figer ou abandonner la session d''abord');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER c_session_edition BEFORE UPDATE ON document FOR EACH ROW EXECUTE FUNCTION trg_document_session_edition();

-- Une session suit la lecture du document (la sous-requête est filtrée par la règle du document)
ALTER TABLE session_edition ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_edition_confidentialite ON session_edition TO phoenix_api
  USING (EXISTS (SELECT 1 FROM document d WHERE d.document_id = session_edition.document_id))
  WITH CHECK (EXISTS (SELECT 1 FROM document d WHERE d.document_id = session_edition.document_id));
CREATE POLICY session_edition_autres_roles ON session_edition TO phoenix_traitement, phoenix_lecture
  USING (true) WITH CHECK (true);
-- L'API fournisseur ne voit aucune session (les contrôles des révisions et des documents la lisent sous son rôle)
CREATE POLICY session_edition_fournisseur ON session_edition TO phoenix_api_fournisseur USING (false);

COMMENT ON TABLE session_edition IS 'Modification en ligne d''un document Word ou Excel de travail interne, à plusieurs, dans l''éditeur intégré (OnlyOffice) ; une session ouverte par document, figée en nouvelle révision ou abandonnée ; jamais supprimée (R-07, E-182)';
COMMENT ON COLUMN session_edition.editeur IS 'Choisi par la base : INTEGRE (OnlyOffice hébergé par Phoenix), SharePoint abandonné le 03/12 (E-182)';
COMMENT ON COLUMN session_edition.reference_externe IS 'Clé du document dans l''éditeur intégré, posée une seule fois par l''API';

REVOKE ALL ON FUNCTION exiger_edition_document(bigint, text), trg_session_edition(), trg_revision_session_edition(),
  trg_document_session_edition() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION exiger_edition_document(bigint, text), trg_session_edition(), trg_revision_session_edition(),
  trg_document_session_edition() TO phoenix_api, phoenix_traitement, phoenix_api_fournisseur;
GRANT SELECT, INSERT, UPDATE ON session_edition TO phoenix_api;
GRANT SELECT ON session_edition TO phoenix_traitement, phoenix_lecture, phoenix_api_fournisseur;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.40 (04/12/2026), script unique Phoenix_BDD_v1.40.sql';
