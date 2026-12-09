# phoenix.affectation

## Description

Rôle effectif (ING, PM, SAV) d'une personne sur un projet. D-12, C-07

## Columns

| Name                  | Type                     | Default | Nullable | Children | Parents                                       | Comment                                                                                                   |
| --------------------- | ------------------------ | ------- | -------- | -------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| projet_id             | bigint                   |         | false    |          | [phoenix.projet](phoenix.projet.md)           |                                                                                                           |
| utilisateur_id        | bigint                   |         | false    |          | [phoenix.utilisateur](phoenix.utilisateur.md) |                                                                                                           |
| role_code             | text                     |         | false    |          | [phoenix.role](phoenix.role.md)               |                                                                                                           |
| actif                 | boolean                  | true    | false    |          |                                               |                                                                                                           |
| affecte_par           | bigint                   |         | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md) |                                                                                                           |
| affecte_le            | timestamp with time zone | now()   | false    |          |                                               |                                                                                                           |
| responsable_technique | boolean                  | false   | false    |          |                                               | v1.37 · N58 : ING désigné par le PM pour vérifier les documents techniques du projet (un seul par projet) |

## Constraints

| Name                                  | Type        | Definition                                                                     |
| ------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| affectation_responsable_technique_ing | CHECK       | CHECK (((NOT responsable_technique) OR ((role_code = 'ING'::text) AND actif))) |
| affectation_role_code_check           | CHECK       | CHECK ((role_code = ANY (ARRAY['ING'::text, 'PM'::text, 'SAV'::text])))        |
| affectation_role_code_fkey            | FOREIGN KEY | FOREIGN KEY (role_code) REFERENCES role(role_code)                             |
| affectation_affecte_par_fkey          | FOREIGN KEY | FOREIGN KEY (affecte_par) REFERENCES utilisateur(utilisateur_id)               |
| affectation_utilisateur_id_fkey       | FOREIGN KEY | FOREIGN KEY (utilisateur_id) REFERENCES utilisateur(utilisateur_id)            |
| affectation_projet_id_fkey            | FOREIGN KEY | FOREIGN KEY (projet_id) REFERENCES projet(projet_id)                           |
| affectation_pkey                      | PRIMARY KEY | PRIMARY KEY (projet_id, utilisateur_id)                                        |

## Indexes

| Name                                 | Definition                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| affectation_pkey                     | CREATE UNIQUE INDEX affectation_pkey ON phoenix.affectation USING btree (projet_id, utilisateur_id)                                 |
| affectation_utilisateur_id_idx       | CREATE INDEX affectation_utilisateur_id_idx ON phoenix.affectation USING btree (utilisateur_id)                                     |
| affectation_un_responsable_technique | CREATE UNIQUE INDEX affectation_un_responsable_technique ON phoenix.affectation USING btree (projet_id) WHERE responsable_technique |

## Triggers

| Name              | Definition                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.affectation FOR EACH ROW EXECUTE FUNCTION trg_auteur('affecte_par')                              |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.affectation FOR EACH ROW EXECUTE FUNCTION trg_affectation()                             |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.affectation FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                         |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.affectation FOR EACH ROW EXECUTE FUNCTION trg_journaliser('utilisateur_id') |

## Relations

![er](phoenix.affectation.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
