# phoenix.commentaire_document

## Description

Commentaire sur une révision de document (page, section) : ouvert, répondu, corrigé par une révision postérieure, validé par une seconde personne, ou clos sans suite avec motif ; jamais supprimé (R-08, E-155)

## Columns

| Name                   | Type                     | Default         | Nullable | Children                                                      | Parents                                                   | Comment                                                                                                                        |
| ---------------------- | ------------------------ | --------------- | -------- | ------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| commentaire_id         | bigint                   |                 | false    | [phoenix.reponse_commentaire](phoenix.reponse_commentaire.md) |                                                           |                                                                                                                                |
| document_id            | bigint                   |                 | false    |                                                               | [phoenix.document](phoenix.document.md)                   |                                                                                                                                |
| projet_id              | bigint                   |                 | false    |                                                               | [phoenix.document](phoenix.document.md)                   |                                                                                                                                |
| revision_id            | bigint                   |                 | false    |                                                               | [phoenix.revision_document](phoenix.revision_document.md) |                                                                                                                                |
| page                   | integer                  |                 | true     |                                                               |                                                           |                                                                                                                                |
| section                | text                     |                 | true     |                                                               |                                                           |                                                                                                                                |
| texte                  | text                     |                 | false    |                                                               |                                                           |                                                                                                                                |
| statut                 | text                     | 'OUVERT'::text  | false    |                                                               |                                                           |                                                                                                                                |
| ouvert_par             | bigint                   |                 | false    |                                                               | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                                                |
| ouvert_le              | timestamp with time zone | now()           | false    |                                                               |                                                           |                                                                                                                                |
| revision_correction_id | bigint                   |                 | true     |                                                               | [phoenix.revision_document](phoenix.revision_document.md) |                                                                                                                                |
| corrige_par            | bigint                   |                 | true     |                                                               | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                                                |
| corrige_le             | timestamp with time zone |                 | true     |                                                               |                                                           |                                                                                                                                |
| valide_par             | bigint                   |                 | true     |                                                               | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                                                |
| valide_le              | timestamp with time zone |                 | true     |                                                               |                                                           |                                                                                                                                |
| motif_cloture          | text                     |                 | true     |                                                               |                                                           |                                                                                                                                |
| clos_par               | bigint                   |                 | true     |                                                               | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                                                |
| clos_le                | timestamp with time zone |                 | true     |                                                               |                                                           |                                                                                                                                |
| visibilite             | text                     | 'INTERNE'::text | false    |                                                               |                                                           | INTERNE : jamais vu par un fournisseur ; FOURNISSEUR : vu par le seul fournisseur fournisseur_id ; fixée à l'ouverture (E-158) |
| fournisseur_id         | bigint                   |                 | true     |                                                               | [phoenix.organisation](phoenix.organisation.md)           |                                                                                                                                |

## Constraints

