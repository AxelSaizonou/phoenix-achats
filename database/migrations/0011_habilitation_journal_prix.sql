-- Migration 0011 · passe une base v1.22 en v1.23 (17/11/2026).
-- Décisions d'Axel du 17/11 après la réunion Orvaine du 16/11 (docs/reunions/Phoenix_Reunion_Orvaine_16-11_v1.0.md) :
--  E-145 : prix normalisé saisi par le PM, lu par l'ING (remplace E-41) ;
--  E-146 : habilitation par personne, fixée par l'ADM ; niveau d'un document qui ne baisse jamais ;
--  E-147 : journal métier et technique (catégorie par type d'action), lecture par l'ING, annotations de l'ADM ;
--  E-144 : anonymisation seulement à la fin de la conservation (25 ans après la clôture) ou sur décision du DPO, motif obligatoire ;
--  E-125 : la référence d'un document est toujours attribuée par la base.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Fonctions modifiées (même texte que le script complet)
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
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION trg_prix_normalise() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  -- v1.23 · E-145 (remplace E-41) : saisi par le PM, qui gère le commercial ; l'ING le lit
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['PM'], 'prix normalisé');
  NEW.saisi_le := now();
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION trg_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fou bigint; r bigint; uid bigint := utilisateur_courant();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origine = 'FOURNISSEUR' THEN
      PERFORM exiger_projet_modifiable(NEW.projet_id);
      SELECT o.fournisseur_id, o.rfq_id INTO fou, r FROM commande c JOIN offre o USING (offre_id) WHERE c.commande_id = NEW.commande_id;
      IF NOT (est_fournisseur_invite(r, fou)
              OR COALESCE(role_sur_projet(uid, NEW.projet_id) IN ('ING','PM'), false)) THEN
        PERFORM refuser('documents finaux : réservé au fournisseur de cette commande');
      END IF;
      NEW.statut_validation := 'A_VERIFIER'; NEW.valide_par := NULL; NEW.valide_le := NULL;
    ELSE
      PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'document');
      -- v1.23 · E-146 : un document ne dépasse pas l'habilitation de la personne qui le dépose
      PERFORM exiger_niveau_habilite(NEW.classification, 'document');
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['titre','classification','statut_validation','motif_refus','valide_par','valide_le','reference_norm'])
     <> (to_jsonb(OLD) - ARRAY['titre','classification','statut_validation','motif_refus','valide_par','valide_le','reference_norm']) THEN
    PERFORM refuser('document : identité non modifiable (référence, famille, rattachement)');
  END IF;
  PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'document');
  -- v1.23 · E-146 : le niveau d'un document ne fait que monter, jamais au-dessus de l'habilitation de qui le change
  IF NEW.classification <> OLD.classification THEN
    IF rang_niveau(NEW.classification) < rang_niveau(OLD.classification) THEN
      PERFORM refuser('document : le niveau de confidentialité ne baisse jamais (' || OLD.classification || ' vers ' || NEW.classification || ')');
    END IF;
    PERFORM exiger_niveau_habilite(NEW.classification, 'document');
  END IF;
  IF NEW.statut_validation <> OLD.statut_validation THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING'], 'validation d''un document final');
    NEW.valide_par := uid; NEW.valide_le := now();
  ELSE
    NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION trg_identifiant_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cp text; ck text; portee text; ch integer;
BEGIN
  -- v1.23 · E-125 : toujours attribuée par la base ; une valeur envoyée est remplacée
  -- (une ancienne référence se garde dans reference_externe, type HISTORIQUE)
  IF TG_OP = 'INSERT' THEN
    SELECT code_projet INTO cp FROM projet WHERE projet_id = NEW.projet_id;
    ck := COALESCE((SELECT code_package FROM package WHERE package_id = NEW.package_id), 'GEN');
    portee := 'DOCUMENT:' || NEW.projet_id || ':' || COALESCE(NEW.package_id::text, 'GEN');
    ch := chiffres_reference('REF_CHIFFRES_DOCUMENT', 3);
    LOOP
      NEW.reference := cp || '-' || ck || '-' || numero_formate(prochain_numero(portee), ch) || '-' || NEW.famille;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM document WHERE projet_id = NEW.projet_id AND reference = NEW.reference);
    END LOOP;
  END IF;
  RETURN NEW;                                      -- modification refusée par trg_document
