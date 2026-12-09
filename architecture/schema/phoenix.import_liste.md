# phoenix.import_liste

## Columns

| Name        | Type                     | Default            | Nullable | Children                                                    | Parents                                       | Comment |
| ----------- | ------------------------ | ------------------ | -------- | ----------------------------------------------------------- | --------------------------------------------- | ------- |
| import_id   | bigint                   |                    | false    | [phoenix.import_liste_ligne](phoenix.import_liste_ligne.md) |                                               |         |
| package_id  | bigint                   |                    | false    |                                                             | [phoenix.package](phoenix.package.md)         |         |
| projet_id   | bigint                   |                    | false    |                                                             | [phoenix.package](phoenix.package.md)         |         |
| fichier_id  | bigint                   |                    | false    |                                                             | [phoenix.fichier](phoenix.fichier.md)         |         |
| demande_par | bigint                   |                    | false    |                                                             | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| demande_le  | timestamp with time zone | now()              | false    |                                                             |                                               |         |
| statut      | text                     | 'EN_ATTENTE'::text | false    |                                                             |                                               |         |
| message     | text                     |                    | true     |                                                             |                                               |         |
| applique_le | timestamp with time zone |                    | true     |                                                             |                                               |         |

## Constraints

| Name                                   | Type        | Definition                                                                                                          |
| -------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| import_liste_check                     | CHECK       | CHECK (((statut = 'APPLIQUE'::text) = (applique_le IS NOT NULL)))                                                   |
| import_liste_statut_check              | CHECK       | CHECK ((statut = ANY (ARRAY['EN_ATTENTE'::text, 'LU'::text, 'ERREUR'::text, 'APPLIQUE'::text, 'ABANDONNE'::text]))) |
| import_liste_demande_par_fkey          | FOREIGN KEY | FOREIGN KEY (demande_par) REFERENCES utilisateur(utilisateur_id)                                                    |
| import_liste_package_id_projet_id_fkey | FOREIGN KEY | FOREIGN KEY (package_id, projet_id) REFERENCES package(package_id, projet_id)                                       |
| import_liste_fichier_id_fkey           | FOREIGN KEY | FOREIGN KEY (fichier_id) REFERENCES fichier(fichier_id)                                                             |
| import_liste_pkey                      | PRIMARY KEY | PRIMARY KEY (import_id)                                                                                             |
| import_liste_fichier_id_key            | UNIQUE      | UNIQUE (fichier_id)                                                                                                 |

## Indexes

| Name                        | Definition                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| import_liste_pkey           | CREATE UNIQUE INDEX import_liste_pkey ON phoenix.import_liste USING btree (import_id)            |
| import_liste_fichier_id_key | CREATE UNIQUE INDEX import_liste_fichier_id_key ON phoenix.import_liste USING btree (fichier_id) |
| import_liste_package        | CREATE INDEX import_liste_package ON phoenix.import_liste USING btree (package_id)               |

## Triggers

| Name              | Definition                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.import_liste FOR EACH ROW EXECUTE FUNCTION trg_import_liste()                       |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.import_liste FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                    |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.import_liste FOR EACH ROW EXECUTE FUNCTION trg_journaliser('import_id') |

## Relations

![er](phoenix.import_liste.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
