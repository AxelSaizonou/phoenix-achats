# phoenix.critere

## Description

Grille pondérée (modèle BMI-BID), poids du PM. US-05, US-16

## Columns

| Name          | Type                     | Default          | Nullable | Children                                                                                    | Parents                                       | Comment |
| ------------- | ------------------------ | ---------------- | -------- | ------------------------------------------------------------------------------------------- | --------------------------------------------- | ------- |
| critere_id    | bigint                   |                  | false    | [phoenix.note](phoenix.note.md) [phoenix.suggestion_note_ia](phoenix.suggestion_note_ia.md) |                                               |         |
| rfq_id        | bigint                   |                  | false    |                                                                                             | [phoenix.rfq](phoenix.rfq.md)                 |         |
| ordre         | smallint                 |                  | false    |                                                                                             |                                               |         |
| libelle       | text                     |                  | false    |                                                                                             |                                               |         |
| poids         | numeric(5,4)             |                  | false    |                                                                                             |                                               |         |
| eliminatoire  | boolean                  | false            | false    |                                                                                             |                                               |         |
| mode_notation | text                     | 'MANUELLE'::text | false    |                                                                                             |                                               |         |
| fixe_par      | bigint                   |                  | false    |                                                                                             | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| fixe_le       | timestamp with time zone | now()            | false    |                                                                                             |                                               |         |

## Constraints

| Name                        | Type        | Definition                                                                    |
| --------------------------- | ----------- | ----------------------------------------------------------------------------- |
| critere_mode_notation_check | CHECK       | CHECK ((mode_notation = ANY (ARRAY['MANUELLE'::text, 'PRIX_RELATIF'::text]))) |
| critere_poids_check         | CHECK       | CHECK (((poids > (0)::numeric) AND (poids <= (1)::numeric)))                  |
| critere_fixe_par_fkey       | FOREIGN KEY | FOREIGN KEY (fixe_par) REFERENCES utilisateur(utilisateur_id)                 |
| critere_rfq_id_fkey         | FOREIGN KEY | FOREIGN KEY (rfq_id) REFERENCES rfq(rfq_id)                                   |
| critere_pkey                | PRIMARY KEY | PRIMARY KEY (critere_id)                                                      |
| critere_rfq_id_libelle_key  | UNIQUE      | UNIQUE (rfq_id, libelle)                                                      |
| critere_rfq_id_ordre_key    | UNIQUE      | UNIQUE (rfq_id, ordre)                                                        |

## Indexes

| Name                       | Definition                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| critere_pkey               | CREATE UNIQUE INDEX critere_pkey ON phoenix.critere USING btree (critere_id)                    |
| critere_rfq_id_libelle_key | CREATE UNIQUE INDEX critere_rfq_id_libelle_key ON phoenix.critere USING btree (rfq_id, libelle) |
| critere_rfq_id_ordre_key   | CREATE UNIQUE INDEX critere_rfq_id_ordre_key ON phoenix.critere USING btree (rfq_id, ordre)     |

## Triggers

| Name       | Definition                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT OR UPDATE ON phoenix.critere FOR EACH ROW EXECUTE FUNCTION trg_auteur('fixe_par')                   |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT OR DELETE OR UPDATE ON phoenix.critere FOR EACH ROW EXECUTE FUNCTION trg_critere()                   |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.critere FOR EACH ROW EXECUTE FUNCTION trg_journaliser('critere_id') |

## Relations

![er](phoenix.critere.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
