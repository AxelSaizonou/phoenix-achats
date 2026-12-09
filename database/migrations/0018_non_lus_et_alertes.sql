-- Migration 0018 · passe une base v1.29 en v1.30 (20/11/2026). Améliorations 8 et 16 du 20/11 (lot A) :
--  messages non lus par fil, pour chaque compte (employés et fournisseurs) ; alertes de la cloche pour la réponse
--  d'un fournisseur à une clarification, un commentaire ouvert, une réponse à un commentaire et une correction à valider.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- =============================================================================
-- v1.30 · MESSAGES NON LUS ET ALERTES (améliorations 8 et 16 du 20/11)
-- Lecture d'un fil : chaque compte garde le dernier message qu'il a lu dans chaque fil (général, privé, interne) ;
-- un message est « non lu » s'il est plus récent et écrit par un autre compte. Le repère n'avance jamais à reculons
-- et n'appartient qu'à son compte. Il ne dit rien du contenu : l'API vérifie l'accès au fil avant de le poser.
-- Alertes : la base les crée, comme « offre déposée » (v1.17), et seulement pour qui peut lire l'objet :
--  - réponse du fournisseur pendant une clarification → ING et PM du projet ;
--  - commentaire ouvert → ING et PM du projet (sauf son auteur) ;
--  - réponse à un commentaire → son auteur et ceux qui y ont déjà répondu (sauf qui répond) ;
--  - correction déclarée → ING et PM du projet sauf qui l'a déclarée (quatre yeux), et l'auteur du commentaire.
-- Une alerte de document n'est envoyée qu'à un compte qui lit ce document (plafond du rôle, habilitation,
-- SAV limité aux documents validés) : un document Secret ne s'annonce pas à qui ne peut pas l'ouvrir.
-- =============================================================================
CREATE TABLE lecture_fil (
  utilisateur_id     bigint NOT NULL REFERENCES utilisateur,
  rfq_id             bigint NOT NULL REFERENCES rfq,
  canal              text NOT NULL CHECK (canal IN ('GENERAL','PRIVE','INTERNE')),
  offre_id           bigint REFERENCES offre,
  dernier_message_id bigint NOT NULL REFERENCES message,
  lu_le              timestamptz NOT NULL DEFAULT now(),
  CHECK ((canal = 'GENERAL') = (offre_id IS NULL)),
  CONSTRAINT lecture_fil_unique UNIQUE NULLS NOT DISTINCT (utilisateur_id, rfq_id, canal, offre_id)
);
CREATE INDEX lecture_fil_dernier_message_id_idx ON lecture_fil (dernier_message_id);
COMMENT ON TABLE lecture_fil IS 'Dernier message lu par un compte dans chaque fil (v1.30, amélioration 8) : n''avance qu''en avant, propre à son compte';

CREATE FUNCTION trg_lecture_fil() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF utilisateur_courant() IS NULL THEN PERFORM refuser('lecture d''un fil : compte inconnu'); END IF;
  IF TG_OP = 'UPDATE' AND (NEW.utilisateur_id, NEW.rfq_id, NEW.canal, NEW.offre_id)
       IS DISTINCT FROM (OLD.utilisateur_id, OLD.rfq_id, OLD.canal, OLD.offre_id) THEN
    PERFORM refuser('lecture d''un fil : seul le dernier message lu change');
  END IF;
  IF NEW.utilisateur_id IS DISTINCT FROM utilisateur_courant() THEN
    PERFORM refuser('lecture d''un fil : propre à chaque compte');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM message m WHERE m.message_id = NEW.dernier_message_id AND m.rfq_id = NEW.rfq_id
                   AND m.canal = NEW.canal AND m.offre_id IS NOT DISTINCT FROM NEW.offre_id) THEN
    PERFORM refuser('lecture d''un fil : le message lu appartient à ce fil');
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.dernier_message_id := GREATEST(NEW.dernier_message_id, OLD.dernier_message_id); END IF;
  NEW.lu_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON lecture_fil FOR EACH ROW EXECUTE FUNCTION trg_lecture_fil();

-- Marque un fil comme lu jusqu'à son dernier message ; rend le nombre de messages marqués lus
CREATE FUNCTION marquer_fil_lu(p_rfq bigint, p_canal text, p_offre bigint) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); dernier bigint; n bigint;
BEGIN
  IF uid IS NULL THEN PERFORM refuser('lecture d''un fil : compte inconnu'); END IF;
  n := messages_non_lus(p_rfq, p_canal, p_offre);
  SELECT max(message_id) INTO dernier FROM message
   WHERE rfq_id = p_rfq AND canal = p_canal AND offre_id IS NOT DISTINCT FROM p_offre;
  IF dernier IS NULL THEN RETURN 0; END IF;
  INSERT INTO lecture_fil (utilisateur_id, rfq_id, canal, offre_id, dernier_message_id)
  VALUES (uid, p_rfq, p_canal, p_offre, dernier)
  ON CONFLICT ON CONSTRAINT lecture_fil_unique DO UPDATE SET dernier_message_id = EXCLUDED.dernier_message_id;
  RETURN n;
