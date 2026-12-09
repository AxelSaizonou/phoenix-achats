-- Migration 0015 · passe une base v1.26 en v1.27 (19/11/2026). Demande d'Axel du 18/11 (E-154, R-08 étape 1) :
--  un message peut citer une révision de document déjà dans Phoenix, avec une page et une section ;
--  la base décide de ce qui est citable : interne = documents lisibles du projet, général et privé = dossier RFQ publié.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- =============================================================================
-- v1.27 · DOCUMENTS CITÉS DANS LA MESSAGERIE (R-08 étape 1, N33) · demande d'Axel du 18/11, E-154
-- Un message peut citer une révision de document déjà dans Phoenix (en plus d'une pièce jointe venue du PC),
-- avec une page et un libellé de section facultatifs. La base décide de ce qui peut être cité (R-DEV-06) :
--  - canal INTERNE : toute révision d'un document du projet de la RFQ que l'ING ou le PM peut lire
--    (plafond du rôle et habilitation, comme la sécurité au niveau des lignes des documents) ;
--  - canaux GENERAL et PRIVE, lus par le fournisseur : uniquement une révision du dossier RFQ publié de cette
--    consultation (E-08, E-127) ; une grille, une note ou un document interne est refusé.
-- Une citation, comme le message, ne se modifie ni ne se supprime.
-- =============================================================================
CREATE TABLE citation_document (
  citation_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id  bigint NOT NULL REFERENCES message,
  revision_id bigint NOT NULL REFERENCES revision_document,
  page        bigint CHECK (page BETWEEN 1 AND 100000),
  section     text CHECK (section IS NULL OR length(trim(section)) BETWEEN 1 AND 200),
  cite_par    bigint NOT NULL REFERENCES utilisateur,
  cite_le     timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (message_id, revision_id, page, section)
);
CREATE INDEX citation_document_revision_id_idx ON citation_document (revision_id);  -- messages qui citent une révision

-- Révisions citables dans un fil, pour le compte connecté. Seule source de la règle : l'écran les propose, le
-- déclencheur refuse tout le reste. Fonction exécutée avec les droits de l'appelant : sous le rôle de l'API, la
-- sécurité au niveau des lignes des documents s'applique en plus.
CREATE FUNCTION revisions_citables(p_rfq bigint, p_canal text)
RETURNS TABLE (revision_id bigint, document_id bigint, reference text, titre text, indice_revision text,
               en_vigueur boolean, nom_origine text, type_mime text, statut_antivirus text, dans_dossier boolean)
LANGUAGE sql STABLE AS $$
  SELECT rv.revision_id, d.document_id, d.reference, d.titre, rv.indice_revision, rv.en_vigueur,
         f.nom_origine, f.type_mime, f.statut_antivirus,
         EXISTS (SELECT 1 FROM phoenix.v_dossier_rfq_publie rd WHERE rd.rfq_id = p_rfq AND rd.revision_id = rv.revision_id)
    FROM phoenix.rfq r
    JOIN phoenix.package pk ON pk.package_id = r.package_id
    JOIN phoenix.document d ON d.projet_id = pk.projet_id
    JOIN phoenix.revision_document rv ON rv.document_id = d.document_id
    JOIN phoenix.fichier f ON f.fichier_id = rv.fichier_id
   WHERE r.rfq_id = p_rfq
     AND f.statut_antivirus <> 'REJETE'
     AND CASE
           WHEN p_canal = 'INTERNE' THEN
             COALESCE(phoenix.role_sur_projet(phoenix.utilisateur_courant(), d.projet_id) IN ('ING','PM'), false)
             AND phoenix.document_lisible(d.projet_id, d.classification)
           WHEN p_canal IN ('GENERAL','PRIVE') THEN
             r.publiee_le IS NOT NULL
             AND EXISTS (SELECT 1 FROM phoenix.v_dossier_rfq_publie rd WHERE rd.rfq_id = p_rfq AND rd.revision_id = rv.revision_id)
             AND (COALESCE(phoenix.role_sur_projet(phoenix.utilisateur_courant(), d.projet_id) IN ('ING','PM'), false)
                  OR phoenix.est_fournisseur_invite(p_rfq, (SELECT u.organisation_id FROM phoenix.utilisateur u
                                                             WHERE u.utilisateur_id = phoenix.utilisateur_courant())))
           ELSE false
         END
   ORDER BY d.reference, rv.deposee_le DESC
$$;

CREATE FUNCTION trg_citation_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m message%ROWTYPE;
BEGIN
  SELECT * INTO m FROM message WHERE message_id = NEW.message_id;
  IF m.auteur_id IS DISTINCT FROM utilisateur_courant() THEN
    PERFORM refuser('citation : ajoutée par l''auteur du message uniquement');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM revisions_citables(m.rfq_id, m.canal) c WHERE c.revision_id = NEW.revision_id) THEN
    IF m.canal = 'INTERNE' THEN
      PERFORM refuser('citation : document hors du projet de la consultation ou au-dessus de votre niveau de lecture');
    ELSE
      PERFORM refuser('citation : dans un canal lu par le fournisseur, seul le dossier RFQ publié de cette consultation se cite');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON citation_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('cite_par');
CREATE TRIGGER b_regle  BEFORE INSERT ON citation_document FOR EACH ROW EXECUTE FUNCTION trg_citation_document();
CREATE TRIGGER z_fige   BEFORE UPDATE OR DELETE ON citation_document FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON citation_document FOR EACH ROW EXECUTE FUNCTION trg_journaliser('citation_id');

-- Une citation suit la lecture du document cité (même règle que revision_document, E-146) : sous le rôle de l'API,
-- la citation d'un document au-dessus du niveau d'une personne n'existe pas pour elle.
ALTER TABLE citation_document ENABLE ROW LEVEL SECURITY;
CREATE POLICY citation_confidentialite ON citation_document TO phoenix_api
  USING (EXISTS (SELECT 1 FROM revision_document rv WHERE rv.revision_id = citation_document.revision_id))
  WITH CHECK (EXISTS (SELECT 1 FROM revision_document rv WHERE rv.revision_id = citation_document.revision_id));
CREATE POLICY citation_autres_roles ON citation_document TO phoenix_traitement, phoenix_api_fournisseur, phoenix_lecture
  USING (true) WITH CHECK (true);

REVOKE ALL ON FUNCTION revisions_citables(bigint, text), trg_citation_document() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION revisions_citables(bigint, text), trg_citation_document() TO phoenix_api, phoenix_api_fournisseur;
GRANT EXECUTE ON FUNCTION revisions_citables(bigint, text) TO phoenix_traitement;
GRANT SELECT, INSERT ON citation_document TO phoenix_api, phoenix_api_fournisseur;
GRANT SELECT ON citation_document TO phoenix_traitement, phoenix_lecture;
GRANT USAGE ON SEQUENCE citation_document_citation_id_seq TO phoenix_api, phoenix_api_fournisseur;
COMMENT ON TABLE citation_document IS 'Révision de document citée dans un message, avec page et section facultatives ; non modifiable (R-08, E-154)';
COMMENT ON FUNCTION revisions_citables(bigint, text) IS 'Révisions citables dans un fil pour le compte connecté : interne = documents lisibles du projet ; général et privé = dossier RFQ publié (E-154)';

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.27 (19/11/2026), script unique Phoenix_BDD_v1.27.sql';
