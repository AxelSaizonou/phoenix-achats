-- Migration 0019 · passe une base v1.30 en v1.31 (24/11/2026). Remarque 7 d’Orvaine du 22/11, option A de la note
--  Phoenix_Note_Messagerie_Document (N49), choisie par Axel le 24/11, E-158 : un fil de discussion par document avec
--  le fournisseur, en étendant les commentaires de la v1.28. Chaque commentaire porte une visibilité : INTERNE (jamais
--  vu par un fournisseur) ou FOURNISSEUR (vu par ce seul fournisseur, jamais par ses concurrents).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- =============================================================================
-- v1.31 · COMMENTAIRES OUVERTS AU FOURNISSEUR (remarque 7 d’Orvaine, N49 option A, E-158) · choix d'Axel du 24/11
-- Un fournisseur commente, et répond, seulement sur une révision qu'il voit déjà dans son portail :
--  - une pièce du dossier RFQ publié d'une consultation où son compte a activé son invitation ;
--  - une révision d'un document final qu'il a déposé pour sa commande.
-- Il ne lit que les commentaires de visibilité FOURNISSEUR ouverts pour son organisation : ni les commentaires
-- internes d’Orvaine, ni ceux d'un concurrent sur la même pièce. La visibilité et le fournisseur sont fixés à
-- l'ouverture et ne changent plus (un commentaire interne ne devient jamais visible du fournisseur).
-- Côté Orvaine, l'ING et le PM ouvrent un commentaire FOURNISSEUR pour un fournisseur qui voit la révision ; le SAV
-- garde les commentaires internes. Le fournisseur ne corrige, ne valide ni ne clôt : ces suites restent à Orvaine.
-- =============================================================================
ALTER TABLE commentaire_document ADD COLUMN visibilite text NOT NULL DEFAULT 'INTERNE';
ALTER TABLE commentaire_document ADD COLUMN fournisseur_id bigint REFERENCES organisation;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE commentaire_document ADD CONSTRAINT commentaire_visibilite_valide CHECK (visibilite IN ('INTERNE','FOURNISSEUR'));
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE commentaire_document ADD CONSTRAINT commentaire_visibilite_fournisseur
  CHECK ((visibilite = 'FOURNISSEUR') = (fournisseur_id IS NOT NULL));
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX commentaire_document_fournisseur ON commentaire_document (fournisseur_id);

-- Organisation du compte connecté s'il est un fournisseur actif, sinon NULL
CREATE FUNCTION fournisseur_courant() RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT u.organisation_id FROM phoenix.utilisateur u
   WHERE u.utilisateur_id = phoenix.utilisateur_courant() AND u.role_defaut = 'FOU' AND u.actif
$$;

-- Une révision est-elle vue par ce fournisseur dans son portail ? Pièce du dossier publié d'une consultation où il est
-- invité (invitation activée), ou révision d'un document final de sa commande. Appelée par un compte fournisseur, la
-- règle se limite aux invitations de ce compte, comme les routes du portail.
CREATE FUNCTION revision_vue_par_fournisseur(p_revision bigint, p_fournisseur bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT p_fournisseur IS NOT NULL AND (
    EXISTS (SELECT 1 FROM phoenix.v_dossier_rfq_publie rd
              JOIN phoenix.rfq r ON r.rfq_id = rd.rfq_id
              JOIN phoenix.invitation i ON i.rfq_id = rd.rfq_id
             WHERE rd.revision_id = p_revision AND r.publiee_le IS NOT NULL AND r.statut <> 'BROUILLON'
               AND i.fournisseur_id = p_fournisseur AND i.statut = 'ACTIVEE'
               AND (phoenix.fournisseur_courant() IS NULL OR i.utilisateur_id = phoenix.utilisateur_courant()))
    OR EXISTS (SELECT 1 FROM phoenix.revision_document rv
                 JOIN phoenix.document d ON d.document_id = rv.document_id
                 JOIN phoenix.commande c ON c.commande_id = d.commande_id
                 JOIN phoenix.offre o ON o.offre_id = c.offre_id
                WHERE rv.revision_id = p_revision AND d.origine = 'FOURNISSEUR' AND o.fournisseur_id = p_fournisseur
                  AND (phoenix.fournisseur_courant() IS NULL
                       OR EXISTS (SELECT 1 FROM phoenix.invitation i WHERE i.rfq_id = o.rfq_id
                                   AND i.utilisateur_id = phoenix.utilisateur_courant() AND i.statut = 'ACTIVEE'))))
$$;

-- Fournisseurs à qui l'ING ou le PM peut ouvrir un commentaire sur cette révision (l'écran les propose, la base décide)
CREATE FUNCTION fournisseurs_de_revision(p_revision bigint) RETURNS TABLE (fournisseur_id bigint, nom text)
LANGUAGE sql STABLE AS $$
  SELECT o.organisation_id, o.nom FROM phoenix.organisation o
   WHERE phoenix.revision_vue_par_fournisseur(p_revision, o.organisation_id)
   ORDER BY o.nom
