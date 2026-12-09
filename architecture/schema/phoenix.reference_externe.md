# phoenix.reference_externe

## Description

Références client, EPC, fournisseur ou historiques d'un document (D-25)

## Columns

| Name            | Type                     | Default | Nullable | Extra Definition                                   | Children | Parents                                         | Comment |
| --------------- | ------------------------ | ------- | -------- | -------------------------------------------------- | -------- | ----------------------------------------------- | ------- |
| ref_id          | bigint                   |         | false    |                                                    |          |                                                 |         |
| document_id     | bigint                   |         | false    |                                                    |          | [phoenix.document](phoenix.document.md)         |         |
| projet_id       | bigint                   |         | false    |                                                    |          | [phoenix.document](phoenix.document.md)         |         |
| valeur          | text                     |         | false    |                                                    |          |                                                 |         |
| valeur_norm     | text                     |         | true     | GENERATED ALWAYS AS normaliser_code(valeur) STORED |          |                                                 |         |
| type_reference  | text                     |         | false    |                                                    |          |                                                 |         |
| organisation_id | bigint                   |         | true     |                                                    |          | [phoenix.organisation](phoenix.organisation.md) |         |
| cree_par        | bigint                   |         | false    |                                                    |          | [phoenix.utilisateur](phoenix.utilisateur.md)   |         |
| cree_le         | timestamp with time zone | now()   | false    |                                                    |          |                                                 |         |

## Constraints

| Name                                         | Type        | Definition                                                                                                   |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| reference_externe_type_reference_check       | CHECK       | CHECK ((type_reference = ANY (ARRAY['CLIENT'::text, 'EPC'::text, 'FOURNISSEUR'::text, 'HISTORIQUE'::text]))) |
| reference_externe_valeur_check               | CHECK       | CHECK ((length(TRIM(BOTH FROM valeur)) > 0))                                                                 |
| reference_externe_organisation_id_fkey       | FOREIGN KEY | FOREIGN KEY (organisation_id) REFERENCES organisation(organisation_id)                                       |
| reference_externe_cree_par_fkey              | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                |
| reference_externe_document_id_projet_id_fkey | FOREIGN KEY | FOREIGN KEY (document_id, projet_id) REFERENCES document(document_id, projet_id)                             |
| reference_externe_pkey                       | PRIMARY KEY | PRIMARY KEY (ref_id)                                                                                         |

## Indexes

| Name                     | Definition                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| reference_externe_pkey   | CREATE UNIQUE INDEX reference_externe_pkey ON phoenix.reference_externe USING btree (ref_id)                                     |
| reference_externe_unique | CREATE UNIQUE INDEX reference_externe_unique ON phoenix.reference_externe USING btree (projet_id, type_reference, upper(valeur)) |

## Triggers

| Name       | Definition                                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.reference_externe FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                         |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT ON phoenix.reference_externe FOR EACH ROW EXECUTE FUNCTION trg_reference_externe()                         |
| z_fige     | CREATE TRIGGER z_fige BEFORE DELETE OR UPDATE ON phoenix.reference_externe FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable()                   |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.reference_externe FOR EACH ROW EXECUTE FUNCTION trg_journaliser('ref_id') |

## Relations

![er](phoenix.reference_externe.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
