# phoenix.package

## Description

Package (ex. MOT-01) : budget, panel, RFQ. US-01, US-04

## Columns

| Name           | Type                     | Default                | Nullable | Children                                                                                                                                                                                          | Parents                                         | Comment |
| -------------- | ------------------------ | ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| package_id     | bigint                   |                        | false    | [phoenix.composant](phoenix.composant.md) [phoenix.panel](phoenix.panel.md) [phoenix.document](phoenix.document.md) [phoenix.rfq](phoenix.rfq.md) [phoenix.import_liste](phoenix.import_liste.md) |                                                 |         |
| projet_id      | bigint                   |                        | false    | [phoenix.composant](phoenix.composant.md) [phoenix.document](phoenix.document.md) [phoenix.import_liste](phoenix.import_liste.md)                                                                 | [phoenix.projet](phoenix.projet.md)             |         |
| code_package   | text                     |                        | false    |                                                                                                                                                                                                   |                                                 |         |
| type_package   | text                     |                        | true     |                                                                                                                                                                                                   | [phoenix.type_package](phoenix.type_package.md) |         |
| nom            | text                     |                        | false    |                                                                                                                                                                                                   |                                                 |         |
| budget_min_eur | numeric(14,2)            |                        | true     |                                                                                                                                                                                                   |                                                 |         |
| budget_max_eur | numeric(14,2)            |                        | true     |                                                                                                                                                                                                   |                                                 |         |
| statut         | text                     | 'EN_PREPARATION'::text | false    |                                                                                                                                                                                                   |                                                 |         |
| cree_par       | bigint                   |                        | false    |                                                                                                                                                                                                   | [phoenix.utilisateur](phoenix.utilisateur.md)   |         |
| cree_le        | timestamp with time zone | now()                  | false    |                                                                                                                                                                                                   |                                                 |         |

## Constraints

| Name                               | Type        | Definition                                                                                                                           |
| ---------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| package_budget_max_eur_check       | CHECK       | CHECK ((budget_max_eur >= (0)::numeric))                                                                                             |
| package_budget_min_eur_check       | CHECK       | CHECK ((budget_min_eur >= (0)::numeric))                                                                                             |
| package_check                      | CHECK       | CHECK (((budget_min_eur IS NULL) OR (budget_max_eur IS NULL) OR (budget_min_eur <= budget_max_eur)))                                 |
| package_statut_check               | CHECK       | CHECK ((statut = ANY (ARRAY['EN_PREPARATION'::text, 'EN_CONSULTATION'::text, 'ATTRIBUE'::text, 'COMMANDE'::text, 'CLOTURE'::text]))) |
| package_type_package_fkey          | FOREIGN KEY | FOREIGN KEY (type_package) REFERENCES type_package(code)                                                                             |
| package_cree_par_fkey              | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                                        |
| package_projet_id_fkey             | FOREIGN KEY | FOREIGN KEY (projet_id) REFERENCES projet(projet_id)                                                                                 |
| package_pkey                       | PRIMARY KEY | PRIMARY KEY (package_id)                                                                                                             |
| package_projet_id_code_package_key | UNIQUE      | UNIQUE (projet_id, code_package)                                                                                                     |
| package_package_id_projet_id_key   | UNIQUE      | UNIQUE (package_id, projet_id)                                                                                                       |

## Indexes

| Name                               | Definition                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| package_pkey                       | CREATE UNIQUE INDEX package_pkey ON phoenix.package USING btree (package_id)                                    |
| package_projet_id_code_package_key | CREATE UNIQUE INDEX package_projet_id_code_package_key ON phoenix.package USING btree (projet_id, code_package) |
| package_package_id_projet_id_key   | CREATE UNIQUE INDEX package_package_id_projet_id_key ON phoenix.package USING btree (package_id, projet_id)     |

## Triggers

| Name              | Definition                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.package FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                             |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.package FOR EACH ROW EXECUTE FUNCTION trg_package()                             |
| b_identifiant     | CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON phoenix.package FOR EACH ROW EXECUTE FUNCTION trg_identifiant_package()           |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.package FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                     |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.package FOR EACH ROW EXECUTE FUNCTION trg_journaliser('package_id') |

## Relations

![er](phoenix.package.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
