# phoenix.organisation

## Description

Orvaine, fournisseurs, client final, EPC. US-01, US-04

## Columns

| Name              | Type                     | Default | Nullable | Children                                                                                                                                                                                                                                                                                                                    | Parents                                       | Comment |
| ----------------- | ------------------------ | ------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------- |
| organisation_id   | bigint                   |         | false    | [phoenix.utilisateur](phoenix.utilisateur.md) [phoenix.projet](phoenix.projet.md) [phoenix.panel](phoenix.panel.md) [phoenix.reference_externe](phoenix.reference_externe.md) [phoenix.invitation](phoenix.invitation.md) [phoenix.offre](phoenix.offre.md) [phoenix.commentaire_document](phoenix.commentaire_document.md) |                                               |         |
| nom               | text                     |         | false    |                                                                                                                                                                                                                                                                                                                             |                                               |         |
| type_organisation | text                     |         | false    |                                                                                                                                                                                                                                                                                                                             |                                               |         |
| pays              | character(2)             |         | true     |                                                                                                                                                                                                                                                                                                                             |                                               |         |
| numero_tva        | text                     |         | true     |                                                                                                                                                                                                                                                                                                                             |                                               |         |
| actif             | boolean                  | true    | false    |                                                                                                                                                                                                                                                                                                                             |                                               |         |
| cree_par          | bigint                   |         | true     |                                                                                                                                                                                                                                                                                                                             | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| cree_le           | timestamp with time zone | now()   | false    |                                                                                                                                                                                                                                                                                                                             |                                               |         |

## Constraints

| Name                                   | Type        | Definition                                                                                                 |
| -------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------- |
| organisation_type_organisation_check   | CHECK       | CHECK ((type_organisation = ANY (ARRAY['ORVAINE'::text, 'FOURNISSEUR'::text, 'CLIENT'::text, 'EPC'::text]))) |
| organisation_pkey                      | PRIMARY KEY | PRIMARY KEY (organisation_id)                                                                              |
| organisation_nom_type_organisation_key | UNIQUE      | UNIQUE (nom, type_organisation)                                                                            |
| organisation_cree_par_fkey             | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                              |

## Indexes

| Name                                   | Definition                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| organisation_pkey                      | CREATE UNIQUE INDEX organisation_pkey ON phoenix.organisation USING btree (organisation_id)                             |
| organisation_nom_type_organisation_key | CREATE UNIQUE INDEX organisation_nom_type_organisation_key ON phoenix.organisation USING btree (nom, type_organisation) |

## Triggers

| Name              | Definition                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.organisation FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par', 'installation')                  |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.organisation FOR EACH ROW EXECUTE FUNCTION trg_organisation()                             |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.organisation FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                          |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.organisation FOR EACH ROW EXECUTE FUNCTION trg_journaliser('organisation_id') |

## Relations

![er](phoenix.organisation.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
