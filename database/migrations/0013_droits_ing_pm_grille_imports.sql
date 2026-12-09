-- Migration 0013 · passe une base v1.24 en v1.25 (17/11/2026). Décisions d'Axel du 17/11 :
--  le PM a tous les droits de l'ING, en plus de ses validations (6 droits et 8 déclencheurs ouverts au PM) ;
--  critères et poids écrits par l'ING ou le PM à tout moment, jamais figés à la première note (remplace E-99) ;
--  imports Excel d’Orvaine (US-03) : exigences d'une datasheet, liste de composants avec aperçu avant création.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

ALTER TABLE travail DROP CONSTRAINT travail_type_travail_check;
ALTER TABLE travail ADD CONSTRAINT travail_type_travail_check CHECK (type_travail IN
                 ('ANTIVIRUS','EXTRACTION_OFFRE','IMPORT_DATASHEET','IMPORT_LISTE_COMPOSANTS','VERROUILLAGE_ARCHIVE'));

-- =============================================================================
-- v1.25 · IMPORTS EXCEL DEMANDÉS PAR ORVAINE (US-03) · décisions d'Axel du 17/11
-- 1. Exigences lues dans une datasheet Excel déposée par Orvaine : l'ING ou le PM demande l'import d'une révision,
--    le service Python écrit les exigences trouvées (méthode IMPORT_EXCEL, révision source), sans écraser une
--    exigence déjà saisie ; l'ING contrôle ensuite le tableau des exigences.
-- 2. Liste de composants en Excel : le fichier passe l'antivirus, le service Python lit les lignes dans une table
--    d'aperçu, sans rien créer ; l'ING ou le PM relit l'aperçu puis crée les composants, sous son identité, par
--    appliquer_import_liste. Une seule ligne refusée par la base annule tout l'import.
-- =============================================================================
CREATE TABLE import_liste (
  import_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  package_id  bigint NOT NULL,
  projet_id   bigint NOT NULL,
  fichier_id  bigint NOT NULL UNIQUE REFERENCES fichier,
  demande_par bigint NOT NULL REFERENCES utilisateur,
  demande_le  timestamptz NOT NULL DEFAULT now(),
  statut      text NOT NULL DEFAULT 'EN_ATTENTE' CHECK (statut IN ('EN_ATTENTE','LU','ERREUR','APPLIQUE','ABANDONNE')),
  message     text,
  applique_le timestamptz,
  FOREIGN KEY (package_id, projet_id) REFERENCES package (package_id, projet_id),
  CHECK ((statut = 'APPLIQUE') = (applique_le IS NOT NULL))
);
CREATE INDEX import_liste_package ON import_liste (package_id);
CREATE TABLE import_liste_ligne (
  import_id      bigint NOT NULL REFERENCES import_liste,
  numero         integer NOT NULL CHECK (numero > 0),
  source         text NOT NULL,                 -- feuille et ligne du classeur (Composants!4)
  tag            text,
  designation    text,
  type_composant text REFERENCES type_composant,
  erreur         text,                          -- raison du refus à l'aperçu ; NULL = ligne à créer
  composant_id   bigint REFERENCES composant,   -- posé à l'application
  PRIMARY KEY (import_id, numero),
  CHECK (erreur IS NOT NULL OR designation IS NOT NULL)
);
CREATE INDEX import_liste_ligne_composant ON import_liste_ligne (composant_id);

