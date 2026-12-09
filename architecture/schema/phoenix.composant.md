# phoenix.composant

## Description

Une ligne par tag physique ; nature équipement, composant ou instrument. US-02, US-24, C-01, C-02

## Columns

| Name             | Type                     | Default            | Nullable | Extra Definition                                        | Children                                                                                                                                                                                                                                                          | Parents                                             | Comment                                                                         |
| ---------------- | ------------------------ | ------------------ | -------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| composant_id     | bigint                   |                    | false    |                                                         | [phoenix.document_composant](phoenix.document_composant.md) [phoenix.alias_composant](phoenix.alias_composant.md) [phoenix.exigence](phoenix.exigence.md) [phoenix.import_liste_ligne](phoenix.import_liste_ligne.md) [phoenix.ligne_prix](phoenix.ligne_prix.md) |                                                     |                                                                                 |
| package_id       | bigint                   |                    | false    |                                                         |                                                                                                                                                                                                                                                                   | [phoenix.package](phoenix.package.md)               |                                                                                 |
| projet_id        | bigint                   |                    | false    |                                                         | [phoenix.document_composant](phoenix.document_composant.md) [phoenix.alias_composant](phoenix.alias_composant.md) [phoenix.exigence](phoenix.exigence.md)                                                                                                         | [phoenix.package](phoenix.package.md)               |                                                                                 |
| nature           | text                     | 'EQUIPEMENT'::text | false    |                                                         |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |
| tag              | text                     |                    | true     |                                                         |                                                                                                                                                                                                                                                                   |                                                     | Écriture de la convention maîtresse du projet, facultative à la création (E-98) |
| designation      | text                     |                    | false    |                                                         |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |
| tag_norm         | text                     |                    | true     | GENERATED ALWAYS AS normaliser_code(tag) STORED         |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |
| designation_norm | text                     |                    | true     | GENERATED ALWAYS AS normaliser_code(designation) STORED |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |
| type_composant   | text                     |                    | true     |                                                         |                                                                                                                                                                                                                                                                   | [phoenix.type_composant](phoenix.type_composant.md) |                                                                                 |
| cree_par         | bigint                   |                    | false    |                                                         |                                                                                                                                                                                                                                                                   | [phoenix.utilisateur](phoenix.utilisateur.md)       |                                                                                 |
| cree_le          | timestamp with time zone | now()              | false    |                                                         |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |
| reference        | text                     |                    | false    |                                                         |                                                                                                                                                                                                                                                                   |                                                     | Identifiant lisible généré par Phoenix, jamais modifié (E-97, DV-02)            |
| reference_norm   | text                     |                    | true     | GENERATED ALWAYS AS normaliser_code(reference) STORED   |                                                                                                                                                                                                                                                                   |                                                     |                                                                                 |

## Constraints

| Name                                 | Type        | Definition                                                                                |
| ------------------------------------ | ----------- | ----------------------------------------------------------------------------------------- |
| composant_nature_check               | CHECK       | CHECK ((nature = ANY (ARRAY['EQUIPEMENT'::text, 'COMPOSANT'::text, 'INSTRUMENT'::text]))) |
| composant_type_composant_fkey        | FOREIGN KEY | FOREIGN KEY (type_composant) REFERENCES type_composant(code)                              |
| composant_cree_par_fkey              | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                             |
| composant_package_id_projet_id_fkey  | FOREIGN KEY | FOREIGN KEY (package_id, projet_id) REFERENCES package(package_id, projet_id)             |
| composant_pkey                       | PRIMARY KEY | PRIMARY KEY (composant_id)                                                                |
| composant_projet_id_tag_key          | UNIQUE      | UNIQUE (projet_id, tag)                                                                   |
| composant_composant_id_projet_id_key | UNIQUE      | UNIQUE (composant_id, projet_id)                                                          |
| composant_reference_unique           | UNIQUE      | UNIQUE (reference)                                                                        |

## Indexes

| Name                                 | Definition                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| composant_pkey                       | CREATE UNIQUE INDEX composant_pkey ON phoenix.composant USING btree (composant_id)                                         |
| composant_projet_id_tag_key          | CREATE UNIQUE INDEX composant_projet_id_tag_key ON phoenix.composant USING btree (projet_id, tag)                          |
| composant_composant_id_projet_id_key | CREATE UNIQUE INDEX composant_composant_id_projet_id_key ON phoenix.composant USING btree (composant_id, projet_id)        |
| composant_reference_unique           | CREATE UNIQUE INDEX composant_reference_unique ON phoenix.composant USING btree (reference)                                |
| composant_tag_normalise              | CREATE UNIQUE INDEX composant_tag_normalise ON phoenix.composant USING btree (projet_id, tag_norm) WHERE (tag IS NOT NULL) |
| composant_reference_norm             | CREATE INDEX composant_reference_norm ON phoenix.composant USING btree (reference_norm)                                    |
| composant_package_id_idx             | CREATE INDEX composant_package_id_idx ON phoenix.composant USING btree (package_id)                                        |

## Triggers

| Name              | Definition                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.composant FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                               |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.composant FOR EACH ROW EXECUTE FUNCTION trg_composant()                             |
| b_identifiant     | CREATE TRIGGER b_identifiant BEFORE INSERT OR UPDATE ON phoenix.composant FOR EACH ROW EXECUTE FUNCTION trg_identifiant_composant()           |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.composant FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                       |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.composant FOR EACH ROW EXECUTE FUNCTION trg_journaliser('composant_id') |

## Relations

![er](phoenix.composant.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
