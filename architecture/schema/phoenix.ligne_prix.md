# phoenix.ligne_prix

## Description

Prix détaillé d'une version d'offre : une ligne par composant ou par frais du package ; montant calculé ; déposé en une fois, jamais modifié (ticket #109, P1-1, v1.33)

## Columns

| Name          | Type                     | Default | Nullable | Extra Definition                                                | Children | Parents                                           | Comment |
| ------------- | ------------------------ | ------- | -------- | --------------------------------------------------------------- | -------- | ------------------------------------------------- | ------- |
| ligne_id      | bigint                   |         | false    |                                                                 |          |                                                   |         |
| version_id    | bigint                   |         | false    |                                                                 |          | [phoenix.version_offre](phoenix.version_offre.md) |         |
| numero        | integer                  |         | false    |                                                                 |          |                                                   |         |
| composant_id  | bigint                   |         | true     |                                                                 |          | [phoenix.composant](phoenix.composant.md)         |         |
| libelle       | text                     |         | false    |                                                                 |          |                                                   |         |
| quantite      | numeric(10,3)            |         | false    |                                                                 |          |                                                   |         |
| prix_unitaire | numeric(14,2)            |         | false    |                                                                 |          |                                                   |         |
| devise        | character(3)             |         | false    |                                                                 |          | [phoenix.devise](phoenix.devise.md)               |         |
| montant       | numeric(20,2)            |         | true     | GENERATED ALWAYS AS round((quantite * prix_unitaire), 2) STORED |          |                                                   |         |
| cree_par      | bigint                   |         | false    |                                                                 |          | [phoenix.utilisateur](phoenix.utilisateur.md)     |         |
| cree_le       | timestamp with time zone | now()   | false    |                                                                 |          |                                                   |         |

## Constraints

| Name                             | Type        | Definition                                                                                    |
| -------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| ligne_prix_libelle_check         | CHECK       | CHECK (((length(TRIM(BOTH FROM libelle)) >= 1) AND (length(TRIM(BOTH FROM libelle)) <= 300))) |
| ligne_prix_numero_check          | CHECK       | CHECK (((numero >= 1) AND (numero <= 500)))                                                   |
| ligne_prix_prix_unitaire_check   | CHECK       | CHECK ((prix_unitaire >= (0)::numeric))                                                       |
| ligne_prix_quantite_check        | CHECK       | CHECK ((quantite > (0)::numeric))                                                             |
| ligne_prix_devise_fkey           | FOREIGN KEY | FOREIGN KEY (devise) REFERENCES devise(code)                                                  |
| ligne_prix_cree_par_fkey         | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                 |
| ligne_prix_composant_id_fkey     | FOREIGN KEY | FOREIGN KEY (composant_id) REFERENCES composant(composant_id)                                 |
| ligne_prix_version_id_fkey       | FOREIGN KEY | FOREIGN KEY (version_id) REFERENCES version_offre(version_id)                                 |
| ligne_prix_pkey                  | PRIMARY KEY | PRIMARY KEY (ligne_id)                                                                        |
| ligne_prix_version_id_numero_key | UNIQUE      | UNIQUE (version_id, numero)                                                                   |

## Indexes

| Name                             | Definition                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| ligne_prix_pkey                  | CREATE UNIQUE INDEX ligne_prix_pkey ON phoenix.ligne_prix USING btree (ligne_id)                            |
| ligne_prix_version_id_numero_key | CREATE UNIQUE INDEX ligne_prix_version_id_numero_key ON phoenix.ligne_prix USING btree (version_id, numero) |
| ligne_prix_composant             | CREATE INDEX ligne_prix_composant ON phoenix.ligne_prix USING btree (composant_id)                          |

## Triggers

| Name     | Definition                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.ligne_prix FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                                    |
| b_regle  | CREATE TRIGGER b_regle BEFORE INSERT OR DELETE OR UPDATE ON phoenix.ligne_prix FOR EACH ROW EXECUTE FUNCTION trg_ligne_prix()                       |
| c_lot    | CREATE TRIGGER c_lot AFTER INSERT ON phoenix.ligne_prix REFERENCING NEW TABLE AS nouvelles FOR EACH STATEMENT EXECUTE FUNCTION trg_ligne_prix_lot() |

## Relations

![er](phoenix.ligne_prix.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
