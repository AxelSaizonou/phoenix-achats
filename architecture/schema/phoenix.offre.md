# phoenix.offre

## Description

Une offre par fournisseur et par RFQ ; statut à transitions contrôlées. US-10, US-21

## Columns

| Name           | Type                     | Default         | Nullable | Children                                                                                                                                                                                                              | Parents                                         | Comment |
| -------------- | ------------------------ | --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| offre_id       | bigint                   |                 | false    | [phoenix.version_offre](phoenix.version_offre.md) [phoenix.decision](phoenix.decision.md) [phoenix.commande](phoenix.commande.md) [phoenix.message](phoenix.message.md) [phoenix.lecture_fil](phoenix.lecture_fil.md) |                                                 |         |
| rfq_id         | bigint                   |                 | false    | [phoenix.decision](phoenix.decision.md) [phoenix.message](phoenix.message.md)                                                                                                                                         | [phoenix.rfq](phoenix.rfq.md)                   |         |
| fournisseur_id | bigint                   |                 | false    |                                                                                                                                                                                                                       | [phoenix.organisation](phoenix.organisation.md) |         |
| statut         | text                     | 'DEPOSEE'::text | false    |                                                                                                                                                                                                                       |                                                 |         |
| cree_par       | bigint                   |                 | false    |                                                                                                                                                                                                                       | [phoenix.utilisateur](phoenix.utilisateur.md)   |         |
| cree_le        | timestamp with time zone | now()           | false    |                                                                                                                                                                                                                       |                                                 |         |

## Constraints

| Name                            | Type        | Definition                                                                                                                                                                                                    |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| offre_statut_check              | CHECK       | CHECK ((statut = ANY (ARRAY['DEPOSEE'::text, 'EN_CLARIFICATION'::text, 'PRESELECTIONNEE'::text, 'EN_NEGOCIATION'::text, 'FINALE_SOUMISE'::text, 'ATTRIBUEE'::text, 'COMMANDEE'::text, 'NON_RETENUE'::text]))) |
| offre_fournisseur_id_fkey       | FOREIGN KEY | FOREIGN KEY (fournisseur_id) REFERENCES organisation(organisation_id)                                                                                                                                         |
| offre_cree_par_fkey             | FOREIGN KEY | FOREIGN KEY (cree_par) REFERENCES utilisateur(utilisateur_id)                                                                                                                                                 |
| offre_rfq_id_fkey               | FOREIGN KEY | FOREIGN KEY (rfq_id) REFERENCES rfq(rfq_id)                                                                                                                                                                   |
| offre_pkey                      | PRIMARY KEY | PRIMARY KEY (offre_id)                                                                                                                                                                                        |
| offre_rfq_id_fournisseur_id_key | UNIQUE      | UNIQUE (rfq_id, fournisseur_id)                                                                                                                                                                               |
| offre_offre_id_rfq_id_key       | UNIQUE      | UNIQUE (offre_id, rfq_id)                                                                                                                                                                                     |

## Indexes

| Name                            | Definition                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| offre_pkey                      | CREATE UNIQUE INDEX offre_pkey ON phoenix.offre USING btree (offre_id)                                    |
| offre_rfq_id_fournisseur_id_key | CREATE UNIQUE INDEX offre_rfq_id_fournisseur_id_key ON phoenix.offre USING btree (rfq_id, fournisseur_id) |
| offre_offre_id_rfq_id_key       | CREATE UNIQUE INDEX offre_offre_id_rfq_id_key ON phoenix.offre USING btree (offre_id, rfq_id)             |
| offre_fournisseur_id_idx        | CREATE INDEX offre_fournisseur_id_idx ON phoenix.offre USING btree (fournisseur_id)                       |

## Triggers

| Name              | Definition                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.offre FOR EACH ROW EXECUTE FUNCTION trg_auteur('cree_par')                             |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.offre FOR EACH ROW EXECUTE FUNCTION trg_offre()                               |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.offre FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                     |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.offre FOR EACH ROW EXECUTE FUNCTION trg_journaliser('offre_id')   |
| c_clarification   | CREATE TRIGGER c_clarification BEFORE UPDATE OF statut ON phoenix.offre FOR EACH ROW EXECUTE FUNCTION trg_clarification_avec_question() |

## Relations

![er](phoenix.offre.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