END $$;

-- Matrice des droits : la table est protégée contre la suppression ; la garde est levée le temps du retrait
INSERT INTO permission (role_code, action, niveau_max) VALUES
  ('ING','JOURNAL_CONSULTER',NULL), ('ADM','JOURNAL_ANNOTER',NULL), ('PM','PRIX_NORMALISE','CONFIDENTIAL');
ALTER TABLE permission DISABLE TRIGGER z_non_supprimable;
DELETE FROM permission WHERE (role_code, action) = ('ING','PRIX_NORMALISE');
ALTER TABLE permission ENABLE TRIGGER z_non_supprimable;
COMMENT ON TABLE prix_normalise     IS 'Prix normalisé par version d''offre, saisi par le PM avec justification (D1, E-145), lu par l''ING';

-- L'ancienne signature (sans cause ni motif) disparaît : seule l'API interne l'appelait, mise à jour dans la même version
-- squawk-ignore ban-drop-function
DROP FUNCTION anonymiser_utilisateur(bigint);

-- v1.23 · Décisions du 17/11 après la réunion Orvaine du 16/11 (migration 0011)

-- Rang d'un niveau de classification (Public 1 … Secret 4)
CREATE FUNCTION rang_niveau(n text) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT rang FROM phoenix.niveau_classification WHERE code = n
$$;

