# phoenix.valeur_offre

## Description

Valeur offerte par version d'offre et exigence, validée par l'ING (P-04)

## Columns

| Name                 | Type                     | Default           | Nullable | Children | Parents                                           | Comment |
| -------------------- | ------------------------ | ----------------- | -------- | -------- | ------------------------------------------------- | ------- |
| valeur_id            | bigint                   |                   | false    |          |                                                   |         |
| version_id           | bigint                   |                   | false    |          | [phoenix.version_offre](phoenix.version_offre.md) |         |
| exigence_id          | bigint                   |                   | false    |          | [phoenix.exigence](phoenix.exigence.md)           |         |
| trouve               | boolean                  |                   | false    |          |                                                   |         |
| valeur_texte         | text                     |                   | true     |          |                                                   |         |
| valeur_num           | numeric                  |                   | true     |          |                                                   |         |
| unite                | text                     |                   | true     |          | [phoenix.unite](phoenix.unite.md)                 |         |
| source               | text                     |                   | true     |          |                                                   |         |
| methode              | text                     |                   | false    |          |                                                   |         |
| statut               | text                     | 'A_VALIDER'::text | false    |          |                                                   |         |
| valeur_validee_texte | text                     |                   | true     |          |                                                   |         |
| valeur_validee_num   | numeric                  |                   | true     |          |                                                   |         |
| validee_par          | bigint                   |                   | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md)     |         |
| validee_le           | timestamp with time zone |                   | true     |          |                                                   |         |
| extrait_le           | timestamp with time zone | now()             | false    |          |                                                   |         |

## Constraints

| Name                                    | Type        | Definition                                                                                    |
| --------------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| valeur_offre_check                      | CHECK       | CHECK ((trouve OR ((valeur_texte IS NULL) AND (valeur_num IS NULL))))                         |
| valeur_offre_check1                     | CHECK       | CHECK (((statut = 'A_VALIDER'::text) OR (validee_par IS NOT NULL)))                           |
| valeur_offre_methode_check              | CHECK       | CHECK ((methode = ANY (ARRAY['SAISIE'::text, 'IMPORT_EXCEL'::text, 'EXTRACTION_PDF'::text]))) |
| valeur_offre_statut_check               | CHECK       | CHECK ((statut = ANY (ARRAY['A_VALIDER'::text, 'VALIDEE'::text, 'CORRIGEE'::text])))          |
| valeur_offre_unite_fkey                 | FOREIGN KEY | FOREIGN KEY (unite) REFERENCES unite(code)                                                    |
| valeur_offre_validee_par_fkey           | FOREIGN KEY | FOREIGN KEY (validee_par) REFERENCES utilisateur(utilisateur_id)                              |
| valeur_offre_exigence_id_fkey           | FOREIGN KEY | FOREIGN KEY (exigence_id) REFERENCES exigence(exigence_id)                                    |
| valeur_offre_version_id_fkey            | FOREIGN KEY | FOREIGN KEY (version_id) REFERENCES version_offre(version_id)                                 |
| valeur_offre_pkey                       | PRIMARY KEY | PRIMARY KEY (valeur_id)                                                                       |
| valeur_offre_version_id_exigence_id_key | UNIQUE      | UNIQUE (version_id, exigence_id)                                                              |

## Indexes

| Name                                    | Definition                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| valeur_offre_pkey                       | CREATE UNIQUE INDEX valeur_offre_pkey ON phoenix.valeur_offre USING btree (valeur_id)                                     |
| valeur_offre_version_id_exigence_id_key | CREATE UNIQUE INDEX valeur_offre_version_id_exigence_id_key ON phoenix.valeur_offre USING btree (version_id, exigence_id) |
| valeur_offre_exigence_id_idx            | CREATE INDEX valeur_offre_exigence_id_idx ON phoenix.valeur_offre USING btree (exigence_id)                               |

## Triggers

| Name              | Definition                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.valeur_offre FOR EACH ROW EXECUTE FUNCTION trg_valeur_offre()                       |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.valeur_offre FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                    |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.valeur_offre FOR EACH ROW EXECUTE FUNCTION trg_journaliser('valeur_id') |

## Relations

![er](phoenix.valeur_offre.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
