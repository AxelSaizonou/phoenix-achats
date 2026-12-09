# phoenix.travail

## Description

File de travaux : antivirus, extraction, import, verrouillage d'archive (E-68, R-DEV-09)

## Columns

| Name         | Type                     | Default            | Nullable | Children | Parents                               | Comment |
| ------------ | ------------------------ | ------------------ | -------- | -------- | ------------------------------------- | ------- |
| travail_id   | bigint                   |                    | false    |          |                                       |         |
| type_travail | text                     |                    | false    |          |                                       |         |
| fichier_id   | bigint                   |                    | true     |          | [phoenix.fichier](phoenix.fichier.md) |         |
| projet_id    | bigint                   |                    | true     |          | [phoenix.projet](phoenix.projet.md)   |         |
| statut       | text                     | 'EN_ATTENTE'::text | false    |          |                                       |         |
| nb_essais    | smallint                 | 0                  | false    |          |                                       |         |
| executant    | text                     |                    | true     |          |                                       |         |
| cree_le      | timestamp with time zone | now()              | false    |          |                                       |         |
| pris_le      | timestamp with time zone |                    | true     |          |                                       |         |
| termine_le   | timestamp with time zone |                    | true     |          |                                       |         |
| message      | text                     |                    | true     |          |                                       |         |
| rfq_id       | bigint                   |                    | true     |          | [phoenix.rfq](phoenix.rfq.md)         |         |

## Constraints

| Name                       | Type        | Definition                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| travail_check              | CHECK       | CHECK ((((type_travail = 'VERROUILLAGE_ARCHIVE'::text) AND (projet_id IS NOT NULL) AND (fichier_id IS NULL) AND (rfq_id IS NULL)) OR ((type_travail = ANY (ARRAY['SUGGESTION_NOTES_IA'::text, 'EXPLICATION_CLASSEMENT_IA'::text])) AND (rfq_id IS NOT NULL) AND (fichier_id IS NULL)) OR ((type_travail <> ALL (ARRAY['VERROUILLAGE_ARCHIVE'::text, 'SUGGESTION_NOTES_IA'::text, 'EXPLICATION_CLASSEMENT_IA'::text])) AND (fichier_id IS NOT NULL) AND (rfq_id IS NULL)))) |
| travail_nb_essais_check    | CHECK       | CHECK (((nb_essais >= 0) AND (nb_essais <= 3)))                                                                                                                                                                                                                                                                                                                                                                                                                            |
| travail_statut_check       | CHECK       | CHECK ((statut = ANY (ARRAY['EN_ATTENTE'::text, 'EN_COURS'::text, 'TERMINE'::text, 'EN_ERREUR'::text])))                                                                                                                                                                                                                                                                                                                                                                   |
| travail_type_travail_check | CHECK       | CHECK ((type_travail = ANY (ARRAY['ANTIVIRUS'::text, 'EXTRACTION_OFFRE'::text, 'IMPORT_DATASHEET'::text, 'IMPORT_LISTE_COMPOSANTS'::text, 'VERROUILLAGE_ARCHIVE'::text, 'SUGGESTION_NOTES_IA'::text, 'EXPLICATION_CLASSEMENT_IA'::text])))                                                                                                                                                                                                                                 |
| travail_projet_id_fkey     | FOREIGN KEY | FOREIGN KEY (projet_id) REFERENCES projet(projet_id)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| travail_fichier_id_fkey    | FOREIGN KEY | FOREIGN KEY (fichier_id) REFERENCES fichier(fichier_id)                                                                                                                                                                                                                                                                                                                                                                                                                    |
| travail_rfq_id_fkey        | FOREIGN KEY | FOREIGN KEY (rfq_id) REFERENCES rfq(rfq_id)                                                                                                                                                                                                                                                                                                                                                                                                                                |
| travail_pkey               | PRIMARY KEY | PRIMARY KEY (travail_id)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Indexes

| Name                      | Definition                                                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| travail_pkey              | CREATE UNIQUE INDEX travail_pkey ON phoenix.travail USING btree (travail_id)                                                                                                                          |
| travail_a_faire           | CREATE INDEX travail_a_faire ON phoenix.travail USING btree (type_travail, cree_le) WHERE (statut = 'EN_ATTENTE'::text)                                                                               |
| travail_un_seul_actif     | CREATE UNIQUE INDEX travail_un_seul_actif ON phoenix.travail USING btree (type_travail, fichier_id) WHERE ((statut = ANY (ARRAY['EN_ATTENTE'::text, 'EN_COURS'::text])) AND (fichier_id IS NOT NULL)) |
| travail_un_seul_actif_rfq | CREATE UNIQUE INDEX travail_un_seul_actif_rfq ON phoenix.travail USING btree (type_travail, rfq_id) WHERE ((statut = ANY (ARRAY['EN_ATTENTE'::text, 'EN_COURS'::text])) AND (rfq_id IS NOT NULL))     |

## Triggers

| Name              | Definition                                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.travail FOR EACH ROW EXECUTE FUNCTION trg_travail()         |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.travail FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable() |

## Relations

![er](phoenix.travail.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