CREATE FUNCTION trg_import_liste() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'import d''une liste de composants');
    PERFORM exiger_projet_modifiable(NEW.projet_id);
    IF (SELECT type_mime FROM fichier WHERE fichier_id = NEW.fichier_id)
       <> 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' THEN
      PERFORM refuser('import de composants : fichier Excel (.xlsx) attendu');
    END IF;
    NEW.demande_par := utilisateur_courant(); NEW.demande_le := now();
    NEW.statut := 'EN_ATTENTE'; NEW.message := NULL; NEW.applique_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','message','applique_le']) <> (to_jsonb(OLD) - ARRAY['statut','message','applique_le']) THEN
    PERFORM refuser('import : seuls le statut et le message évoluent');
  END IF;
  IF utilisateur_courant() IS NULL THEN                       -- service Python : résultat de la lecture
    IF NOT (OLD.statut = 'EN_ATTENTE' AND NEW.statut IN ('LU','ERREUR')) THEN
      PERFORM refuser('import : transition interdite au traitement ' || OLD.statut || ' → ' || NEW.statut);
    END IF;
  ELSIF est_auto() THEN                                       -- appliquer_import_liste
    IF NOT (OLD.statut = 'LU' AND NEW.statut = 'APPLIQUE') THEN PERFORM refuser('import : application impossible'); END IF;
  ELSE
    PERFORM exiger_role(OLD.projet_id, ARRAY['ING','PM'], 'abandon d''un import');
    IF NOT (OLD.statut IN ('EN_ATTENTE','LU','ERREUR') AND NEW.statut = 'ABANDONNE') THEN
      PERFORM refuser('import : seul l''abandon d''un import non appliqué est possible');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON import_liste FOR EACH ROW EXECUTE FUNCTION trg_import_liste();

CREATE FUNCTION trg_import_liste_ligne() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF utilisateur_courant() IS NOT NULL THEN PERFORM refuser('aperçu d''import : écrit par le traitement automatique uniquement'); END IF;
    IF (SELECT statut FROM import_liste WHERE import_id = NEW.import_id) <> 'EN_ATTENTE' THEN
      PERFORM refuser('aperçu d''import : liste déjà lue');
    END IF;
    NEW.composant_id := NULL;
    RETURN NEW;
  END IF;
  IF NOT est_auto() OR (to_jsonb(NEW) - 'composant_id') <> (to_jsonb(OLD) - 'composant_id') OR OLD.composant_id IS NOT NULL THEN
    PERFORM refuser('aperçu d''import : non modifiable');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON import_liste_ligne FOR EACH ROW EXECUTE FUNCTION trg_import_liste_ligne();
-- Rien ne se supprime ; chaque écriture est journalisée (comme les autres tables métier)
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON import_liste FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();
CREATE TRIGGER z_non_supprimable BEFORE DELETE ON import_liste_ligne FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable();
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON import_liste FOR EACH ROW EXECUTE FUNCTION trg_journaliser('import_id');
CREATE TRIGGER zz_journal AFTER INSERT OR UPDATE OR DELETE ON import_liste_ligne FOR EACH ROW EXECUTE FUNCTION trg_journaliser('import_id');

