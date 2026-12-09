-- Migration 0012 · passe une base v1.23 en v1.24 (17/11/2026).
-- La confidentialité est décidée par la base (R-DEV-06, V5 du 05/11 : la base est la seule source de vérité) :
-- fonctions niveau_autorise et acces_projet appelées par l'API, sécurité au niveau des lignes sur les documents et
-- leurs révisions, vues de documents exécutées avec les droits de l'appelant.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- v1.24 · La confidentialité est décidée par la base (R-DEV-06 : la base est la seule source de vérité) ; l'API applique.
-- Avant la v1.24, le plafond du rôle et l'habilitation n'étaient contrôlés en lecture que par l'API (droits.service.ts).

-- Le rôle a-t-il le droit pour cette action, au niveau demandé, et la personne y est-elle habilitée (E-146) ?
-- Un fournisseur n'a pas d'habilitation : sa branche ne lit jamais la table, fermée à l'API fournisseur (E-127).
CREATE FUNCTION niveau_autorise(p_role text, p_action text, p_niveau text, p_uid bigint) RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
DECLARE m text; trouve boolean; h text;
BEGIN
  SELECT true, pe.niveau_max INTO trouve, m FROM permission pe WHERE pe.role_code = p_role AND pe.action = p_action;
  IF NOT COALESCE(trouve, false) THEN RETURN false; END IF;
  IF p_niveau IS NULL THEN RETURN true; END IF;
  IF m IS NOT NULL AND rang_niveau(m) < rang_niveau(p_niveau) THEN RETURN false; END IF;
  IF p_role <> 'FOU' AND p_uid IS NOT NULL THEN
    h := habilitation_de(p_uid);
    IF h IS NOT NULL AND rang_niveau(h) < rang_niveau(p_niveau) THEN RETURN false; END IF;
  END IF;
  RETURN true;
END $$;

-- Décision d'accès à un projet pour le compte connecté : la base répond, l'API applique (statut HTTP et message).
-- p_niveau : niveau de l'objet (un document) ; sans niveau, celui du projet.
CREATE FUNCTION acces_projet(p_projet bigint, p_actions text[], p_niveau text DEFAULT NULL)
RETURNS TABLE (role text, statut integer, message text) LANGUAGE plpgsql STABLE AS $$
DECLARE uid bigint := utilisateur_courant(); r text; n text; h text;
BEGIN
  SELECT classification INTO n FROM projet WHERE projet_id = p_projet;
  IF NOT FOUND THEN RETURN QUERY SELECT NULL::text, 404, 'Projet introuvable.'; RETURN; END IF;
  r := role_sur_projet(uid, p_projet);
  IF r IS NULL THEN RETURN QUERY SELECT NULL::text, 403, 'Accès refusé : vous n’êtes pas affecté à ce projet.'; RETURN; END IF;
  n := COALESCE(p_niveau, n);
  IF EXISTS (SELECT 1 FROM unnest(p_actions) a WHERE niveau_autorise(r, a, n, uid)) THEN
    RETURN QUERY SELECT r, 200, NULL::text; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM unnest(p_actions) a JOIN permission pe ON pe.role_code = r AND pe.action = a) THEN
    RETURN QUERY SELECT r, 403, 'Accès refusé : votre rôle sur ce projet (' || r || ') ne permet pas cette action (' || array_to_string(p_actions, ' ou ') || ').';
    RETURN;
  END IF;
  h := habilitation_de(uid);
  IF EXISTS (SELECT 1 FROM unnest(p_actions) a WHERE niveau_autorise(r, a, n, NULL)) THEN
    RETURN QUERY SELECT r, 403, 'Accès refusé : votre habilitation (' || (SELECT libelle FROM niveau_classification WHERE code = h) || ') ne couvre pas le niveau « ' || (SELECT libelle FROM niveau_classification WHERE code = n) || ' ».';
  ELSE
    RETURN QUERY SELECT r, 403, 'Accès refusé : votre rôle ' || r || ' ne couvre pas le niveau « ' || (SELECT libelle FROM niveau_classification WHERE code = n) || ' ».';
  END IF;
END $$;

-- Lecture d'un document par le compte connecté : affecté au projet, plafond du rôle et habilitation (E-146).
-- Le contenu des documents fournisseur reste cloisonné par l'API fournisseur (E-127, étape suivante).
CREATE FUNCTION document_lisible(p_projet bigint, p_niveau text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT phoenix.est_auto()
      OR phoenix.role_defaut_de(phoenix.utilisateur_courant()) = 'FOU'
      OR phoenix.niveau_autorise(phoenix.role_sur_projet(phoenix.utilisateur_courant(), p_projet), 'DOCUMENT_LIRE', p_niveau, phoenix.utilisateur_courant())
$$;

-- Sécurité au niveau des lignes : un document au-dessus du niveau d'une personne n'existe pas pour elle, même par une
-- requête qui contourne l'API. Le traitement automatique, l'API fournisseur (E-127) et la lecture de diagnostic voient tout.
ALTER TABLE document ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_document ENABLE ROW LEVEL SECURITY;
CREATE POLICY document_confidentialite ON document TO phoenix_api
  USING (document_lisible(projet_id, classification)) WITH CHECK (document_lisible(projet_id, classification));
CREATE POLICY document_autres_roles ON document TO phoenix_traitement, phoenix_api_fournisseur, phoenix_lecture
  USING (true) WITH CHECK (true);
-- Une révision suit son document : la sous-requête est elle-même filtrée par la règle du document
CREATE POLICY revision_confidentialite ON revision_document TO phoenix_api
  USING (EXISTS (SELECT 1 FROM document d WHERE d.document_id = revision_document.document_id))
  WITH CHECK (EXISTS (SELECT 1 FROM document d WHERE d.document_id = revision_document.document_id));
CREATE POLICY revision_autres_roles ON revision_document TO phoenix_traitement, phoenix_api_fournisseur, phoenix_lecture
  USING (true) WITH CHECK (true);
-- Les vues qui montrent des documents s'exécutent avec les droits de l'appelant : elles suivent la même règle
ALTER VIEW v_revision_fichier SET (security_invoker = true);
ALTER VIEW v_sav_documents SET (security_invoker = true);
ALTER VIEW v_dossier_rfq_publie SET (security_invoker = true);

REVOKE ALL ON FUNCTION niveau_autorise(text, text, text, bigint), acces_projet(bigint, text[], text), document_lisible(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION niveau_autorise(text, text, text, bigint), acces_projet(bigint, text[], text), document_lisible(bigint, text)
  TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.24 (17/11/2026), script unique Phoenix_BDD_v1.24.sql';