| Name                                             | Type        | Definition                                                                                                                                                            |
| ------------------------------------------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| commentaire_cloture_motivee                      | CHECK       | CHECK (((statut = 'CLOS_SANS_SUITE'::text) = ((motif_cloture IS NOT NULL) AND (clos_par IS NOT NULL) AND (clos_le IS NOT NULL))))                                     |
| commentaire_correction_coherente                 | CHECK       | CHECK (((statut = ANY (ARRAY['CORRIGE'::text, 'VALIDE'::text])) = ((revision_correction_id IS NOT NULL) AND (corrige_par IS NOT NULL) AND (corrige_le IS NOT NULL)))) |
| commentaire_document_page_check                  | CHECK       | CHECK ((page > 0))                                                                                                                                                    |
| commentaire_document_section_check               | CHECK       | CHECK (((section IS NULL) OR ((length(TRIM(BOTH FROM section)) >= 1) AND (length(TRIM(BOTH FROM section)) <= 200))))                                                  |
| commentaire_document_statut_check                | CHECK       | CHECK ((statut = ANY (ARRAY['OUVERT'::text, 'REPONDU'::text, 'CORRIGE'::text, 'VALIDE'::text, 'CLOS_SANS_SUITE'::text])))                                             |
| commentaire_document_texte_check                 | CHECK       | CHECK (((length(TRIM(BOTH FROM texte)) >= 1) AND (length(TRIM(BOTH FROM texte)) <= 4000)))                                                                            |
| commentaire_motif_reel                           | CHECK       | CHECK (((motif_cloture IS NULL) OR (length(TRIM(BOTH FROM motif_cloture)) >= 5)))                                                                                     |
| commentaire_quatre_yeux                          | CHECK       | CHECK (((valide_par IS NULL) OR (valide_par <> corrige_par)))                                                                                                         |
| commentaire_validation_coherente                 | CHECK       | CHECK (((statut = 'VALIDE'::text) = ((valide_par IS NOT NULL) AND (valide_le IS NOT NULL))))                                                                          |
| commentaire_visibilite_fournisseur               | CHECK       | CHECK (((visibilite = 'FOURNISSEUR'::text) = (fournisseur_id IS NOT NULL)))                                                                                           |
| commentaire_visibilite_valide                    | CHECK       | CHECK ((visibilite = ANY (ARRAY['INTERNE'::text, 'FOURNISSEUR'::text])))                                                                                              |
| commentaire_document_fournisseur_id_fkey         | FOREIGN KEY | FOREIGN KEY (fournisseur_id) REFERENCES organisation(organisation_id)                                                                                                 |
| commentaire_document_clos_par_fkey               | FOREIGN KEY | FOREIGN KEY (clos_par) REFERENCES utilisateur(utilisateur_id)                                                                                                         |
| commentaire_document_corrige_par_fkey            | FOREIGN KEY | FOREIGN KEY (corrige_par) REFERENCES utilisateur(utilisateur_id)                                                                                                      |
| commentaire_document_ouvert_par_fkey             | FOREIGN KEY | FOREIGN KEY (ouvert_par) REFERENCES utilisateur(utilisateur_id)                                                                                                       |
| commentaire_document_valide_par_fkey             | FOREIGN KEY | FOREIGN KEY (valide_par) REFERENCES utilisateur(utilisateur_id)                                                                                                       |
| commentaire_document_document_id_projet_id_fkey  | FOREIGN KEY | FOREIGN KEY (document_id, projet_id) REFERENCES document(document_id, projet_id)                                                                                      |
| commentaire_document_revision_correction_id_fkey | FOREIGN KEY | FOREIGN KEY (revision_correction_id) REFERENCES revision_document(revision_id)                                                                                        |
| commentaire_document_revision_id_fkey            | FOREIGN KEY | FOREIGN KEY (revision_id) REFERENCES revision_document(revision_id)                                                                                                   |
| commentaire_document_pkey                        | PRIMARY KEY | PRIMARY KEY (commentaire_id)                                                                                                                                          |

## Indexes

| Name                             | Definition                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| commentaire_document_pkey        | CREATE UNIQUE INDEX commentaire_document_pkey ON phoenix.commentaire_document USING btree (commentaire_id)        |
| commentaire_document_document    | CREATE INDEX commentaire_document_document ON phoenix.commentaire_document USING btree (document_id)              |
| commentaire_document_revision    | CREATE INDEX commentaire_document_revision ON phoenix.commentaire_document USING btree (revision_id)              |
| commentaire_document_correction  | CREATE INDEX commentaire_document_correction ON phoenix.commentaire_document USING btree (revision_correction_id) |
| commentaire_document_fournisseur | CREATE INDEX commentaire_document_fournisseur ON phoenix.commentaire_document USING btree (fournisseur_id)        |

## Triggers

| Name              | Definition                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_auteur('ouvert_par')                               |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_commentaire_document()                    |
| c_suite           | CREATE TRIGGER c_suite AFTER UPDATE ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_commentaire_reouvert()                               |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                         |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_journaliser('commentaire_id') |
| d_alerte          | CREATE TRIGGER d_alerte AFTER INSERT OR UPDATE OF statut ON phoenix.commentaire_document FOR EACH ROW EXECUTE FUNCTION trg_alerter_commentaire()           |

## Relations

![er](phoenix.commentaire_document.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