-- E-146 · Habilitation par personne : niveau maximal qu'un compte interne peut lire ou déposer, fixé par l'ADM
-- avec un motif. Sans habilitation fixée, seul le plafond du rôle s'applique (comptes existants inchangés).
-- Une personne lit un objet seulement si son habilitation ET le plafond de son rôle le couvrent tous deux (API).
CREATE TABLE habilitation (
  utilisateur_id bigint PRIMARY KEY REFERENCES utilisateur,
  niveau         text NOT NULL REFERENCES niveau_classification,
  motif          text NOT NULL CHECK (length(trim(motif)) >= 5),
  fixee_par      bigint NOT NULL REFERENCES utilisateur,
  fixee_le       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE habilitation IS 'Habilitation de chaque compte interne (v1.23, E-146) : niveau maximal, fixé par l''ADM avec motif, gardé au journal';

CREATE FUNCTION habilitation_de(uid bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT niveau FROM phoenix.habilitation WHERE utilisateur_id = uid
$$;

-- Le compte connecté est habilité au niveau demandé (sans habilitation fixée : plafond du rôle seul)
CREATE FUNCTION exiger_niveau_habilite(niveau text, quoi text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE h text := habilitation_de(utilisateur_courant());
BEGIN
  IF h IS NOT NULL AND rang_niveau(niveau) > rang_niveau(h) THEN
    PERFORM refuser(quoi || ' : niveau ' || niveau || ' au-dessus de votre habilitation (' || h || ')');
  END IF;
END $$;

CREATE FUNCTION trg_habilitation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p text;
BEGIN
  IF role_defaut_de(utilisateur_courant()) IS DISTINCT FROM 'ADM' THEN
    PERFORM refuser('habilitation : fixée par l''ADM uniquement');
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.utilisateur_id <> OLD.utilisateur_id THEN
    PERFORM refuser('habilitation : la personne ne change pas');
  END IF;
  IF (SELECT role_defaut FROM utilisateur WHERE utilisateur_id = NEW.utilisateur_id) NOT IN ('ING','PM','SAV') THEN
    PERFORM refuser('habilitation : seulement pour un compte interne ING, PM ou SAV (le fournisseur reste limité à ses pièces)');
  END IF;
  SELECT pr.code_projet INTO p FROM affectation a JOIN projet pr USING (projet_id)
   WHERE a.utilisateur_id = NEW.utilisateur_id AND a.actif AND rang_niveau(pr.classification) > rang_niveau(NEW.niveau)
   LIMIT 1;
  IF p IS NOT NULL THEN
    PERFORM refuser('habilitation : la personne est affectée au projet ' || p || ', d''un niveau supérieur ; retirer d''abord l''affectation');
  END IF;
  NEW.fixee_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT OR UPDATE ON habilitation FOR EACH ROW EXECUTE FUNCTION trg_auteur('fixee_par');
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON habilitation FOR EACH ROW EXECUTE FUNCTION trg_habilitation();
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON habilitation FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON habilitation FOR EACH ROW EXECUTE FUNCTION trg_journaliser('utilisateur_id');

-- E-147 · Journal métier et journal technique : chaque type d'action reçoit une catégorie, gérée par l'ADM.
-- Rien n'est retiré du journal (R-DEV-03) : la catégorie ne sert qu'à l'affichage. « * » vaut pour tout.
CREATE TABLE categorie_journal (
  objet_type text NOT NULL,
  action     text NOT NULL,
  categorie  text NOT NULL CHECK (categorie IN ('METIER','TECHNIQUE')),
  PRIMARY KEY (objet_type, action)
);
COMMENT ON TABLE categorie_journal IS 'Catégorie métier ou technique d''un type d''action du journal (v1.23, E-147), gérée par l''ADM ; sans ligne : métier';
INSERT INTO categorie_journal VALUES
  ('*','CONSULTATION','TECHNIQUE'), ('*','TELECHARGEMENT','TECHNIQUE'), ('*','EXPORT','TECHNIQUE'),
  ('fichier','*','TECHNIQUE'), ('travail','*','TECHNIQUE'), ('notification','*','TECHNIQUE'),
  ('cle_idempotence','*','TECHNIQUE');
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON categorie_journal FOR EACH ROW EXECUTE FUNCTION trg_referentiel();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON categorie_journal FOR EACH ROW EXECUTE FUNCTION trg_journaliser('action');

CREATE FUNCTION categorie_journal_de(p_objet text, p_action text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT categorie FROM phoenix.categorie_journal WHERE objet_type = p_objet AND action = p_action),
    (SELECT categorie FROM phoenix.categorie_journal WHERE objet_type = p_objet AND action = '*'),
    (SELECT categorie FROM phoenix.categorie_journal WHERE objet_type = '*' AND action = p_action),
    'METIER')
$$;

-- E-147 · L'ADM annote une entrée du journal (corriger ou compléter) ; l'entrée d'origine ne change jamais (D-26).
-- Pas de clé étrangère vers le journal partitionné : elle empêcherait de détacher une année ancienne.
CREATE TABLE annotation_journal (
  annotation_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  journal_id    bigint NOT NULL,
  horodatage    timestamptz NOT NULL,
  texte         text NOT NULL CHECK (length(trim(texte)) BETWEEN 5 AND 2000),
  annote_par    bigint NOT NULL REFERENCES utilisateur,
  annote_le     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX annotation_journal_journal_id_idx ON annotation_journal (journal_id);  -- annotations d'une entrée
COMMENT ON TABLE annotation_journal IS 'Annotations de l''ADM sur le journal (v1.23, E-147) : ajoutées, jamais modifiées ni supprimées';

CREATE FUNCTION trg_annotation_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF role_defaut_de(utilisateur_courant()) IS DISTINCT FROM 'ADM' THEN
    PERFORM refuser('annotation du journal : réservée à l''ADM');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM journal WHERE journal_id = NEW.journal_id AND horodatage = NEW.horodatage) THEN
    PERFORM refuser('annotation du journal : entrée inconnue');
  END IF;
  NEW.annote_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON annotation_journal FOR EACH ROW EXECUTE FUNCTION trg_auteur('annote_par');
CREATE TRIGGER b_regle BEFORE INSERT ON annotation_journal FOR EACH ROW EXECUTE FUNCTION trg_annotation_journal();
CREATE TRIGGER z_non_modifiable BEFORE UPDATE OR DELETE ON annotation_journal FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable();

-- E-144 · Un départ désactive le compte, il ne l'anonymise pas. L'anonymisation n'a lieu qu'à la fin de la durée de
-- conservation (25 ans après la clôture de chaque projet de la personne) ou sur décision écrite du DPO ; motif obligatoire.
-- Table de quelques lignes : vérification instantanée
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE parametre ADD CONSTRAINT parametre_conservation_format
  CHECK (code <> 'CONSERVATION_ANNEES' OR valeur ~ '^[0-9]{1,3}$');

CREATE FUNCTION anonymiser_utilisateur(p_uid bigint, p_cause text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto(); m text; ans integer; p text;
BEGIN
  IF role_defaut_de(utilisateur_courant()) IS DISTINCT FROM 'ADM' THEN
    PERFORM refuser('anonymisation : réservée à l''ADM');
  END IF;
  IF p_cause IS NULL OR p_cause NOT IN ('DECISION_DPO','FIN_CONSERVATION') THEN
    PERFORM refuser('anonymisation : cause DECISION_DPO ou FIN_CONSERVATION obligatoire (E-144)');
  END IF;
  m := exiger_motif('anonymisation');
  IF p_cause = 'FIN_CONSERVATION' THEN
    ans := (SELECT valeur::integer FROM parametre WHERE code = 'CONSERVATION_ANNEES');
    SELECT pr.code_projet INTO p FROM projet pr
     WHERE (pr.date_cloture IS NULL OR pr.date_cloture + make_interval(years => ans) > current_date)
       AND (EXISTS (SELECT 1 FROM affectation a WHERE a.projet_id = pr.projet_id AND a.utilisateur_id = p_uid)
            OR EXISTS (SELECT 1 FROM invitation i JOIN rfq r USING (rfq_id) JOIN package pk USING (package_id)
                        WHERE pk.projet_id = pr.projet_id AND i.utilisateur_id = p_uid))
     LIMIT 1;
    IF p IS NOT NULL THEN
      PERFORM refuser('anonymisation : durée de conservation non échue (projet ' || p || ', ' || ans || ' ans après la clôture)');
    END IF;
  END IF;
  UPDATE utilisateur SET nom = 'Compte anonymisé', prenom = NULL,
         email = 'anonyme-' || p_uid || '@invalid', id_annuaire = NULL, actif = false
   WHERE utilisateur_id = p_uid;
  IF NOT FOUND THEN PERFORM refuser('anonymisation : compte ' || p_uid || ' inconnu'); END IF;
  PERFORM auto(true);
  UPDATE invitation SET email_invite = 'anonyme-' || p_uid || '-' || invitation_id || '@invalid'
   WHERE utilisateur_id = p_uid;
  PERFORM auto(avant);
  INSERT INTO journal (utilisateur_id, action, objet_type, objet_id, details)
  VALUES (utilisateur_courant(), 'ANONYMISATION', 'utilisateur', p_uid::text, jsonb_build_object('cause', p_cause, 'motif', m));
END $$;

REVOKE ALL ON FUNCTION rang_niveau(text), habilitation_de(bigint), exiger_niveau_habilite(text, text), trg_habilitation(),
  categorie_journal_de(text, text), trg_annotation_journal(), anonymiser_utilisateur(bigint, text) FROM PUBLIC;
-- Les déclencheurs des documents s'exécutent aussi pour l'API fournisseur, qui ne lit pas les habilitations :
-- le contrôle n'y passe que pour un document interne (branche ING ou PM).
GRANT EXECUTE ON FUNCTION rang_niveau(text), habilitation_de(bigint), exiger_niveau_habilite(text, text)
  TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement;
GRANT EXECUTE ON FUNCTION trg_habilitation(), categorie_journal_de(text, text), trg_annotation_journal() TO phoenix_api, phoenix_traitement;
-- API interne seulement : jamais l'API fournisseur (E-127)
GRANT EXECUTE ON FUNCTION anonymiser_utilisateur(bigint, text) TO phoenix_api;
GRANT SELECT, INSERT, UPDATE ON habilitation, categorie_journal TO phoenix_api;
GRANT SELECT, INSERT ON annotation_journal TO phoenix_api;
GRANT USAGE ON SEQUENCE annotation_journal_annotation_id_seq TO phoenix_api;
GRANT SELECT ON habilitation, categorie_journal, annotation_journal TO phoenix_traitement, phoenix_lecture;
ALTER TABLE parametre DISABLE TRIGGER b_regle;
INSERT INTO parametre (code, valeur, libelle) VALUES
  ('CONSERVATION_ANNEES', '25', 'Années de conservation après la clôture d''un projet avant toute anonymisation (E-144 : 25 ans, prolongeable par décision écrite d’Orvaine)');
ALTER TABLE parametre ENABLE TRIGGER b_regle;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.23 (17/11/2026), script unique Phoenix_BDD_v1.23.sql';