END $$;

-- Messages d'un fil plus récents que le dernier lu par le compte connecté, écrits par un autre compte
CREATE FUNCTION messages_non_lus(p_rfq bigint, p_canal text, p_offre bigint) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT count(*) FROM phoenix.message m
   WHERE m.rfq_id = p_rfq AND m.canal = p_canal AND m.offre_id IS NOT DISTINCT FROM p_offre
     AND m.auteur_id IS DISTINCT FROM phoenix.utilisateur_courant()
     AND m.message_id > COALESCE((SELECT l.dernier_message_id FROM phoenix.lecture_fil l
                                   WHERE l.utilisateur_id = phoenix.utilisateur_courant() AND l.rfq_id = p_rfq
                                     AND l.canal = p_canal AND l.offre_id IS NOT DISTINCT FROM p_offre), 0)
$$;

-- Les deux listes de la table notification s'élargissent ; chaque contrainte est remplacée aussitôt, dans la même
-- transaction, et la table compte quelques centaines de lignes : sa vérification est instantanée.
-- squawk-ignore ban-drop-constraint
ALTER TABLE notification DROP CONSTRAINT notification_type_notification_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE notification ADD CONSTRAINT notification_type_notification_check
  CHECK (type_notification IN ('OFFRE_DEPOSEE','REACTIVATION_DEMANDEE','CLARIFICATION_REPONDUE',
                               'COMMENTAIRE_OUVERT','COMMENTAIRE_REPONDU','CORRECTION_A_VALIDER'));
-- squawk-ignore ban-drop-constraint
ALTER TABLE notification DROP CONSTRAINT notification_objet_type_check;
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE notification ADD CONSTRAINT notification_objet_type_check CHECK (objet_type IN ('offre','utilisateur','document'));

