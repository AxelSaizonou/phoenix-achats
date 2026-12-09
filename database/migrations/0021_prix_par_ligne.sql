-- Migration 0021 · passe une base v1.32 en v1.33 (25/11/2026). Remarques T1 et T12 d’Orvaine relevées par le pôle
--  Cyber (ticket #109, P1-1), retenues par Axel le 24/11 : prix détaillé par ligne, déposé par le fournisseur en une
--  fois sur sa dernière version ; montant et total calculés par la base ; lignes cloisonnées par fournisseur.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Nouveaux objets seulement (même texte que le script complet) : aucune donnée existante ne change.
-- =============================================================================
-- v1.33 · PRIX DÉTAILLÉ PAR LIGNE (remarques T1 et T12 d’Orvaine, ticket #109, P1-1)
-- Le fournisseur chiffre sa version d'offre ligne par ligne : un composant du package, ou des frais du package
-- (transport, essais, documentation) quand la ligne n'a pas de composant. Le montant de chaque ligne et le total sont
-- calculés par la base, jamais saisis. Les lignes d'une version se déposent en une seule instruction et ne changent
-- plus : une correction passe par une nouvelle version, comme le PDF de l'offre. Une seule devise par version.
-- Le prix normalisé du PM reste la décision (E-145) ; l'écran peut le préremplir avec le total.
-- Cloisonnement par la base : l'API fournisseur ne lit et n'écrit que les lignes de ses propres offres (sécurité au
-- niveau des lignes), et ne lit des composants que ceux de ses consultations, par la vue v_composant_a_chiffrer
-- (référence, tag, désignation : ce que la lettre RFQ lui donne déjà) ; la table composant lui reste fermée (E-127).
-- =============================================================================
CREATE TABLE ligne_prix (
  ligne_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id    bigint NOT NULL REFERENCES version_offre,
  numero        integer NOT NULL CHECK (numero BETWEEN 1 AND 500),
  composant_id  bigint REFERENCES composant,
  libelle       text NOT NULL CHECK (length(trim(libelle)) BETWEEN 1 AND 300),
  quantite      numeric(10,3) NOT NULL CHECK (quantite > 0),
  prix_unitaire numeric(14,2) NOT NULL CHECK (prix_unitaire >= 0),
  devise        char(3) NOT NULL REFERENCES devise,
  montant       numeric(20,2) GENERATED ALWAYS AS (round(quantite * prix_unitaire, 2)) STORED,
  cree_par      bigint NOT NULL REFERENCES utilisateur,
  cree_le       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version_id, numero)
);
CREATE INDEX ligne_prix_composant ON ligne_prix (composant_id);

-- Composants qu'un compte peut chiffrer : ceux du package d'une consultation publiée où il est invité (invitation
-- activée), ou, pour l'ING et le PM du projet, ceux de toutes les consultations du projet (repli V-12).
CREATE VIEW v_composant_a_chiffrer AS
SELECT r.rfq_id, k.composant_id, k.reference, k.tag, k.designation
  FROM rfq r JOIN composant k ON k.package_id = r.package_id
 WHERE r.statut <> 'BROUILLON'
   AND (est_fournisseur_invite(r.rfq_id, fournisseur_courant())
        OR COALESCE(role_sur_projet(utilisateur_courant(), k.projet_id) IN ('ING','PM'), false));

CREATE FUNCTION trg_ligne_prix() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o offre%ROWTYPE; r rfq%ROWTYPE;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM refuser('ligne de prix : jamais modifiée ni supprimée (déposer une nouvelle version de l''offre)');
  END IF;
  SELECT o2.* INTO o FROM version_offre v JOIN offre o2 USING (offre_id) WHERE v.version_id = NEW.version_id;
  SELECT * INTO r FROM rfq WHERE rfq_id = o.rfq_id;
  PERFORM exiger_acces_offre(o.rfq_id, o.fournisseur_id, 'ligne de prix');
  PERFORM exiger_rfq_ouverte(o.rfq_id);
  IF o.statut IN ('ATTRIBUEE','COMMANDEE','NON_RETENUE') THEN
    PERFORM refuser('offre close : plus de ligne de prix');
  END IF;
  IF NEW.version_id <> (SELECT max(version_id) FROM version_offre WHERE offre_id = o.offre_id) THEN
    PERFORM refuser('les lignes de prix se déposent sur la dernière version de l''offre');
  END IF;
  IF now() > r.date_limite AND o.statut NOT IN ('EN_CLARIFICATION','EN_NEGOCIATION','FINALE_SOUMISE') THEN
    PERFORM refuser('date limite dépassée : prix accepté seulement avec une révision demandée');
  END IF;
  IF NEW.composant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM v_composant_a_chiffrer c
       WHERE c.rfq_id = o.rfq_id AND c.composant_id = NEW.composant_id) THEN
    PERFORM refuser('ligne de prix : composant hors du package de la consultation');
  END IF;
  IF NOT (SELECT actif FROM devise WHERE code = NEW.devise) THEN
    PERFORM refuser('ligne de prix : devise inactive');
  END IF;
  NEW.cree_le := now();
  RETURN NEW;
