# phoenix.alias_composant

## Description

Autres écritures du tag d'un composant (client, EPC, Orvaine, fournisseur, ancien tag, numéro de série) ; une écriture normalisée = un composant (P-03, C-04, E-85)

## Columns

| Name               | Type                     | Default             | Nullable | Extra Definition                                   | Children | Parents                                                                           | Comment |
| ------------------ | ------------------------ | ------------------- | -------- | -------------------------------------------------- | -------- | --------------------------------------------------------------------------------- | ------- |
| alias_id           | bigint                   |                     | false    |                                                    |          |                                                                                   |         |
| composant_id       | bigint                   |                     | false    |                                                    |          | [phoenix.composant](phoenix.composant.md)                                         |         |
| projet_id          | bigint                   |                     | false    |                                                    |          | [phoenix.composant](phoenix.composant.md) [phoenix.document](phoenix.document.md) |         |
| valeur             | text                     |                     | false    |                                                    |          |                                                                                   |         |
| valeur_norm        | text                     |                     | true     | GENERATED ALWAYS AS normaliser_code(valeur) STORED |          |                                                                                   |         |
| type_alias         | text                     |                     | false    |                                                    |          |                                                                                   |         |
| statut             | text                     | 'A_CONTROLER'::text | false    |                                                    |          |                                                                                   |         |
| actif              | boolean                  | true                | false    |                                                    |          |                                                                                   |         |
| source_document_id | bigint                   |                     | true     |                                                    |          | [phoenix.document](phoenix.document.md)                                           |         |
| cree_par           | bigint                   |                     | false    |                                                    |          | [phoenix.utilisateur](phoenix.utilisateur.md)                                     |         |
| cree_le            | timestamp with time zone | now()               | false    |                                                    |          |                                                                                   |         |
| valide_par         | bigint                   |                     | true     |                                                    |          | [phoenix.utilisateur](phoenix.utilisateur.md)                                     |         |
| valide_le          | timestamp with time zone |                     | true     |                                                    |          |                                                                                   |         |

## Constraints

| Name                                              | Type        | Definition                                                                                                                             |
| ------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| alias_composant_check                             | CHECK       | CHECK (((statut = 'A_CONTROLER'::text) OR (valide_par IS NOT NULL)))                                                                   |
| alias_composant_statut_check                      | CHECK       | CHECK ((statut = ANY (ARRAY['A_CONTROLER'::text, 'VALIDE'::text])))                                                                    |
| alias_composant_type_alias_check                  | CHECK       | CHECK ((type_alias = ANY (ARRAY['CLIENT'::text, 'EPC'::text, 'ORVAINE'::text, 'FOURNISSEUR'::text, 'HISTORIQUE'::text, 'SERIE'::text]))) |
| alias_composant_valeur_check                      | CHECK       | CHECK ((length(TRIM(BOTH FROM valeur)) > 0))                                                                                           |
| alias_composant_cree_par_fkey                     | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                                          |
| alias_composant_valide_par_fkey                   | FOREIGN KEY | FOREIGN KEY (valide_par) REFERENCES utilisateur(utilisateur_id)                                                                        |
| alias_composant_composant_id_projet_id_fkey       | FOREIGN KEY | FOREIGN KEY (composant_id, projet_id) REFERENCES composant(composant_id, projet_id)                                                    |
| alias_composant_source_document_id_projet_id_fkey | FOREIGN KEY | FOREIGN KEY (source_document_id, projet_id) REFERENCES document(document_id, projet_id)                                                |
| alias_composant_pkey                              | PRIMARY KEY | PRIMARY KEY (alias_id)                                                                                                                 |

## Indexes

| Name                             | Definition                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| alias_composant_pkey             | CREATE UNIQUE INDEX alias_composant_pkey ON phoenix.alias_composant USING btree (alias_id)                                     |
| alias_unique_actif               | CREATE UNIQUE INDEX alias_unique_actif ON phoenix.alias_composant USING btree (projet_id, type_alias, valeur_norm) WHERE actif |
| alias_norm                       | CREATE INDEX alias_norm ON phoenix.alias_composant USING btree (valeur_norm) WHERE actif                                       |
| alias_composant_composant_id_idx | CREATE INDEX alias_composant_composant_id_idx ON phoenix.alias_composant USING btree (composant_id)                            |

## Triggers

| Name              | Definition                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.alias_composant FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                           |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.alias_composant FOR EACH ROW EXECUTE FUNCTION trg_alias_composant()                   |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.alias_composant FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                   |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.alias_composant FOR EACH ROW EXECUTE FUNCTION trg_journaliser('alias_id') |

## Relations

![er](phoenix.alias_composant.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
