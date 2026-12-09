# phoenix.commande

## Description

Commande enregistrée, non modifiable. US-20, US-21

## Columns

| Name            | Type                     | Default       | Nullable | Extra Definition                                            | Children                                | Parents                                       | Comment |
| --------------- | ------------------------ | ------------- | -------- | ----------------------------------------------------------- | --------------------------------------- | --------------------------------------------- | ------- |
| commande_id     | bigint                   |               | false    |                                                             | [phoenix.document](phoenix.document.md) |                                               |         |
| offre_id        | bigint                   |               | false    |                                                             |                                         | [phoenix.offre](phoenix.offre.md)             |         |
| numero_commande | text                     |               | false    |                                                             |                                         |                                               |         |
| numero_norm     | text                     |               | true     | GENERATED ALWAYS AS normaliser_code(numero_commande) STORED |                                         |                                               |         |
| montant         | numeric(14,2)            |               | false    |                                                             |                                         |                                               |         |
| devise          | character(3)             | 'EUR'::bpchar | false    |                                                             |                                         | [phoenix.devise](phoenix.devise.md)           |         |
| date_commande   | date                     |               | false    |                                                             |                                         |                                               |         |
| fichier_id      | bigint                   |               | false    |                                                             |                                         | [phoenix.fichier](phoenix.fichier.md)         |         |
| enregistree_par | bigint                   |               | false    |                                                             |                                         | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| enregistree_le  | timestamp with time zone | now()         | false    |                                                             |                                         |                                               |         |

## Constraints

| Name                          | Type        | Definition                                                           |
| ----------------------------- | ----------- | -------------------------------------------------------------------- |
| commande_montant_check        | CHECK       | CHECK ((montant > (0)::numeric))                                     |
| commande_devise_fkey          | FOREIGN KEY | FOREIGN KEY (devise) REFERENCES devise(code)                         |
| commande_enregistree_par_fkey | FOREIGN KEY | FOREIGN KEY (enregistree_par) REFERENCES utilisateur(utilisateur_id) |
| commande_fichier_id_fkey      | FOREIGN KEY | FOREIGN KEY (fichier_id) REFERENCES fichier(fichier_id)              |
| commande_offre_id_fkey        | FOREIGN KEY | FOREIGN KEY (offre_id) REFERENCES offre(offre_id)                    |
| commande_pkey                 | PRIMARY KEY | PRIMARY KEY (commande_id)                                            |
| commande_numero_commande_key  | UNIQUE      | UNIQUE (numero_commande)                                             |
| commande_fichier_id_key       | UNIQUE      | UNIQUE (fichier_id)                                                  |

## Indexes

| Name                         | Definition                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| commande_pkey                | CREATE UNIQUE INDEX commande_pkey ON phoenix.commande USING btree (commande_id)                    |
| commande_numero_commande_key | CREATE UNIQUE INDEX commande_numero_commande_key ON phoenix.commande USING btree (numero_commande) |
| commande_fichier_id_key      | CREATE UNIQUE INDEX commande_fichier_id_key ON phoenix.commande USING btree (fichier_id)           |
| commande_offre_id_idx        | CREATE INDEX commande_offre_id_idx ON phoenix.commande USING btree (offre_id)                      |

## Triggers

| Name       | Definition                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_auteur('enregistree_par')                       |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_commande()                                       |
| c_apres    | CREATE TRIGGER c_apres AFTER INSERT ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_commande_apres()                                  |
| bz_chemin  | CREATE TRIGGER bz_chemin BEFORE INSERT ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_chemin()                                       |
| z_fige     | CREATE TRIGGER z_fige BEFORE DELETE OR UPDATE ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable()                        |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.commande FOR EACH ROW EXECUTE FUNCTION trg_journaliser('commande_id') |

## Relations

![er](phoenix.commande.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