END $$;
-- Une seule instruction par version : toutes ses lignes doivent être celles de l'instruction en cours
CREATE FUNCTION trg_ligne_prix_lot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM (SELECT version_id, count(*) AS n FROM nouvelles GROUP BY version_id) x
              WHERE x.n <> (SELECT count(*) FROM ligne_prix l WHERE l.version_id = x.version_id)) THEN
    PERFORM refuser('lignes de prix déjà déposées pour cette version : déposer une nouvelle version pour les corriger');
  END IF;
  IF EXISTS (SELECT 1 FROM nouvelles GROUP BY version_id HAVING count(DISTINCT devise) > 1) THEN
    PERFORM refuser('ligne de prix : une seule devise par version d''offre');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER a_auteur BEFORE INSERT ON ligne_prix FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par');
CREATE TRIGGER b_regle  BEFORE INSERT OR UPDATE OR DELETE ON ligne_prix FOR EACH ROW EXECUTE FUNCTION trg_ligne_prix();
CREATE TRIGGER c_lot    AFTER INSERT ON ligne_prix REFERENCING NEW TABLE AS nouvelles
  FOR EACH STATEMENT EXECUTE FUNCTION trg_ligne_prix_lot();

-- Total d'une version, calculé (jamais saisi) ; lu avec les droits du compte, donc cloisonné comme les lignes
CREATE VIEW v_total_offre WITH (security_invoker = true) AS
SELECT l.version_id, v.offre_id, min(l.devise) AS devise, count(*)::integer AS nb_lignes, sum(l.montant) AS total
  FROM ligne_prix l JOIN version_offre v USING (version_id)
 GROUP BY l.version_id, v.offre_id;

ALTER TABLE ligne_prix ENABLE ROW LEVEL SECURITY;
CREATE POLICY ligne_prix_fournisseur ON ligne_prix TO phoenix_api_fournisseur
  USING (EXISTS (SELECT 1 FROM version_offre v JOIN offre o USING (offre_id)
                  WHERE v.version_id = ligne_prix.version_id AND o.fournisseur_id = fournisseur_courant()))
  WITH CHECK (EXISTS (SELECT 1 FROM version_offre v JOIN offre o USING (offre_id)
                  WHERE v.version_id = ligne_prix.version_id AND o.fournisseur_id = fournisseur_courant()));
CREATE POLICY ligne_prix_interne ON ligne_prix TO phoenix_api, phoenix_traitement, phoenix_lecture
  USING (true) WITH CHECK (true);

COMMENT ON TABLE ligne_prix IS 'Prix détaillé d''une version d''offre : une ligne par composant ou par frais du package ; montant calculé ; déposé en une fois, jamais modifié (ticket #109, P1-1, v1.33)';
COMMENT ON VIEW v_composant_a_chiffrer IS 'Composants que le compte connecté peut chiffrer : consultations où il est invité, ou projet de l''ING / PM (v1.33)';
COMMENT ON VIEW v_total_offre IS 'Total calculé des lignes de prix de chaque version d''offre, cloisonné comme les lignes (v1.33)';

REVOKE ALL ON FUNCTION trg_ligne_prix(), trg_ligne_prix_lot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trg_ligne_prix(), trg_ligne_prix_lot() TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement;
GRANT SELECT, INSERT ON ligne_prix TO phoenix_api, phoenix_api_fournisseur;
GRANT SELECT ON ligne_prix TO phoenix_traitement, phoenix_lecture;
GRANT USAGE ON SEQUENCE ligne_prix_ligne_id_seq TO phoenix_api, phoenix_api_fournisseur;
GRANT SELECT ON v_total_offre, v_composant_a_chiffrer TO phoenix_api, phoenix_api_fournisseur, phoenix_traitement, phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.33 (25/11/2026), script unique Phoenix_BDD_v1.33.sql';