-- Crée les composants des lignes sans erreur, sous l'identité de l'appelant (les règles du composant s'appliquent)
CREATE FUNCTION appliquer_import_liste(p_import bigint) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE i import_liste%ROWTYPE; l record; k bigint; n integer := 0; avant boolean := est_auto();
BEGIN
  SELECT * INTO i FROM import_liste WHERE import_id = p_import FOR UPDATE;
  IF NOT FOUND THEN PERFORM refuser('import ' || p_import || ' inconnu'); END IF;
  PERFORM exiger_role(i.projet_id, ARRAY['ING','PM'], 'import d''une liste de composants');
  IF i.statut <> 'LU' THEN PERFORM refuser('import : liste non lue ou déjà traitée (statut ' || i.statut || ')'); END IF;
  FOR l IN SELECT * FROM import_liste_ligne WHERE import_id = p_import AND erreur IS NULL ORDER BY numero LOOP
    INSERT INTO composant (package_id, projet_id, tag, designation, type_composant, cree_par)
    VALUES (i.package_id, i.projet_id, l.tag, l.designation, l.type_composant, 0) RETURNING composant_id INTO k;
    PERFORM auto(true);
    UPDATE import_liste_ligne SET composant_id = k WHERE import_id = p_import AND numero = l.numero;
    PERFORM auto(avant);
    n := n + 1;
  END LOOP;
  IF n = 0 THEN PERFORM refuser('import : aucune ligne valide à créer'); END IF;
  PERFORM auto(true);
  UPDATE import_liste SET statut = 'APPLIQUE', applique_le = now(), message = n || ' composant(s) créé(s)' WHERE import_id = p_import;
  PERFORM auto(avant);
  RETURN n;
END $$;

-- Demande d'import des exigences d'une datasheet Excel d’Orvaine (révision lisible par l'appelant : la sécurité au
-- niveau des lignes s'applique, une révision au-dessus de son habilitation est « introuvable »)
CREATE FUNCTION demander_import_exigences(p_revision bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record;
BEGIN
  SELECT dc.projet_id, dc.famille, f.fichier_id, f.statut_antivirus, f.type_mime, dc.document_id INTO d
    FROM revision_document rv JOIN document dc ON dc.document_id = rv.document_id JOIN fichier f ON f.fichier_id = rv.fichier_id
   WHERE rv.revision_id = p_revision;
  IF NOT FOUND THEN PERFORM refuser('révision ' || p_revision || ' introuvable'); END IF;
  PERFORM exiger_role(d.projet_id, ARRAY['ING','PM'], 'import d''une datasheet');
  IF d.famille <> 'DS' THEN PERFORM refuser('import : seule une datasheet (famille DS) se lit'); END IF;
  IF d.type_mime <> 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' THEN
    PERFORM refuser('import : datasheet Excel (.xlsx) attendue');
  END IF;
  IF d.statut_antivirus <> 'SAIN' THEN PERFORM refuser('import : fichier pas encore déclaré sain par l''antivirus'); END IF;
  IF NOT EXISTS (SELECT 1 FROM document_composant WHERE document_id = d.document_id) THEN
    PERFORM refuser('import : datasheet liée à aucun composant (la lier d''abord)');
  END IF;
  IF EXISTS (SELECT 1 FROM travail WHERE type_travail = 'IMPORT_DATASHEET' AND fichier_id = d.fichier_id) THEN
    PERFORM refuser('import déjà demandé pour cette révision : voir son résultat');
  END IF;
  PERFORM creer_travail('IMPORT_DATASHEET', d.fichier_id, d.projet_id);
END $$;

REVOKE ALL ON FUNCTION trg_import_liste(), trg_import_liste_ligne(), appliquer_import_liste(bigint), demander_import_exigences(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_import_liste(), trg_import_liste_ligne(), appliquer_import_liste(bigint), demander_import_exigences(bigint) TO phoenix_api;
GRANT EXECUTE ON FUNCTION trg_import_liste(), trg_import_liste_ligne() TO phoenix_traitement;
GRANT SELECT, INSERT, UPDATE ON import_liste TO phoenix_api;
GRANT SELECT ON import_liste_ligne TO phoenix_api;
GRANT SELECT ON import_liste, import_liste_ligne TO phoenix_traitement, phoenix_lecture;
GRANT INSERT ON import_liste_ligne TO phoenix_traitement;
GRANT UPDATE (statut, message) ON import_liste TO phoenix_traitement;
GRANT UPDATE (composant_id) ON import_liste_ligne TO phoenix_api;
GRANT USAGE ON SEQUENCE import_liste_import_id_seq TO phoenix_api;

-- Adresse du fichier d'une liste : <projet>/<package>/import/liste/<sha256>.<ext>
CREATE FUNCTION chemin_import(p_package bigint, p_sha text, p_nom text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT phoenix.chemin_base(pk.projet_id, pk.package_id) || '/import/liste/' || phoenix.nom_physique(p_sha, p_nom)
    FROM phoenix.package pk WHERE pk.package_id = p_package
$$;
REVOKE ALL ON FUNCTION chemin_import(bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chemin_import(bigint, text, text) TO phoenix_api;

-- Fonctions modifiées (même texte que le script complet)
CREATE OR REPLACE FUNCTION trg_alias_composant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'alias de composant');
    IF normaliser_code(NEW.valeur) = '' THEN
      PERFORM refuser('alias vide : il doit contenir au moins une lettre ou un chiffre');
    END IF;
    IF EXISTS (SELECT 1 FROM composant c WHERE c.projet_id = NEW.projet_id
                 AND c.tag_norm = normaliser_code(NEW.valeur) AND c.composant_id <> NEW.composant_id)
       OR EXISTS (SELECT 1 FROM alias_composant a WHERE a.projet_id = NEW.projet_id AND a.actif
                    AND a.valeur_norm = normaliser_code(NEW.valeur) AND a.composant_id <> NEW.composant_id) THEN
      PERFORM refuser('alias ambigu : « ' || NEW.valeur || ' » désigne déjà un autre composant du projet');
    END IF;
    NEW.statut := 'A_CONTROLER'; NEW.valide_par := NULL; NEW.valide_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','actif','valide_par','valide_le','valeur_norm'])
     <> (to_jsonb(OLD) - ARRAY['statut','actif','valide_par','valide_le','valeur_norm']) THEN
    PERFORM refuser('alias : seuls le statut et l''activité évoluent (créer un nouvel alias)');
  END IF;
  IF NEW.statut <> OLD.statut THEN
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'validation d''un alias');
    NEW.valide_par := utilisateur_courant(); NEW.valide_le := now();
  ELSE
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'alias de composant');
    NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_validation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint; vig boolean; st text; prec text;
BEGIN
  SELECT d.projet_id, rv.en_vigueur, rv.statut_doc INTO p, vig, st
    FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = NEW.revision_id;
  PERFORM exiger_role(p, CASE NEW.etape WHEN 'VERIFICATION' THEN ARRAY['ING','PM'] ELSE ARRAY['ING','PM'] END,
                      'validation (' || lower(NEW.etape) || ')');
  IF NOT vig OR st = 'SUP' THEN PERFORM refuser('validation : seule la révision en vigueur se valide'); END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND decision = 'REFUSE') THEN
    PERFORM refuser('révision refusée : déposer une nouvelle révision');
  END IF;
  prec := CASE NEW.etape WHEN 'VERIFICATION' THEN 'AUTEUR' WHEN 'APPROBATION' THEN 'VERIFICATION' END;
  IF prec IS NOT NULL AND NOT EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id
                                         AND etape = prec AND decision = 'APPROUVE') THEN
    PERFORM refuser('validation : l''étape ' || prec || ' doit précéder l''étape ' || NEW.etape);
  END IF;
  IF EXISTS (SELECT 1 FROM validation WHERE revision_id = NEW.revision_id AND utilisateur_id = utilisateur_courant()) THEN
    PERFORM refuser('validation : trois personnes distinctes (auteur, vérificateur, approbateur)');
  END IF;
  NEW.le := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_valeur_extraite() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  IF TG_OP = 'INSERT' THEN
    IF utilisateur_courant() IS NOT NULL THEN
      PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'extraction');
    END IF;
    NEW.statut := 'A_VALIDER'; NEW.validee_par := NULL; NEW.validee_le := NULL;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['valeur_validee','statut','validee_par','validee_le'])
       <> (to_jsonb(OLD) - ARRAY['valeur_validee','statut','validee_par','validee_le']) THEN
      PERFORM refuser('valeur extraite : seule la validation de l''ING modifie la ligne');
    END IF;
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'validation des valeurs extraites');
    NEW.validee_par := utilisateur_courant(); NEW.validee_le := now();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_valeur_offre() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id);
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  IF NOT EXISTS (SELECT 1 FROM exigence e JOIN composant k USING (composant_id) JOIN rfq ON rfq.package_id = k.package_id
                  WHERE e.exigence_id = NEW.exigence_id AND rfq.rfq_id = r) THEN
    PERFORM refuser('valeur offerte : exigence d''un autre package');
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF utilisateur_courant() IS NULL THEN
      IF NEW.methode = 'SAISIE' THEN PERFORM refuser('saisie manuelle : utilisateur connecté requis'); END IF;
    ELSE
      PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'valeur offerte');
    END IF;
    NEW.statut := 'A_VALIDER'; NEW.validee_par := NULL; NEW.validee_le := NULL;
    NEW.valeur_validee_texte := NULL; NEW.valeur_validee_num := NULL;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['statut','valeur_validee_texte','valeur_validee_num','validee_par','validee_le'])
       <> (to_jsonb(OLD) - ARRAY['statut','valeur_validee_texte','valeur_validee_num','validee_par','validee_le']) THEN
      PERFORM refuser('valeur offerte : seule la validation de l''ING modifie la ligne');
    END IF;
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'validation des valeurs offertes');
    NEW.validee_par := utilisateur_courant(); NEW.validee_le := now();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_ecart() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id); o bigint;
