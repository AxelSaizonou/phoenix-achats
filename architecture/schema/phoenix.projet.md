# phoenix.projet

## Description

Contrat (ex. BMI-2026-CW200) ; le créateur en devient le PM ; clôture et archivage (E-78). US-01

## Columns

| Name              | Type                     | Default              | Nullable | Children                                                                                                                                                                                                                                                                                                                              | Parents                                         | Comment |
| ----------------- | ------------------------ | -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| projet_id         | bigint                   |                      | false    | [phoenix.affectation](phoenix.affectation.md) [phoenix.package](phoenix.package.md) [phoenix.document](phoenix.document.md) [phoenix.travail](phoenix.travail.md) [phoenix.notification](phoenix.notification.md) [phoenix.reponse_commentaire](phoenix.reponse_commentaire.md) [phoenix.session_edition](phoenix.session_edition.md) |                                                 |         |
| code_projet       | text                     |                      | false    |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| nom               | text                     |                      | false    |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| client_id         | bigint                   |                      | true     |                                                                                                                                                                                                                                                                                                                                       | [phoenix.organisation](phoenix.organisation.md) |         |
| classification    | text                     | 'CONFIDENTIAL'::text | false    |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| statut            | text                     | 'EN_COURS'::text     | false    |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| date_installation | date                     |                      | true     |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| date_cloture      | date                     |                      | true     |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| archive_le        | timestamp with time zone |                      | true     |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |
| cree_par          | bigint                   |                      | false    |                                                                                                                                                                                                                                                                                                                                       | [phoenix.utilisateur](phoenix.utilisateur.md)   |         |
| cree_le           | timestamp with time zone | now()                | false    |                                                                                                                                                                                                                                                                                                                                       |                                                 |         |

## Constraints

| Name                        | Type        | Definition                                                                                                                             |
| --------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| projet_check                | CHECK       | CHECK (((statut = ANY (ARRAY['EN_COURS'::text, 'ANNULE'::text])) OR ((date_installation IS NOT NULL) AND (date_cloture IS NOT NULL)))) |
| projet_check1               | CHECK       | CHECK (((statut = 'ARCHIVE'::text) = (archive_le IS NOT NULL)))                                                                        |
| projet_classification_check | CHECK       | CHECK ((classification = ANY (ARRAY['PUBLIC'::text, 'RESTRICTED'::text, 'CONFIDENTIAL'::text, 'SECRET'::text])))                       |
| projet_statut_check         | CHECK       | CHECK ((statut = ANY (ARRAY['EN_COURS'::text, 'CLOTURE'::text, 'ARCHIVE'::text, 'ANNULE'::text])))                                     |
| projet_client_id_fkey       | FOREIGN KEY | FOREIGN KEY (client_id) REFERENCES organisation(organisation_id)                                                                       |
| projet_cree_par_fkey        | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                                          |
| projet_pkey                 | PRIMARY KEY | PRIMARY KEY (projet_id)                                                                                                                |
| projet_code_projet_key      | UNIQUE      | UNIQUE (code_projet)                                                                                                                   |

## Indexes

| Name                   | Definition                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------- |
| projet_pkey            | CREATE UNIQUE INDEX projet_pkey ON phoenix.projet USING btree (projet_id)              |
| projet_code_projet_key | CREATE UNIQUE INDEX projet_code_projet_key ON phoenix.projet USING btree (code_projet) |

## Triggers

| Name              | Definition                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                            |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_projet()                             |
| c_apres           | CREATE TRIGGER c_apres AFTER INSERT ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_projet_apres()                                  |
| b_identifiant     | CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_identifiant_projet()           |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                    |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.projet FOR EACH ROW EXECUTE FUNCTION trg_journaliser('projet_id') |

## Relations

![er](phoenix.projet.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
