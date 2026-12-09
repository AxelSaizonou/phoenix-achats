-- Migration 0002 · passe une base v1.13 en v1.14 (09/11/2026).
-- Rôle SAV en lecture seule, annulation d'un projet avec motif, caractéristiques proposées par type de composant.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

-- Annulation d'un projet
ALTER TABLE projet DROP CONSTRAINT projet_statut_check, DROP CONSTRAINT projet_check;
ALTER TABLE projet ADD CONSTRAINT projet_statut_check CHECK (statut IN ('EN_COURS','CLOTURE','ARCHIVE','ANNULE'));
ALTER TABLE projet ADD CONSTRAINT projet_check CHECK (statut IN ('EN_COURS','ANNULE') OR (date_installation IS NOT NULL AND date_cloture IS NOT NULL));
CREATE OR REPLACE FUNCTION exiger_projet_modifiable(p bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- v1.14 : un projet annulé reste conservé, en lecture seule, sans retour possible
  IF NOT est_auto() AND (SELECT statut FROM projet WHERE projet_id = p) = 'ANNULE' THEN
    PERFORM refuser('projet annulé : lecture seule');
  END IF;
  IF NOT est_auto() AND (SELECT statut FROM projet WHERE projet_id = p) = 'ARCHIVE' THEN
    PERFORM refuser('projet archivé : lecture seule (le PM peut le reprendre, statut « clôturé »)');
  END IF;
END $$;
CREATE OR REPLACE FUNCTION trg_projet() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF role_defaut_de(utilisateur_courant()) <> 'PM' THEN PERFORM refuser('projet : créé par un PM'); END IF;
    NEW.statut := 'EN_COURS'; NEW.date_cloture := NULL; NEW.archive_le := NULL;
    RETURN NEW;
  END IF;
  IF est_auto() THEN RETURN NEW; END IF;
  IF NOT COALESCE(role_sur_projet(utilisateur_courant(), NEW.projet_id) = 'PM', false) THEN
    PERFORM refuser('projet : réservé au PM affecté au projet');
  END IF;
  IF OLD.statut = 'ANNULE' THEN PERFORM refuser('projet annulé : lecture seule'); END IF;
  -- v1.8 · E-110 : nom modifiable avec un motif, gardé au journal avec l'ancien et le nouveau nom
  IF NEW.nom IS DISTINCT FROM OLD.nom THEN
    IF OLD.statut = 'ARCHIVE' THEN PERFORM refuser('projet archivé : lecture seule (le reprendre d''abord)'); END IF;
    INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
    VALUES (utilisateur_courant(), NEW.projet_id, 'RENOMMAGE', 'projet', NEW.projet_id::text,
            jsonb_build_object('ancien', OLD.nom, 'nouveau', NEW.nom, 'motif', exiger_motif('nom du projet')));
  END IF;
  IF NEW.statut = OLD.statut THEN
    IF OLD.statut = 'ARCHIVE' THEN PERFORM refuser('projet archivé : lecture seule (le reprendre d''abord)'); END IF;
    NEW.date_cloture := OLD.date_cloture; NEW.archive_le := OLD.archive_le;
  ELSIF OLD.statut = 'EN_COURS' AND NEW.statut = 'CLOTURE' THEN
    IF NEW.date_installation IS NULL THEN PERFORM refuser('clôture : date d''installation obligatoire'); END IF;
    NEW.date_cloture := current_date;
  ELSIF OLD.statut = 'CLOTURE' AND NEW.statut = 'EN_COURS' THEN
    NEW.date_cloture := NULL;
  ELSIF OLD.statut = 'EN_COURS' AND NEW.statut = 'ANNULE' THEN
    -- v1.14 : erreur de création ; rien n'est effacé (P-16), impossible dès qu'une RFQ est partie
    IF EXISTS (SELECT 1 FROM rfq r JOIN package pk USING (package_id)
                WHERE pk.projet_id = NEW.projet_id AND r.publiee_le IS NOT NULL) THEN
      PERFORM refuser('annulation impossible : une RFQ de ce projet a été publiée aux fournisseurs');
    END IF;
    INSERT INTO journal (utilisateur_id, projet_id, action, objet_type, objet_id, details)
    VALUES (utilisateur_courant(), NEW.projet_id, 'ANNULATION', 'projet', NEW.projet_id::text,
            jsonb_build_object('motif', exiger_motif('annulation du projet')));
  ELSIF OLD.statut = 'ARCHIVE' AND NEW.statut = 'CLOTURE' THEN
    NEW.archive_le := NULL; NEW.date_cloture := OLD.date_cloture;
    NEW.date_installation := OLD.date_installation;
  ELSE
    PERFORM refuser('projet : transition ' || OLD.statut || ' → ' || NEW.statut
                    || ' interdite (l''archivage est posé par Phoenix)');
  END IF;
  RETURN NEW;
END $$;

-- Groupe SAV : lecture seule, y compris pour les affectations existantes
CREATE OR REPLACE FUNCTION trg_affectation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE moi bigint := utilisateur_courant();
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
  RETURN NEW;
END $$;
SELECT auto(true);
UPDATE affectation a SET role_code = 'SAV' FROM utilisateur u
 WHERE u.utilisateur_id = a.utilisateur_id AND u.role_defaut = 'SAV' AND a.role_code <> 'SAV';
SELECT auto(false);
CREATE FUNCTION trg_utilisateur_sav() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- v1.14 : un compte qui passe dans le groupe SAV garde ses projets, en lecture seule
  PERFORM auto(true);
  UPDATE affectation SET role_code = 'SAV' WHERE utilisateur_id = NEW.utilisateur_id AND role_code <> 'SAV';
  PERFORM auto(false);
  RETURN NEW;
END $$;
CREATE TRIGGER c_groupe_sav AFTER UPDATE OF role_defaut ON utilisateur FOR EACH ROW
  WHEN (NEW.role_defaut = 'SAV' AND OLD.role_defaut <> 'SAV') EXECUTE FUNCTION trg_utilisateur_sav();
REVOKE ALL ON FUNCTION trg_utilisateur_sav() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_utilisateur_sav() TO phoenix_api, phoenix_traitement;

-- Caractéristiques proposées par type de composant
CREATE TABLE type_composant_caracteristique (
  type_composant  text NOT NULL REFERENCES type_composant,
  caracteristique text NOT NULL REFERENCES caracteristique,
  PRIMARY KEY (type_composant, caracteristique)
);
INSERT INTO type_composant_caracteristique VALUES
  ('MOTEUR','PUISSANCE_NOMINALE'), ('MOTEUR','TENSION'), ('MOTEUR','FREQUENCE'), ('MOTEUR','VITESSE'), ('MOTEUR','NOMBRE_POLES'), ('MOTEUR','CLASSE_RENDEMENT'), ('MOTEUR','INDICE_PROTECTION'), ('MOTEUR','CLASSE_ISOLATION'), ('MOTEUR','ATEX'), ('MOTEUR','SYSTEME_PEINTURE'), ('MOTEUR','EPAISSEUR_PEINTURE'),
  ('VENTILATEUR','DEBIT'), ('VENTILATEUR','PRESSION'), ('VENTILATEUR','PUISSANCE_NOMINALE'), ('VENTILATEUR','VITESSE'), ('VENTILATEUR','NIVEAU_SONORE'), ('VENTILATEUR','ATEX'), ('VENTILATEUR','SYSTEME_PEINTURE'), ('VENTILATEUR','MASSE'),
  ('POMPE','DEBIT'), ('POMPE','PRESSION'), ('POMPE','PUISSANCE_NOMINALE'), ('POMPE','VITESSE'), ('POMPE','ATEX'), ('POMPE','MASSE'),
  ('REDUCTEUR','PUISSANCE_NOMINALE'), ('REDUCTEUR','VITESSE'), ('REDUCTEUR','SYSTEME_PEINTURE'), ('REDUCTEUR','MASSE'),
  ('VANNE','DEBIT'), ('VANNE','PRESSION'), ('VANNE','ATEX'),
  ('FILTRE','DEBIT'), ('FILTRE','PRESSION'),
  ('INSTRUMENT','INDICE_PROTECTION'), ('INSTRUMENT','ATEX'), ('INSTRUMENT','TEMPERATURE_AMBIANTE_MAX'),
  ('CAPTEUR_VIBRATION','INDICE_PROTECTION'), ('CAPTEUR_VIBRATION','ATEX'), ('CAPTEUR_VIBRATION','TEMPERATURE_AMBIANTE_MAX');
CREATE FUNCTION trg_type_composant_caracteristique() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF utilisateur_courant() IS NULL THEN
    IF EXISTS (SELECT 1 FROM utilisateur) THEN PERFORM refuser('référentiel : écriture sans utilisateur connecté'); END IF;
  ELSIF role_defaut_de(utilisateur_courant()) <> 'ADM' THEN
    PERFORM refuser('référentiel type_composant_caracteristique : géré par l''ADM uniquement');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE OR DELETE ON type_composant_caracteristique
  FOR EACH ROW EXECUTE FUNCTION trg_type_composant_caracteristique();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON type_composant_caracteristique
  FOR EACH ROW EXECUTE FUNCTION trg_journaliser('type_composant');
COMMENT ON TABLE type_composant_caracteristique IS 'Caractéristiques proposées à la saisie des exigences, par type de composant (v1.14) ; géré par l''ADM ; [HYPOTHÈSE] liste à valider avec Orvaine';
REVOKE ALL ON FUNCTION trg_type_composant_caracteristique() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_type_composant_caracteristique() TO phoenix_api, phoenix_traitement;
GRANT SELECT, INSERT, UPDATE, DELETE ON type_composant_caracteristique TO phoenix_api;
GRANT SELECT ON type_composant_caracteristique TO phoenix_traitement;
GRANT SELECT ON type_composant_caracteristique TO phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.14 (09/11/2026), script unique Phoenix_BDD_v1.14.sql';
