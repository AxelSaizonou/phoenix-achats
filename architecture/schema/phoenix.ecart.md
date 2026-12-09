# phoenix.ecart

## Description

Écart à la RFQ, envoyé en canal privé, remplace l'offre commentée (E-36)

## Columns

| Name        | Type                     | Default        | Nullable | Children | Parents                                           | Comment |
| ----------- | ------------------------ | -------------- | -------- | -------- | ------------------------------------------------- | ------- |
| ecart_id    | bigint                   |                | false    |          |                                                   |         |
| version_id  | bigint                   |                | false    |          | [phoenix.version_offre](phoenix.version_offre.md) |         |
| exigence_id | bigint                   |                | true     |          | [phoenix.exigence](phoenix.exigence.md)           |         |
| clause      | text                     |                | false    |          |                                                   |         |
| description | text                     |                | false    |          |                                                   |         |
| gravite     | text                     |                | false    |          |                                                   |         |
| statut      | text                     | 'OUVERT'::text | false    |          |                                                   |         |
| message_id  | bigint                   |                | true     |          | [phoenix.message](phoenix.message.md)             |         |
| commentaire | text                     |                | true     |          |                                                   |         |
| cree_par    | bigint                   |                | false    |          | [phoenix.utilisateur](phoenix.utilisateur.md)     |         |
| cree_le     | timestamp with time zone | now()          | false    |          |                                                   |         |
| traite_par  | bigint                   |                | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md)     |         |
| traite_le   | timestamp with time zone |                | true     |          |                                                   |         |

## Constraints

| Name                   | Type        | Definition                                                                                                    |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| ecart_gravite_check    | CHECK       | CHECK ((gravite = ANY (ARRAY['BLOQUANT'::text, 'MAJEUR'::text, 'MINEUR'::text])))                             |
| ecart_statut_check     | CHECK       | CHECK ((statut = ANY (ARRAY['OUVERT'::text, 'ENVOYE'::text, 'LEVE'::text, 'ACCEPTE'::text, 'REFUSE'::text]))) |
| ecart_cree_par_fkey    | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                 |
| ecart_traite_par_fkey  | FOREIGN KEY | FOREIGN KEY (traite_par) REFERENCES utilisateur(utilisateur_id)                                               |
| ecart_exigence_id_fkey | FOREIGN KEY | FOREIGN KEY (exigence_id) REFERENCES exigence(exigence_id)                                                    |
| ecart_version_id_fkey  | FOREIGN KEY | FOREIGN KEY (version_id) REFERENCES version_offre(version_id)                                                 |
| ecart_pkey             | PRIMARY KEY | PRIMARY KEY (ecart_id)                                                                                        |
| ecart_message_id_fkey  | FOREIGN KEY | FOREIGN KEY (message_id) REFERENCES message(message_id)                                                       |

## Indexes

| Name                 | Definition                                                                  |
| -------------------- | --------------------------------------------------------------------------- |
| ecart_pkey           | CREATE UNIQUE INDEX ecart_pkey ON phoenix.ecart USING btree (ecart_id)      |
| ecart_version_id_idx | CREATE INDEX ecart_version_id_idx ON phoenix.ecart USING btree (version_id) |

## Triggers

| Name               | Definition                                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur           | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.ecart FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                                          |
| b_regle            | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.ecart FOR EACH ROW EXECUTE FUNCTION trg_ecart()                                            |
| z_non_supprimable  | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.ecart FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                                  |
| zz_journal         | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.ecart FOR EACH ROW EXECUTE FUNCTION trg_journaliser('ecart_id')                |
| c_exigence_interne | CREATE TRIGGER c_exigence_interne BEFORE INSERT OR UPDATE OF exigence_id ON phoenix.ecart FOR EACH ROW EXECUTE FUNCTION trg_ecart_exigence_interne() |

## Relations

![er](phoenix.ecart.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