BEGIN
  PERFORM exiger_rfq_ouverte(r);
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'écart');
  IF TG_OP = 'INSERT' THEN
    IF NEW.exigence_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM exigence e JOIN composant k USING (composant_id) JOIN rfq ON rfq.package_id = k.package_id
          WHERE e.exigence_id = NEW.exigence_id AND rfq.rfq_id = r) THEN
      PERFORM refuser('écart : exigence d''un autre package');
    END IF;
    NEW.statut := 'OUVERT'; NEW.message_id := NULL; NEW.traite_par := NULL; NEW.traite_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','message_id','commentaire','traite_par','traite_le'])
     <> (to_jsonb(OLD) - ARRAY['statut','message_id','commentaire','traite_par','traite_le']) THEN
    PERFORM refuser('écart : seuls le statut, le message d''envoi et le commentaire évoluent');
  END IF;
  IF NOT ((OLD.statut = 'OUVERT' AND NEW.statut IN ('ENVOYE','LEVE','ACCEPTE'))
       OR (OLD.statut = 'ENVOYE' AND NEW.statut IN ('LEVE','ACCEPTE','REFUSE'))
       OR (OLD.statut = 'REFUSE' AND NEW.statut = 'ACCEPTE')) THEN
    PERFORM refuser('écart : transition interdite ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  IF NEW.statut = 'ENVOYE' THEN
    SELECT offre_id INTO o FROM version_offre WHERE version_id = NEW.version_id;
    IF NOT EXISTS (SELECT 1 FROM message m WHERE m.message_id = NEW.message_id AND m.canal = 'PRIVE' AND m.offre_id = o) THEN
      PERFORM refuser('écart envoyé : indiquer le message du canal privé de ce fournisseur');
    END IF;
  ELSE
    NEW.message_id := OLD.message_id;
  END IF;
  IF NEW.statut IN ('LEVE','ACCEPTE','REFUSE') AND NEW.commentaire IS NULL THEN
    PERFORM refuser('écart : commentaire obligatoire pour le clore');
  END IF;
  NEW.traite_par := utilisateur_courant(); NEW.traite_le := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_note() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := rfq_de_version(NEW.version_id); somme numeric; avant boolean;
BEGIN
  IF r <> (SELECT rfq_id FROM critere WHERE critere_id = NEW.critere_id) THEN PERFORM refuser('critère d''une autre RFQ'); END IF;
  PERFORM exiger_rfq_ouverte(r);
  IF NEW.origine = 'SAISIE_ING' OR utilisateur_courant() IS NOT NULL THEN
    PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'notation');
    NEW.saisie_par := utilisateur_courant();
  END IF;
  IF (SELECT poids_verrouilles_le FROM rfq WHERE rfq_id = r) IS NULL THEN
    SELECT COALESCE(sum(poids), 0) INTO somme FROM critere WHERE rfq_id = r;
    IF somme <> 1 THEN
      PERFORM refuser('grille incomplète (somme des poids = ' || somme || ', attendu 1) : notation impossible');
    END IF;
    avant := est_auto();
    PERFORM auto(true);
    UPDATE rfq SET poids_verrouilles_le = now() WHERE rfq_id = r;
    PERFORM auto(avant);
  END IF;
  NEW.saisie_le := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_decision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p bigint := projet_de_rfq(NEW.rfq_id); uid bigint := utilisateur_courant(); st_offre text;
