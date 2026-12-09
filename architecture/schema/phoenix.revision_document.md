# phoenix.revision_document

## Description

Révisions conservées, une seule en vigueur, statut documentaire. US-03

## Columns

| Name            | Type                     | Default     | Nullable | Children                                                                                                                                                                                                                                                                                                            | Parents                                                       | Comment |
| --------------- | ------------------------ | ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------- |
| revision_id     | bigint                   |             | false    | [phoenix.validation](phoenix.validation.md) [phoenix.exigence](phoenix.exigence.md) [phoenix.rfq_document](phoenix.rfq_document.md) [phoenix.citation_document](phoenix.citation_document.md) [phoenix.commentaire_document](phoenix.commentaire_document.md) [phoenix.session_edition](phoenix.session_edition.md) |                                                               |         |
| document_id     | bigint                   |             | false    |                                                                                                                                                                                                                                                                                                                     | [phoenix.document](phoenix.document.md)                       |         |
| indice_revision | text                     |             | false    |                                                                                                                                                                                                                                                                                                                     |                                                               |         |
| statut_doc      | text                     | 'IFE'::text | false    |                                                                                                                                                                                                                                                                                                                     | [phoenix.statut_documentaire](phoenix.statut_documentaire.md) |         |
| fichier_id      | bigint                   |             | false    |                                                                                                                                                                                                                                                                                                                     | [phoenix.fichier](phoenix.fichier.md)                         |         |
| en_vigueur      | boolean                  | true        | false    |                                                                                                                                                                                                                                                                                                                     |                                                               |         |
| commentaire     | text                     |             | true     |                                                                                                                                                                                                                                                                                                                     |                                                               |         |
| deposee_par     | bigint                   |             | false    |                                                                                                                                                                                                                                                                                                                     | [phoenix.utilisateur](phoenix.utilisateur.md)                 |         |
| deposee_le      | timestamp with time zone | now()       | false    |                                                                                                                                                                                                                                                                                                                     |                                                               |         |

## Constraints

| Name                                              | Type        | Definition                                                       |
| ------------------------------------------------- | ----------- | ---------------------------------------------------------------- |
| revision_document_statut_doc_fkey                 | FOREIGN KEY | FOREIGN KEY (statut_doc) REFERENCES statut_documentaire(code)    |
| revision_document_deposee_par_fkey                | FOREIGN KEY | FOREIGN KEY (deposee_par) REFERENCES utilisateur(utilisateur_id) |
| revision_document_fichier_id_fkey                 | FOREIGN KEY | FOREIGN KEY (fichier_id) REFERENCES fichier(fichier_id)          |
| revision_document_document_id_fkey                | FOREIGN KEY | FOREIGN KEY (document_id) REFERENCES document(document_id)       |
| revision_document_pkey                            | PRIMARY KEY | PRIMARY KEY (revision_id)                                        |
| revision_document_fichier_id_key                  | UNIQUE      | UNIQUE (fichier_id)                                              |
| revision_document_document_id_indice_revision_key | UNIQUE      | UNIQUE (document_id, indice_revision)                            |

## Indexes

| Name                                              | Definition                                                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| revision_document_pkey                            | CREATE UNIQUE INDEX revision_document_pkey ON phoenix.revision_document USING btree (revision_id)                                             |
| revision_document_fichier_id_key                  | CREATE UNIQUE INDEX revision_document_fichier_id_key ON phoenix.revision_document USING btree (fichier_id)                                    |
| revision_document_document_id_indice_revision_key | CREATE UNIQUE INDEX revision_document_document_id_indice_revision_key ON phoenix.revision_document USING btree (document_id, indice_revision) |
| revision_une_seule_en_vigueur                     | CREATE UNIQUE INDEX revision_une_seule_en_vigueur ON phoenix.revision_document USING btree (document_id) WHERE en_vigueur                     |

## Triggers

| Name              | Definition                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('deposee_par')                           |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_revision()                             |
| bz_chemin         | CREATE TRIGGER bz_chemin BEFORE INSERT ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_chemin()                                       |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                      |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_journaliser('revision_id') |
| c_session_edition | CREATE TRIGGER c_session_edition BEFORE INSERT ON phoenix.revision_document FOR EACH ROW EXECUTE FUNCTION trg_revision_session_edition()             |

## Relations

![er](phoenix.revision_document.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
