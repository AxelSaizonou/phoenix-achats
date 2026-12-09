-- Migration 0023 · passe une base v1.34 en v1.35 (29/11/2026). Fin de session après inactivité décidée par la base
--  (E-170, décision d'Axel du 29/11 : « tout doit être décidé par la base » ; remarque T6 d’Orvaine, N59). Les portails
--  (PR #125) ne faisaient que fermer l'écran : un jeton encore valable (8 h) passait toujours. Reprise réécrite du travail
--  du 25/11 resté sur une branche jamais fusionnée (étiquette archive/2026-11-29/fin-session-base).
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Objets nouveaux seulement (même texte que le script complet) : aucune donnée existante ne change.
-- =============================================================================
-- v1.35 · FIN DE SESSION APRÈS INACTIVITÉ, DÉCIDÉE PAR LA BASE (E-170, N59, T6)
-- Une session sans activité depuis le délai fixé est fermée par la base, pas seulement par l'écran : l'API demande à
-- la base, à chaque appel authentifié, si la session du compte est encore ouverte (toucher_session). Délais validés par
-- le pôle Cyber le 25/11 (apports Cyber du 06/12, partie 2.1) : 30 minutes, 15 pour l'administration (ADM), réglables
-- dans la table parametre (de 5 à 499 minutes).
--  - Activité = un appel fait par la personne. Les interrogations automatiques de l'écran (cloche des alertes,
--    traitements en cours) sont vérifiées mais ne prolongent pas la session.
--  - L'écran signale à la base la lecture d'un long document et un envoi de fichier en cours (au plus toutes les
--    4 minutes) : on ne ferme jamais la session de quelqu'un qui lit ou qui dépose.
--  - Une session fermée ne se rouvre que par une nouvelle connexion : un jeton émis après la fermeture. Un jeton
--    émis avant reste refusé, même s'il n'a pas encore expiré.
--  - Une ligne par compte : l'activité dans un onglet garde ouverts les autres onglets du même compte.
-- =============================================================================
CREATE TABLE session_activite (
  utilisateur_id    bigint PRIMARY KEY REFERENCES utilisateur ON DELETE CASCADE,
  derniere_activite timestamptz NOT NULL,
  ouverte_le        timestamptz NOT NULL
);

-- squawk-ignore constraint-missing-not-valid
ALTER TABLE parametre ADD CONSTRAINT parametre_session_format CHECK (
  code NOT IN ('SESSION_INACTIVITE_MIN','SESSION_INACTIVITE_ADM_MIN') OR valeur ~ '^([5-9]|[1-9][0-9]|[1-4][0-9]{2})$');
INSERT INTO parametre (code, valeur, libelle) VALUES
  ('SESSION_INACTIVITE_MIN', '30', 'Minutes sans activité avant la fermeture d''une session (E-170 ; validé par le pôle Cyber le 25/11)'),
  ('SESSION_INACTIVITE_ADM_MIN', '15', 'Minutes sans activité avant la fermeture d''une session d''administration (E-170 ; validé par le pôle Cyber le 25/11)');

CREATE FUNCTION delai_inactivite_minutes(p_utilisateur bigint) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN phoenix.role_defaut_de(p_utilisateur) = 'ADM'
              THEN phoenix.parametre_texte('SESSION_INACTIVITE_ADM_MIN', '15')::integer
              ELSE phoenix.parametre_texte('SESSION_INACTIVITE_MIN', '30')::integer END
$$;

-- La base date l'activité et n'écrit que la ligne du compte connecté : l'API ne peut ni reculer ni avancer l'heure.
CREATE FUNCTION trg_session_activite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.utilisateur_id IS DISTINCT FROM utilisateur_courant() THEN
    PERFORM refuser('session : seul le compte connecté met à jour sa session');
  END IF;
  NEW.derniere_activite := now();
  IF TG_OP = 'INSERT' THEN NEW.ouverte_le := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON session_activite FOR EACH ROW EXECUTE FUNCTION trg_session_activite();

-- Appelée par l'API à chaque requête authentifiée. Rend le délai en minutes si la session est ouverte, NULL si elle
-- est fermée pour inactivité. p_activite : faux pour une interrogation automatique de l'écran (ne prolonge pas).
-- L'heure n'est réécrite qu'une fois toutes les 30 secondes au plus, pour ne pas écrire à chaque appel.
CREATE FUNCTION toucher_session(p_jeton_emis_le timestamptz, p_activite boolean) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE uid bigint := utilisateur_courant(); delai integer; s session_activite%ROWTYPE;
BEGIN
  IF uid IS NULL THEN PERFORM refuser('session : aucun compte connecté'); END IF;
  delai := delai_inactivite_minutes(uid);
  SELECT * INTO s FROM session_activite WHERE utilisateur_id = uid FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO session_activite (utilisateur_id, derniere_activite, ouverte_le) VALUES (uid, now(), now());
    RETURN delai;
  END IF;
  IF now() - s.derniere_activite > make_interval(mins => delai) THEN
    -- Fermée : seul un jeton émis après la fermeture (nouvelle connexion) rouvre la session
    IF p_jeton_emis_le IS NULL OR p_jeton_emis_le <= s.derniere_activite + make_interval(mins => delai) THEN
      RETURN NULL;
    END IF;
    UPDATE session_activite SET ouverte_le = now() WHERE utilisateur_id = uid;
    RETURN delai;
  END IF;
  IF p_activite AND s.derniere_activite < now() - interval '30 seconds' THEN
    UPDATE session_activite SET derniere_activite = now() WHERE utilisateur_id = uid;
  END IF;
  RETURN delai;
END $$;

COMMENT ON TABLE session_activite IS 'Dernière activité de chaque compte connecté ; session fermée par la base après le délai d''inactivité (E-170)';
COMMENT ON FUNCTION delai_inactivite_minutes(bigint) IS 'Minutes sans activité avant la fermeture de la session de ce compte : 30, 15 pour l''ADM (paramètres, E-170)';
COMMENT ON FUNCTION toucher_session(timestamptz, boolean) IS 'Session du compte connecté : délai en minutes si ouverte, NULL si fermée pour inactivité ; seule une nouvelle connexion la rouvre (E-170)';

-- Droits : retirés à tous, puis donnés aux deux API (chacune écrit la session de ses comptes) et au traitement
REVOKE ALL ON FUNCTION delai_inactivite_minutes(bigint), trg_session_activite(), toucher_session(timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delai_inactivite_minutes(bigint), trg_session_activite(), toucher_session(timestamptz, boolean)
  TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement;
GRANT SELECT, INSERT, UPDATE (derniere_activite, ouverte_le) ON session_activite TO phoenix_api, phoenix_api_fournisseur;
GRANT SELECT ON session_activite TO phoenix_traitement, phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.35 (29/11/2026), script unique Phoenix_BDD_v1.35.sql';