$$;

-- Ouverture d'un commentaire : la règle de la v1.28 pour Orvaine, plus la visibilité ; une règle propre au fournisseur
CREATE OR REPLACE FUNCTION trg_commentaire_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); fou bigint := fournisseur_courant(); doc bigint; proj bigint;
        suivi text[] := ARRAY['statut','revision_correction_id','corrige_par','corrige_le','valide_par','valide_le',
                              'motif_cloture','clos_par','clos_le'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT rv.document_id, d.projet_id INTO doc, proj
      FROM revision_document rv JOIN document d ON d.document_id = rv.document_id WHERE rv.revision_id = NEW.revision_id;
    IF NOT FOUND THEN PERFORM refuser('commentaire : révision introuvable'); END IF;
    IF fou IS NOT NULL THEN
      -- v1.31 · E-158 : le fournisseur commente une révision de son portail ; visibilité et organisation imposées
      PERFORM exiger_projet_modifiable(proj);
      IF NOT revision_vue_par_fournisseur(NEW.revision_id, fou) THEN
        PERFORM refuser('commentaire : seulement sur une pièce du dossier de votre consultation ou un document de votre commande');
      END IF;
      NEW.visibilite := 'FOURNISSEUR'; NEW.fournisseur_id := fou;
    ELSIF NEW.visibilite = 'FOURNISSEUR' THEN
      PERFORM exiger_lecture_commentaire(doc, ARRAY['ING','PM'], 'commentaire ouvert au fournisseur');
      IF NOT revision_vue_par_fournisseur(NEW.revision_id, NEW.fournisseur_id) THEN
        PERFORM refuser('commentaire ouvert au fournisseur : ce fournisseur ne voit pas cette révision (dossier publié de sa consultation ou document de sa commande)');
      END IF;
    ELSE
      PERFORM exiger_lecture_commentaire(doc, ARRAY['ING','PM','SAV'], 'commentaire sur un document');
      IF NEW.fournisseur_id IS NOT NULL THEN
        PERFORM refuser('commentaire interne : sans fournisseur (choisir la visibilité « fournisseur »)');
      END IF;
    END IF;
    NEW.document_id := doc; NEW.projet_id := proj; NEW.statut := 'OUVERT'; NEW.ouvert_le := now();
    NEW.revision_correction_id := NULL; NEW.corrige_par := NULL; NEW.corrige_le := NULL;
    NEW.valide_par := NULL; NEW.valide_le := NULL; NEW.motif_cloture := NULL; NEW.clos_par := NULL; NEW.clos_le := NULL;
    RETURN NEW;
  END IF;
  -- Texte, endroit, révision, auteur, visibilité et fournisseur ne changent jamais
  IF (to_jsonb(NEW) - suivi) <> (to_jsonb(OLD) - suivi) THEN
    PERFORM refuser('commentaire : texte, endroit commenté, révision, auteur et visibilité non modifiables (ouvrir un nouveau commentaire)');
  END IF;
  IF est_auto() THEN   -- réponse d'une autre personne que l'auteur : « répondu », posé par la base
    IF NOT (OLD.statut = 'OUVERT' AND NEW.statut = 'REPONDU' AND (to_jsonb(NEW) - 'statut') = (to_jsonb(OLD) - 'statut')) THEN
      PERFORM refuser('commentaire : changement automatique interdit');
    END IF;
    RETURN NEW;
  END IF;
  IF fou IS NOT NULL THEN
    PERFORM refuser('commentaire : la correction, la validation et la clôture sont faites par Orvaine');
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

-- Réponse : le fournisseur répond seulement dans un fil ouvert pour son organisation, sur une révision qu'il voit
-- encore ; côté Orvaine, un fil ouvert au fournisseur est tenu par l'ING et le PM
CREATE OR REPLACE FUNCTION trg_reponse_commentaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c commentaire_document%ROWTYPE; fou bigint := fournisseur_courant();
BEGIN
  SELECT * INTO c FROM commentaire_document WHERE commentaire_id = NEW.commentaire_id;
  IF NOT FOUND THEN PERFORM refuser('réponse : commentaire introuvable'); END IF;
  NEW.projet_id := c.projet_id; NEW.envoye_le := now();
  IF est_auto() THEN RETURN NEW; END IF;   -- trace écrite par la base (correction refusée)
  IF c.statut IN ('VALIDE','CLOS_SANS_SUITE') THEN
    PERFORM refuser('réponse : commentaire clos (ouvrir un nouveau commentaire)');
  END IF;
  IF fou IS NOT NULL THEN
    IF c.visibilite <> 'FOURNISSEUR' OR c.fournisseur_id IS DISTINCT FROM fou OR NOT revision_vue_par_fournisseur(c.revision_id, fou) THEN
      PERFORM refuser('réponse : commentaire introuvable');
    END IF;
    PERFORM exiger_projet_modifiable(c.projet_id);
  ELSIF c.visibilite = 'FOURNISSEUR' THEN
    PERFORM exiger_lecture_commentaire(c.document_id, ARRAY['ING','PM'], 'réponse au fournisseur');
  ELSE
    PERFORM exiger_lecture_commentaire(c.document_id, ARRAY['ING','PM','SAV'], 'réponse à un commentaire');
  END IF;
  RETURN NEW;
END $$;

-- Alertes de la cloche (v1.30) : elles vérifient que chaque destinataire lit le document, ce qui demande ses
-- habilitations, que l'API fournisseur ne lit pas (E-127). Une action du fournisseur n'envoie donc pas d'alerte :
-- elle apparaît dans « Mes tâches » de l'ING et du PM, calculées par l'API interne sous la lecture de chacun.
CREATE OR REPLACE FUNCTION trg_alerter_commentaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE equipe bigint[]; qui text;
BEGIN
  IF fournisseur_courant() IS NOT NULL THEN RETURN NULL; END IF;   -- v1.31 · E-158 : voir « Mes tâches »
  SELECT array_agg(a.utilisateur_id) INTO equipe FROM affectation a
   WHERE a.projet_id = NEW.projet_id AND a.actif AND a.role_code IN ('ING','PM');
  SELECT trim(coalesce(prenom || ' ', '') || nom) INTO qui FROM utilisateur WHERE utilisateur_id = utilisateur_courant();
  IF TG_OP = 'INSERT' THEN
    PERFORM alerter_document(equipe, 'COMMENTAIRE_OUVERT', NEW.document_id,
      'Commentaire ouvert · ' || libelle_commentaire(NEW.commentaire_id) || ' · par ' || COALESCE(qui, 'Phoenix'));
  ELSIF NEW.statut = 'CORRIGE' AND OLD.statut IS DISTINCT FROM 'CORRIGE' THEN
    -- Quatre yeux : la personne qui déclare la correction ne la valide pas, elle n'est donc pas prévenue
    PERFORM alerter_document(equipe || NEW.ouvert_par, 'CORRECTION_A_VALIDER', NEW.document_id,
      'Correction à valider · ' || libelle_commentaire(NEW.commentaire_id) || ' → rév. '
      || (SELECT indice_revision FROM revision_document WHERE revision_id = NEW.revision_correction_id)
      || ' · par ' || COALESCE(qui, 'Phoenix'));
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_alerter_reponse() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c commentaire_document%ROWTYPE; fil bigint[]; qui text;
BEGIN
  IF est_auto() THEN RETURN NULL; END IF;   -- trace écrite par la base (correction refusée) : pas d'alerte
  IF fournisseur_courant() IS NOT NULL THEN RETURN NULL; END IF;   -- v1.31 · E-158 : voir « Mes tâches »
  SELECT * INTO c FROM commentaire_document WHERE commentaire_id = NEW.commentaire_id;
  SELECT c.ouvert_par || COALESCE(array_agg(DISTINCT r.auteur_id), '{}') INTO fil
    FROM reponse_commentaire r WHERE r.commentaire_id = NEW.commentaire_id AND r.reponse_id <> NEW.reponse_id;
  SELECT trim(coalesce(prenom || ' ', '') || nom) INTO qui FROM utilisateur WHERE utilisateur_id = utilisateur_courant();
  PERFORM alerter_document(fil, 'COMMENTAIRE_REPONDU', c.document_id,
    'Réponse à un commentaire · ' || libelle_commentaire(c.commentaire_id) || ' · par ' || COALESCE(qui, 'Phoenix'));
  RETURN NULL;
END $$;

-- Ce que l'API fournisseur lit : ses commentaires seulement, sur une révision qu'il voit encore. Rien d'autre n'existe
-- pour lui, même par une requête directe.
CREATE POLICY commentaire_fournisseur ON commentaire_document TO phoenix_api_fournisseur
  USING (visibilite = 'FOURNISSEUR' AND fournisseur_id = fournisseur_courant()
         AND revision_vue_par_fournisseur(revision_id, fournisseur_id))
  WITH CHECK (visibilite = 'FOURNISSEUR' AND fournisseur_id = fournisseur_courant());
CREATE POLICY reponse_fournisseur ON reponse_commentaire TO phoenix_api_fournisseur
  USING (EXISTS (SELECT 1 FROM commentaire_document c WHERE c.commentaire_id = reponse_commentaire.commentaire_id))
  WITH CHECK (EXISTS (SELECT 1 FROM commentaire_document c WHERE c.commentaire_id = reponse_commentaire.commentaire_id));

-- Vue : la visibilité et le fournisseur en plus (colonnes ajoutées à la fin) ; CREATE OR REPLACE remplace les options
-- de la vue, d'où security_invoker reposé ici (sinon la vue lirait avec les droits de son propriétaire)
CREATE OR REPLACE VIEW v_commentaires_document WITH (security_invoker = true) AS
SELECT c.commentaire_id, c.document_id, c.projet_id, c.revision_id, rc.indice_revision AS indice_commente,
       c.page, c.section, c.texte, c.statut, c.ouvert_par, c.ouvert_le,
       c.revision_correction_id, rx.indice_revision AS indice_correction, c.corrige_par, c.corrige_le,
       c.valide_par, c.valide_le, c.motif_cloture, c.clos_par, c.clos_le,
       rv.revision_id AS revision_en_vigueur_id, rv.indice_revision AS indice_en_vigueur,
       (c.statut IN ('OUVERT','REPONDU') AND rv.revision_id IS NOT NULL AND rv.revision_id <> c.revision_id) AS a_verifier,
       (SELECT count(*) FROM reponse_commentaire r WHERE r.commentaire_id = c.commentaire_id) AS nb_reponses,
       c.visibilite, c.fournisseur_id
  FROM commentaire_document c
  JOIN revision_document rc ON rc.revision_id = c.revision_id
  LEFT JOIN revision_document rx ON rx.revision_id = c.revision_correction_id
  LEFT JOIN revision_document rv ON rv.document_id = c.document_id AND rv.en_vigueur;

COMMENT ON COLUMN commentaire_document.visibilite IS 'INTERNE : jamais vu par un fournisseur ; FOURNISSEUR : vu par le seul fournisseur fournisseur_id ; fixée à l''ouverture (E-158)';
COMMENT ON FUNCTION revision_vue_par_fournisseur(bigint, bigint) IS 'Révision vue par ce fournisseur dans son portail : dossier RFQ publié d''une consultation où il est invité, ou document final de sa commande (E-158)';
COMMENT ON FUNCTION fournisseurs_de_revision(bigint) IS 'Fournisseurs à qui un commentaire peut être ouvert sur cette révision (E-158)';

-- Droits : retirés à tous, puis aux deux API et au traitement ; l'API fournisseur écrit ses commentaires et ses
-- réponses, et la base pose « répondu » pour elle (colonne statut seulement)
REVOKE ALL ON FUNCTION fournisseur_courant(), revision_vue_par_fournisseur(bigint, bigint), fournisseurs_de_revision(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fournisseur_courant(), revision_vue_par_fournisseur(bigint, bigint), fournisseurs_de_revision(bigint)
  TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement;
-- Déclencheurs joués pour l'API fournisseur ; ni lit_document ni alerter_document (habilitations des employés)
GRANT EXECUTE ON FUNCTION trg_commentaire_document(), trg_commentaire_reouvert(), trg_reponse_commentaire(),
  trg_reponse_commentaire_suite(), trg_alerter_commentaire(), trg_alerter_reponse() TO phoenix_api_fournisseur;
GRANT SELECT, INSERT ON commentaire_document, reponse_commentaire TO phoenix_api_fournisseur;
GRANT UPDATE (statut) ON commentaire_document TO phoenix_api_fournisseur;
GRANT SELECT ON v_commentaires_document TO phoenix_api_fournisseur;
GRANT USAGE ON SEQUENCE commentaire_document_commentaire_id_seq, reponse_commentaire_reponse_id_seq TO phoenix_api_fournisseur;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.31 (24/11/2026), script unique Phoenix_BDD_v1.31.sql';
