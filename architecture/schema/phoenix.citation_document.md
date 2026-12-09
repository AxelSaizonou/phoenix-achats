# phoenix.citation_document

## Description

Révision de document citée dans un message, avec page et section facultatives ; non modifiable (R-08, E-154)

## Columns

| Name        | Type                     | Default | Nullable | Children | Parents                                                   | Comment |
| ----------- | ------------------------ | ------- | -------- | -------- | --------------------------------------------------------- | ------- |
| citation_id | bigint                   |         | false    |          |                                                           |         |
| message_id  | bigint                   |         | false    |          | [phoenix.message](phoenix.message.md)                     |         |
| revision_id | bigint                   |         | false    |          | [phoenix.revision_document](phoenix.revision_document.md) |         |
| page        | bigint                   |         | true     |          |                                                           |         |
| section     | text                     |         | true     |          |                                                           |         |
| cite_par    | bigint                   |         | false    |          | [phoenix.utilisateur](phoenix.utilisateur.md)             |         |
| cite_le     | timestamp with time zone | now()   | false    |          |                                                           |         |

## Constraints

| Name                                                      | Type        | Definition                                                                                                           |
| --------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------- |
| citation_document_page_check                              | CHECK       | CHECK (((page >= 1) AND (page <= 100000)))                                                                           |
| citation_document_section_check                           | CHECK       | CHECK (((section IS NULL) OR ((length(TRIM(BOTH FROM section)) >= 1) AND (length(TRIM(BOTH FROM section)) <= 200)))) |
| citation_document_cite_par_fkey                           | FOREIGN KEY | FOREIGN KEY (cite_par) REFERENCES utilisateur(utilisateur_id)                                                        |
| citation_document_revision_id_fkey                        | FOREIGN KEY | FOREIGN KEY (revision_id) REFERENCES revision_document(revision_id)                                                  |
| citation_document_message_id_fkey                         | FOREIGN KEY | FOREIGN KEY (message_id) REFERENCES message(message_id)                                                              |
| citation_document_pkey                                    | PRIMARY KEY | PRIMARY KEY (citation_id)                                                                                            |
| citation_document_message_id_revision_id_page_section_key | UNIQUE      | UNIQUE NULLS NOT DISTINCT (message_id, revision_id, page, section)                                                   |

## Indexes

| Name                                                      | Definition                                                                                                                                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| citation_document_pkey                                    | CREATE UNIQUE INDEX citation_document_pkey ON phoenix.citation_document USING btree (citation_id)                                                                                  |
| citation_document_message_id_revision_id_page_section_key | CREATE UNIQUE INDEX citation_document_message_id_revision_id_page_section_key ON phoenix.citation_document USING btree (message_id, revision_id, page, section) NULLS NOT DISTINCT |
| citation_document_revision_id_idx                         | CREATE INDEX citation_document_revision_id_idx ON phoenix.citation_document USING btree (revision_id)                                                                              |

## Triggers

| Name       | Definition                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.citation_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('cite_par')                              |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT ON phoenix.citation_document FOR EACH ROW EXECUTE FUNCTION trg_citation_document()                              |
| z_fige     | CREATE TRIGGER z_fige BEFORE DELETE OR UPDATE ON phoenix.citation_document FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable()                        |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.citation_document FOR EACH ROW EXECUTE FUNCTION trg_journaliser('citation_id') |

## Relations

![er](phoenix.citation_document.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
