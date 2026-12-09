# phoenix.session_edition

## Description

Modification en ligne d'un document Word ou Excel de travail interne, à plusieurs, dans l'éditeur intégré (OnlyOffice) ; une session ouverte par document, figée en nouvelle révision ou abandonnée ; jamais supprimée (R-07, E-182)

## Columns

| Name               | Type                     | Default         | Nullable | Children | Parents                                                   | Comment                                                                                              |
| ------------------ | ------------------------ | --------------- | -------- | -------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| session_id         | bigint                   |                 | false    |          |                                                           |                                                                                                      |
| document_id        | bigint                   |                 | false    |          | [phoenix.document](phoenix.document.md)                   |                                                                                                      |
| projet_id          | bigint                   |                 | false    |          | [phoenix.projet](phoenix.projet.md)                       |                                                                                                      |
| revision_source_id | bigint                   |                 | false    |          | [phoenix.revision_document](phoenix.revision_document.md) |                                                                                                      |
| editeur            | text                     |                 | false    |          |                                                           | Choisi par la base : INTEGRE (OnlyOffice hébergé par Phoenix), SharePoint abandonné le 03/12 (E-182) |
| reference_externe  | text                     |                 | true     |          |                                                           | Clé du document dans l'éditeur intégré, posée une seule fois par l'API                               |
| statut             | text                     | 'OUVERTE'::text | false    |          |                                                           |                                                                                                      |
| ouverte_par        | bigint                   |                 | false    |          | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                      |
| ouverte_le         | timestamp with time zone | now()           | false    |          |                                                           |                                                                                                      |
| fermee_par         | bigint                   |                 | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md)             |                                                                                                      |
| fermee_le          | timestamp with time zone |                 | true     |          |                                                           |                                                                                                      |
| motif_abandon      | text                     |                 | true     |          |                                                           |                                                                                                      |
| revision_creee_id  | bigint                   |                 | true     |          | [phoenix.revision_document](phoenix.revision_document.md) |                                                                                                      |

## Constraints

| Name                                    | Type        | Definition                                                                         |
| --------------------------------------- | ----------- | ---------------------------------------------------------------------------------- |
| session_edition_check                   | CHECK       | CHECK (((statut = 'OUVERTE'::text) = (fermee_le IS NULL)))                         |
| session_edition_check1                  | CHECK       | CHECK (((statut = 'OUVERTE'::text) = (fermee_par IS NULL)))                        |
| session_edition_check2                  | CHECK       | CHECK (((statut = 'FIGEE'::text) = (revision_creee_id IS NOT NULL)))               |
| session_edition_editeur_check           | CHECK       | CHECK ((editeur = 'INTEGRE'::text))                                                |
| session_edition_reference_externe_check | CHECK       | CHECK (((length(reference_externe) >= 1) AND (length(reference_externe) <= 500)))  |
| session_edition_statut_check            | CHECK       | CHECK ((statut = ANY (ARRAY['OUVERTE'::text, 'FIGEE'::text, 'ABANDONNEE'::text]))) |
| session_edition_fermee_par_fkey         | FOREIGN KEY | FOREIGN KEY (fermee_par) REFERENCES utilisateur(utilisateur_id)                    |
| session_edition_ouverte_par_fkey        | FOREIGN KEY | FOREIGN KEY (ouverte_par) REFERENCES utilisateur(utilisateur_id)                   |
| session_edition_projet_id_fkey          | FOREIGN KEY | FOREIGN KEY (projet_id) REFERENCES projet(projet_id)                               |
| session_edition_document_id_fkey        | FOREIGN KEY | FOREIGN KEY (document_id) REFERENCES document(document_id)                         |
| session_edition_revision_creee_id_fkey  | FOREIGN KEY | FOREIGN KEY (revision_creee_id) REFERENCES revision_document(revision_id)          |
| session_edition_revision_source_id_fkey | FOREIGN KEY | FOREIGN KEY (revision_source_id) REFERENCES revision_document(revision_id)         |
| session_edition_pkey                    | PRIMARY KEY | PRIMARY KEY (session_id)                                                           |
| session_edition_revision_creee_id_key   | UNIQUE      | UNIQUE (revision_creee_id)                                                         |

## Indexes

| Name                                  | Definition                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| session_edition_pkey                  | CREATE UNIQUE INDEX session_edition_pkey ON phoenix.session_edition USING btree (session_id)                                          |
| session_edition_revision_creee_id_key | CREATE UNIQUE INDEX session_edition_revision_creee_id_key ON phoenix.session_edition USING btree (revision_creee_id)                  |
| session_edition_une_ouverte           | CREATE UNIQUE INDEX session_edition_une_ouverte ON phoenix.session_edition USING btree (document_id) WHERE (statut = 'OUVERTE'::text) |
| session_edition_document              | CREATE INDEX session_edition_document ON phoenix.session_edition USING btree (document_id)                                            |
| session_edition_projet                | CREATE INDEX session_edition_projet ON phoenix.session_edition USING btree (projet_id)                                                |
| session_edition_source                | CREATE INDEX session_edition_source ON phoenix.session_edition USING btree (revision_source_id)                                       |

## Triggers

| Name              | Definition                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.session_edition FOR EACH ROW EXECUTE FUNCTION trg_auteur('ouverte_par')                          |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.session_edition FOR EACH ROW EXECUTE FUNCTION trg_session_edition()                     |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.session_edition FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                     |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.session_edition FOR EACH ROW EXECUTE FUNCTION trg_journaliser('session_id') |

## Relations

![er](phoenix.session_edition.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
