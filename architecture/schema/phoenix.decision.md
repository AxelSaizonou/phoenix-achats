# phoenix.decision

## Description

Présélection puis attribution, validations imposées par la base. US-17, US-19

## Columns

| Name                    | Type                     | Default          | Nullable | Children | Parents                                       | Comment |
| ----------------------- | ------------------------ | ---------------- | -------- | -------- | --------------------------------------------- | ------- |
| decision_id             | bigint                   |                  | false    |          |                                               |         |
| rfq_id                  | bigint                   |                  | false    |          | [phoenix.offre](phoenix.offre.md)             |         |
| offre_id                | bigint                   |                  | false    |          | [phoenix.offre](phoenix.offre.md)             |         |
| type_decision           | text                     |                  | false    |          |                                               |         |
| statut                  | text                     | 'PROPOSEE'::text | false    |          |                                               |         |
| justification           | text                     |                  | false    |          |                                               |         |
| proposee_par            | bigint                   |                  | false    |          | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| proposee_le             | timestamp with time zone | now()            | false    |          |                                               |         |
| validee_ing_par         | bigint                   |                  | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| validee_ing_le          | timestamp with time zone |                  | true     |          |                                               |         |
| validee_pm_par          | bigint                   |                  | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| validee_pm_le           | timestamp with time zone |                  | true     |          |                                               |         |
| commentaire_pm          | text                     |                  | true     |          |                                               |         |
| derogation_incompletude | text                     |                  | true     |          |                                               |         |

## Constraints

| Name                          | Type        | Definition                                                                                                                            |
| ----------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| decision_check                | CHECK       | CHECK (((statut <> 'REVISION_DEMANDEE'::text) OR (commentaire_pm IS NOT NULL)))                                                       |
| decision_check1               | CHECK       | CHECK (((validee_pm_par IS NULL) OR (validee_ing_par IS NULL) OR (validee_pm_par <> validee_ing_par)))                                |
| decision_statut_check         | CHECK       | CHECK ((statut = ANY (ARRAY['PROPOSEE'::text, 'VALIDEE_ING'::text, 'REVISION_DEMANDEE'::text, 'VALIDEE'::text, 'ABANDONNEE'::text]))) |
| decision_type_decision_check  | CHECK       | CHECK ((type_decision = ANY (ARRAY['PRESELECTION'::text, 'ATTRIBUTION'::text])))                                                      |
| decision_proposee_par_fkey    | FOREIGN KEY | FOREIGN KEY (proposee_par) REFERENCES utilisateur(utilisateur_id)                                                                     |
| decision_validee_ing_par_fkey | FOREIGN KEY | FOREIGN KEY (validee_ing_par) REFERENCES utilisateur(utilisateur_id)                                                                  |
| decision_validee_pm_par_fkey  | FOREIGN KEY | FOREIGN KEY (validee_pm_par) REFERENCES utilisateur(utilisateur_id)                                                                   |
| decision_offre_id_rfq_id_fkey | FOREIGN KEY | FOREIGN KEY (offre_id, rfq_id) REFERENCES offre(offre_id, rfq_id)                                                                     |
| decision_pkey                 | PRIMARY KEY | PRIMARY KEY (decision_id)                                                                                                             |

## Indexes

| Name                             | Definition                                                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| decision_pkey                    | CREATE UNIQUE INDEX decision_pkey ON phoenix.decision USING btree (decision_id)                                                                                             |
| decision_une_attribution         | CREATE UNIQUE INDEX decision_une_attribution ON phoenix.decision USING btree (rfq_id) WHERE ((type_decision = 'ATTRIBUTION'::text) AND (statut = 'VALIDEE'::text))          |
| decision_une_preselection_active | CREATE UNIQUE INDEX decision_une_preselection_active ON phoenix.decision USING btree (rfq_id) WHERE ((type_decision = 'PRESELECTION'::text) AND (statut = 'VALIDEE'::text)) |
| decision_offre_id_idx            | CREATE INDEX decision_offre_id_idx ON phoenix.decision USING btree (offre_id)                                                                                               |

## Triggers

| Name              | Definition                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur          | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.decision FOR EACH ROW EXECUTE FUNCTION trg_auteur('proposee_par')                          |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.decision FOR EACH ROW EXECUTE FUNCTION trg_decision()                             |
| c_apres           | CREATE TRIGGER c_apres AFTER UPDATE ON phoenix.decision FOR EACH ROW EXECUTE FUNCTION trg_decision_effets()                                 |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.decision FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                      |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.decision FOR EACH ROW EXECUTE FUNCTION trg_journaliser('decision_id') |

## Relations

![er](phoenix.decision.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