BEGIN
  PERFORM exiger_rfq_ouverte(NEW.rfq_id);
  IF TG_OP = 'INSERT' THEN
    PERFORM exiger_role(p, ARRAY['ING','PM'], 'proposition de décision');
    IF cardinality(manques_version(derniere_version(NEW.offre_id))) > 0 AND NEW.derogation_incompletude IS NULL THEN
      PERFORM refuser('offre incomplète (' || array_to_string(manques_version(derniere_version(NEW.offre_id)), ', ')
                      || ') : justifier par écrit la dérogation pour la retenir');
    END IF;
    NEW.statut := 'PROPOSEE'; NEW.proposee_par := uid; NEW.proposee_le := now();
    NEW.validee_ing_par := NULL; NEW.validee_ing_le := NULL; NEW.validee_pm_par := NULL; NEW.validee_pm_le := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['statut','commentaire_pm','validee_ing_par','validee_ing_le','validee_pm_par','validee_pm_le'])
     <> (to_jsonb(OLD) - ARRAY['statut','commentaire_pm','validee_ing_par','validee_ing_le','validee_pm_par','validee_pm_le']) THEN
    PERFORM refuser('décision : seuls le statut et le commentaire du PM évoluent');
  END IF;
  IF OLD.statut IN ('VALIDEE','ABANDONNEE') AND NOT (OLD.type_decision = 'PRESELECTION'
       AND OLD.statut = 'VALIDEE' AND NEW.statut = 'ABANDONNEE') THEN
    PERFORM refuser('décision close : non modifiable');
  END IF;
  -- remettre les validations imposées par la base
  NEW.validee_ing_par := OLD.validee_ing_par; NEW.validee_ing_le := OLD.validee_ing_le;
  NEW.validee_pm_par  := OLD.validee_pm_par;  NEW.validee_pm_le  := OLD.validee_pm_le;

  IF NEW.statut = 'VALIDEE_ING' THEN
    IF NEW.type_decision <> 'ATTRIBUTION' OR OLD.statut <> 'PROPOSEE' THEN PERFORM refuser('validation ING : attribution proposée uniquement'); END IF;
    PERFORM exiger_role(p, ARRAY['ING','PM'], 'validation ING de la version finale');
    SELECT statut INTO st_offre FROM offre WHERE offre_id = NEW.offre_id;
    IF st_offre <> 'FINALE_SOUMISE' THEN PERFORM refuser('attribution : pas de version finale déposée (statut ' || st_offre || ')'); END IF;
    IF cardinality(manques_version(derniere_version(NEW.offre_id))) > 0 AND NEW.derogation_incompletude IS NULL THEN
      PERFORM refuser('version finale incomplète (' || array_to_string(manques_version(derniere_version(NEW.offre_id)), ', ')
                      || ') : dérogation écrite requise');
    END IF;
    NEW.validee_ing_par := uid; NEW.validee_ing_le := now();
  ELSIF NEW.statut = 'VALIDEE' AND OLD.statut <> 'VALIDEE' THEN
    PERFORM exiger_role(p, ARRAY['PM'], 'validation PM');
    IF NEW.type_decision = 'ATTRIBUTION' AND OLD.statut <> 'VALIDEE_ING' THEN
      PERFORM refuser('attribution : validation de l''ING requise avant celle du PM');
    END IF;
    IF NEW.type_decision = 'PRESELECTION' AND OLD.statut <> 'PROPOSEE' THEN PERFORM refuser('présélection non proposée'); END IF;
    IF uid IN (OLD.proposee_par, OLD.validee_ing_par) THEN
      PERFORM refuser('la validation du PM doit venir d''une autre personne que l''ING (D-04)');
    END IF;
    NEW.validee_pm_par := uid; NEW.validee_pm_le := now();
  ELSIF NEW.statut = 'REVISION_DEMANDEE' THEN
    PERFORM exiger_role(p, ARRAY['PM'], 'demande de révision');
  ELSIF NEW.statut = 'ABANDONNEE' THEN
    PERFORM exiger_role(p, ARRAY['ING','PM'], 'abandon');
  ELSIF NEW.statut = 'PROPOSEE' AND OLD.statut = 'REVISION_DEMANDEE' THEN
    PERFORM exiger_role(p, ARRAY['ING','PM'], 'nouvelle proposition');
  ELSIF NEW.statut <> OLD.statut THEN
    PERFORM refuser('transition de décision interdite : ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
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
    PERFORM exiger_role(NEW.projet_id, ARRAY['ING','PM'], 'validation d''un document final');
    NEW.valide_par := uid; NEW.valide_le := now();
  ELSE
    NEW.valide_par := OLD.valide_par; NEW.valide_le := OLD.valide_le;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_critere() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint := COALESCE(NEW.rfq_id, OLD.rfq_id);
BEGIN
  -- v1.25 · décision d'Axel du 17/11 (remplace E-99) : l'ING ou le PM écrit la grille à tout moment, avant ou après
  -- la date limite ; elle n'est plus figée à la première note. Elle reste interne : le fournisseur ne la lit jamais (E-08).
  PERFORM exiger_role(projet_de_rfq(r), ARRAY['ING','PM'], 'critères et poids de la grille');
  IF (SELECT statut FROM rfq WHERE rfq_id = r) IN ('ATTRIBUEE','ANNULEE') THEN
    PERFORM refuser('grille : RFQ attribuée ou annulée, critères et poids non modifiables');
  END IF;
  IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM note WHERE critere_id = OLD.critere_id) THEN
    PERFORM refuser('critère déjà noté : modifier son poids ou son libellé plutôt que le retirer');
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION trg_travail() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE suivi text[] := ARRAY['statut','nb_essais','executant','pris_le','termine_le','message'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (est_auto() OR utilisateur_courant() IS NULL) THEN
      PERFORM refuser('travail : créé par Phoenix uniquement');
    END IF;
    IF NEW.type_travail IN ('EXTRACTION_OFFRE','IMPORT_DATASHEET','IMPORT_LISTE_COMPOSANTS')
       AND (SELECT statut_antivirus FROM fichier WHERE fichier_id = NEW.fichier_id) <> 'SAIN' THEN
      PERFORM refuser('extraction : fichier non déclaré sain par l''antivirus (R-DEV-10)');
    END IF;
    NEW.statut := 'EN_ATTENTE'; NEW.nb_essais := 0; NEW.executant := NULL; NEW.cree_le := now();
    NEW.pris_le := NULL; NEW.termine_le := NULL; NEW.message := NULL;
    RETURN NEW;
  END IF;
  IF utilisateur_courant() IS NOT NULL THEN
    PERFORM refuser('travail : mis à jour par le traitement automatique uniquement');
  END IF;
  IF (to_jsonb(NEW) - suivi) <> (to_jsonb(OLD) - suivi) THEN
    PERFORM refuser('travail : type et objet non modifiables');
  END IF;
  IF NEW.statut <> OLD.statut AND NOT ((OLD.statut = 'EN_ATTENTE' AND NEW.statut = 'EN_COURS')
       OR (OLD.statut = 'EN_COURS' AND NEW.statut IN ('TERMINE','EN_ERREUR','EN_ATTENTE'))) THEN
    PERFORM refuser('travail : transition interdite ' || OLD.statut || ' → ' || NEW.statut);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION creer_travaux_suite(p_fichier bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT statut_antivirus FROM fichier WHERE fichier_id = p_fichier) <> 'SAIN' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM version_offre WHERE fichier_id = p_fichier) THEN
    PERFORM creer_travail('EXTRACTION_OFFRE', p_fichier);
  END IF;
  IF EXISTS (SELECT 1 FROM piece_offre WHERE fichier_id = p_fichier AND type_piece = 'DATASHEET_REMPLIE') THEN
    PERFORM creer_travail('IMPORT_DATASHEET', p_fichier);
  END IF;
  -- v1.25 · liste de composants en Excel (US-03)
  IF EXISTS (SELECT 1 FROM import_liste WHERE fichier_id = p_fichier) THEN
    PERFORM creer_travail('IMPORT_LISTE_COMPOSANTS', p_fichier);
  END IF;
END $$;

INSERT INTO permission (role_code, action, niveau_max) VALUES
  ('ING','POIDS_FIXER',NULL),
  ('PM','DOC_FINAL_VALIDER','CONFIDENTIAL'),
  ('PM','EXTRACTION_VALIDER','CONFIDENTIAL'),
  ('PM','NOTER','CONFIDENTIAL'),
  ('PM','PRESELECTION_PROPOSER','CONFIDENTIAL'),
  ('PM','ATTRIBUTION_PROPOSER','CONFIDENTIAL');

COMMENT ON COLUMN rfq.poids_verrouilles_le IS 'Date de la première note, posée par Phoenix ; information seulement depuis la v1.25 : la grille reste modifiable (remplace E-99)';
COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.25 (17/11/2026), script unique Phoenix_BDD_v1.25.sql';
