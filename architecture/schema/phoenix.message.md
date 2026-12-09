# phoenix.message

## Description

Messagerie : général, privé, interne. US-09, US-13 à US-15

## Columns

| Name       | Type                     | Default | Nullable | Children                                                                                                                                                                                  | Parents                                                         | Comment |
| ---------- | ------------------------ | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------- |
| message_id | bigint                   |         | false    | [phoenix.ecart](phoenix.ecart.md) [phoenix.piece_jointe](phoenix.piece_jointe.md) [phoenix.citation_document](phoenix.citation_document.md) [phoenix.lecture_fil](phoenix.lecture_fil.md) |                                                                 |         |
| rfq_id     | bigint                   |         | false    |                                                                                                                                                                                           | [phoenix.rfq](phoenix.rfq.md) [phoenix.offre](phoenix.offre.md) |         |
| offre_id   | bigint                   |         | true     |                                                                                                                                                                                           | [phoenix.offre](phoenix.offre.md)                               |         |
| canal      | text                     |         | false    |                                                                                                                                                                                           |                                                                 |         |
| auteur_id  | bigint                   |         | false    |                                                                                                                                                                                           | [phoenix.utilisateur](phoenix.utilisateur.md)                   |         |
| contenu    | text                     |         | false    |                                                                                                                                                                                           |                                                                 |         |
| envoye_le  | timestamp with time zone | now()   | false    |                                                                                                                                                                                           |                                                                 |         |

## Constraints

| Name                         | Type        | Definition                                                                     |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------ |
| message_canal_check          | CHECK       | CHECK ((canal = ANY (ARRAY['GENERAL'::text, 'PRIVE'::text, 'INTERNE'::text]))) |
| message_check                | CHECK       | CHECK (((canal = 'GENERAL'::text) = (offre_id IS NULL)))                       |
| message_contenu_check        | CHECK       | CHECK ((length(TRIM(BOTH FROM contenu)) > 0))                                  |
| message_auteur_id_fkey       | FOREIGN KEY | FOREIGN KEY (auteur_id) REFERENCES utilisateur(utilisateur_id)                 |
| message_rfq_id_fkey          | FOREIGN KEY | FOREIGN KEY (rfq_id) REFERENCES rfq(rfq_id)                                    |
| message_offre_id_rfq_id_fkey | FOREIGN KEY | FOREIGN KEY (offre_id, rfq_id) REFERENCES offre(offre_id, rfq_id)              |
| message_pkey                 | PRIMARY KEY | PRIMARY KEY (message_id)                                                       |

## Indexes

| Name                 | Definition                                                                   |
| -------------------- | ---------------------------------------------------------------------------- |
| message_pkey         | CREATE UNIQUE INDEX message_pkey ON phoenix.message USING btree (message_id) |
| message_offre_id_idx | CREATE INDEX message_offre_id_idx ON phoenix.message USING btree (offre_id)  |
| message_rfq_id_idx   | CREATE INDEX message_rfq_id_idx ON phoenix.message USING btree (rfq_id)      |

## Triggers

| Name       | Definition                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.message FOR EACH ROW EXECUTE FUNCTION trg_auteur('auteur_id')                            |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT ON phoenix.message FOR EACH ROW EXECUTE FUNCTION trg_message()                                       |
| z_fige     | CREATE TRIGGER z_fige BEFORE DELETE OR UPDATE ON phoenix.message FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable()                       |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.message FOR EACH ROW EXECUTE FUNCTION trg_journaliser('message_id') |
| d_alerte   | CREATE TRIGGER d_alerte AFTER INSERT ON phoenix.message FOR EACH ROW EXECUTE FUNCTION trg_alerter_clarification()                         |

## Relations

![er](phoenix.message.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