-- Un compte lit-il ce document ? Même règle que exiger_lecture_commentaire, pour un autre compte que le connecté
CREATE FUNCTION lit_document(p_uid bigint, p_document bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(r.role IN ('ING','PM','SAV')
           AND phoenix.niveau_autorise(r.role, 'DOCUMENT_LIRE', d.classification, p_uid)
           AND (r.role <> 'SAV' OR d.statut_validation = 'VALIDE'), false)
    FROM phoenix.document d CROSS JOIN LATERAL (SELECT phoenix.role_sur_projet(p_uid, d.projet_id) AS role) r
   WHERE d.document_id = p_document
$$;

-- Dépose une alerte de document pour chaque destinataire qui lit ce document, sans doublon non lu
CREATE FUNCTION alerter_document(p_destinataires bigint[], p_type text, p_document bigint, p_texte text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto(); p bigint;
BEGIN
  SELECT projet_id INTO p FROM document WHERE document_id = p_document;
  PERFORM auto(true);
  INSERT INTO notification (destinataire_id, projet_id, type_notification, objet_type, objet_id, texte)
  SELECT DISTINCT x.uid, p, p_type, 'document', p_document, p_texte
    FROM unnest(p_destinataires) AS x(uid)
   WHERE x.uid IS NOT NULL AND x.uid <> 0 AND x.uid IS DISTINCT FROM utilisateur_courant()
     AND lit_document(x.uid, p_document)
     AND NOT EXISTS (SELECT 1 FROM notification n WHERE n.destinataire_id = x.uid AND n.lue_le IS NULL
                       AND n.type_notification = p_type AND n.objet_type = 'document' AND n.objet_id = p_document);
  PERFORM auto(avant);
END $$;

-- Libellé commun : référence, révision et code du projet (ce que le destinataire voit déjà dans Phoenix)
CREATE FUNCTION libelle_commentaire(p_commentaire bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT d.reference || ' rév. ' || rv.indice_revision || ' · ' || pr.code_projet
    FROM phoenix.commentaire_document c JOIN phoenix.document d ON d.document_id = c.document_id
    JOIN phoenix.revision_document rv ON rv.revision_id = c.revision_id JOIN phoenix.projet pr ON pr.projet_id = c.projet_id
   WHERE c.commentaire_id = p_commentaire
$$;

CREATE FUNCTION trg_alerter_commentaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE equipe bigint[]; qui text;
BEGIN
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
CREATE TRIGGER d_alerte AFTER INSERT OR UPDATE OF statut ON commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_alerter_commentaire();

CREATE FUNCTION trg_alerter_reponse() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c commentaire_document%ROWTYPE; fil bigint[]; qui text;
BEGIN
  IF est_auto() THEN RETURN NULL; END IF;   -- trace écrite par la base (correction refusée) : pas d'alerte
  SELECT * INTO c FROM commentaire_document WHERE commentaire_id = NEW.commentaire_id;
  SELECT c.ouvert_par || COALESCE(array_agg(DISTINCT r.auteur_id), '{}') INTO fil
    FROM reponse_commentaire r WHERE r.commentaire_id = NEW.commentaire_id AND r.reponse_id <> NEW.reponse_id;
  SELECT trim(coalesce(prenom || ' ', '') || nom) INTO qui FROM utilisateur WHERE utilisateur_id = utilisateur_courant();
  PERFORM alerter_document(fil, 'COMMENTAIRE_REPONDU', c.document_id,
    'Réponse à un commentaire · ' || libelle_commentaire(c.commentaire_id) || ' · par ' || COALESCE(qui, 'Phoenix'));
  RETURN NULL;
END $$;
CREATE TRIGGER d_alerte AFTER INSERT ON reponse_commentaire FOR EACH ROW EXECUTE FUNCTION trg_alerter_reponse();

-- Réponse du fournisseur pendant une clarification : ING et PM du projet prévenus au premier message du fournisseur
-- qui suit un message d’Orvaine (pas une alerte par message d'une même réponse). L'API fournisseur ne lit pas la
-- table notification : le doublon s'évite par le fil, pas par les alertes déjà envoyées.
CREATE FUNCTION trg_alerter_clarification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE avant boolean := est_auto(); p bigint; libelle text;
BEGIN
  IF NEW.canal <> 'PRIVE'
     OR NOT EXISTS (SELECT 1 FROM offre WHERE offre_id = NEW.offre_id AND statut = 'EN_CLARIFICATION')
     OR NOT EXISTS (SELECT 1 FROM utilisateur WHERE utilisateur_id = NEW.auteur_id AND role_defaut = 'FOU')
     OR (SELECT u.role_defaut FROM message m JOIN utilisateur u ON u.utilisateur_id = m.auteur_id
          WHERE m.offre_id = NEW.offre_id AND m.canal = 'PRIVE' AND m.message_id < NEW.message_id
          ORDER BY m.message_id DESC LIMIT 1) IS NOT DISTINCT FROM 'FOU' THEN
    RETURN NULL;
  END IF;
  SELECT pk.projet_id, 'Réponse à la clarification · ' || org.nom || ' · ' || r.numero_rfq INTO p, libelle
    FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id JOIN rfq r ON r.rfq_id = o.rfq_id
    JOIN package pk ON pk.package_id = r.package_id WHERE o.offre_id = NEW.offre_id;
  PERFORM auto(true);
  INSERT INTO notification (destinataire_id, projet_id, type_notification, objet_type, objet_id, texte)
  SELECT a.utilisateur_id, p, 'CLARIFICATION_REPONDUE', 'offre', NEW.offre_id, libelle
    FROM affectation a
   WHERE a.projet_id = p AND a.actif AND a.role_code IN ('ING','PM');
  PERFORM auto(avant);
  RETURN NULL;
END $$;
CREATE TRIGGER d_alerte AFTER INSERT ON message FOR EACH ROW EXECUTE FUNCTION trg_alerter_clarification();

COMMENT ON FUNCTION marquer_fil_lu(bigint, text, bigint) IS 'Marque un fil lu jusqu''à son dernier message, pour le compte connecté ; rend le nombre de messages qui étaient non lus (v1.30)';
COMMENT ON FUNCTION messages_non_lus(bigint, text, bigint) IS 'Messages d''un fil non lus par le compte connecté : plus récents que son dernier lu, écrits par un autre compte (v1.30)';
COMMENT ON FUNCTION lit_document(bigint, bigint) IS 'Un compte lit-il ce document (rôle sur le projet, plafond, habilitation, SAV : documents validés) ? Sert aux alertes (v1.30)';

-- Droits : comme les autres fonctions, retirés à tous, puis API et traitement, puis API fournisseur (messages)
REVOKE ALL ON FUNCTION trg_lecture_fil(), marquer_fil_lu(bigint, text, bigint), messages_non_lus(bigint, text, bigint),
  lit_document(bigint, bigint), alerter_document(bigint[], text, bigint, text), libelle_commentaire(bigint),
  trg_alerter_commentaire(), trg_alerter_reponse(), trg_alerter_clarification() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_lecture_fil(), marquer_fil_lu(bigint, text, bigint), messages_non_lus(bigint, text, bigint),
  lit_document(bigint, bigint), alerter_document(bigint[], text, bigint, text), libelle_commentaire(bigint),
  trg_alerter_commentaire(), trg_alerter_reponse(), trg_alerter_clarification() TO phoenix_api, phoenix_traitement;
GRANT EXECUTE ON FUNCTION trg_lecture_fil(), marquer_fil_lu(bigint, text, bigint), messages_non_lus(bigint, text, bigint),
  trg_alerter_clarification() TO phoenix_api_fournisseur;
GRANT SELECT, INSERT, UPDATE (dernier_message_id, lu_le) ON lecture_fil TO phoenix_api, phoenix_api_fournisseur;
GRANT SELECT ON lecture_fil TO phoenix_traitement, phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.30 (20/11/2026), script unique Phoenix_BDD_v1.30.sql';
