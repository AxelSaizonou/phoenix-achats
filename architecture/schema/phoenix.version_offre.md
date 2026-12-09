# phoenix.version_offre

## Description

V0, révisions, version finale ; PDF d'origine. US-10, US-12, US-14, US-18

## Columns

| Name        | Type                     | Default | Nullable | Children                                                                                                                                                                                                                                                                                                                                                                                                                      | Parents                                       | Comment |
| ----------- | ------------------------ | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------- |
| version_id  | bigint                   |         | false    | [phoenix.piece_offre](phoenix.piece_offre.md) [phoenix.valeur_extraite](phoenix.valeur_extraite.md) [phoenix.valeur_offre](phoenix.valeur_offre.md) [phoenix.ecart](phoenix.ecart.md) [phoenix.note](phoenix.note.md) [phoenix.prix_normalise](phoenix.prix_normalise.md) [phoenix.ligne_prix](phoenix.ligne_prix.md) [phoenix.analyse_ia](phoenix.analyse_ia.md) [phoenix.suggestion_note_ia](phoenix.suggestion_note_ia.md) |                                               |         |
| offre_id    | bigint                   |         | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               | [phoenix.offre](phoenix.offre.md)             |         |
| numero      | integer                  |         | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               |                                               |         |
| fichier_id  | bigint                   |         | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               | [phoenix.fichier](phoenix.fichier.md)         |         |
| est_finale  | boolean                  | false   | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               |                                               |         |
| deposee_par | bigint                   |         | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               | [phoenix.utilisateur](phoenix.utilisateur.md) |         |
| deposee_le  | timestamp with time zone | now()   | false    |                                                                                                                                                                                                                                                                                                                                                                                                                               |                                               |         |
| indice_rfq  | integer                  |         | true     |                                                                                                                                                                                                                                                                                                                                                                                                                               |                                               |         |

## Constraints

| Name                              | Type        | Definition                                                       |
| --------------------------------- | ----------- | ---------------------------------------------------------------- |
| version_offre_numero_check        | CHECK       | CHECK ((numero >= 0))                                            |
| version_offre_deposee_par_fkey    | FOREIGN KEY | FOREIGN KEY (deposee_par) REFERENCES utilisateur(utilisateur_id) |
| version_offre_fichier_id_fkey     | FOREIGN KEY | FOREIGN KEY (fichier_id) REFERENCES fichier(fichier_id)          |
| version_offre_offre_id_fkey       | FOREIGN KEY | FOREIGN KEY (offre_id) REFERENCES offre(offre_id)                |
| version_offre_pkey                | PRIMARY KEY | PRIMARY KEY (version_id)                                         |
| version_offre_fichier_id_key      | UNIQUE      | UNIQUE (fichier_id)                                              |
| version_offre_offre_id_numero_key | UNIQUE      | UNIQUE (offre_id, numero)                                        |

## Indexes

| Name                              | Definition                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| version_offre_pkey                | CREATE UNIQUE INDEX version_offre_pkey ON phoenix.version_offre USING btree (version_id)                      |
| version_offre_fichier_id_key      | CREATE UNIQUE INDEX version_offre_fichier_id_key ON phoenix.version_offre USING btree (fichier_id)            |
| version_offre_offre_id_numero_key | CREATE UNIQUE INDEX version_offre_offre_id_numero_key ON phoenix.version_offre USING btree (offre_id, numero) |
| version_une_seule_finale          | CREATE UNIQUE INDEX version_une_seule_finale ON phoenix.version_offre USING btree (offre_id) WHERE est_finale |

## Triggers

| Name       | Definition                                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| a_auteur   | CREATE TRIGGER a_auteur BEFORE INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_auteur('deposee_par')                          |
| b_regle    | CREATE TRIGGER b_regle BEFORE INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_version_offre()                                 |
| c_apres    | CREATE TRIGGER c_apres AFTER INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_version_offre_apres()                            |
| bz_chemin  | CREATE TRIGGER bz_chemin BEFORE INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_chemin()                                      |
| c_travaux  | CREATE TRIGGER c_travaux AFTER INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_rattachement_travaux()                         |
| z_fige     | CREATE TRIGGER z_fige BEFORE DELETE OR UPDATE ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_non_modifiable()                       |
| zz_journal | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_journaliser('version_id') |
| d_notifier | CREATE TRIGGER d_notifier AFTER INSERT ON phoenix.version_offre FOR EACH ROW EXECUTE FUNCTION trg_notifier_offre_deposee()                      |

## Relations

![er](phoenix.version_offre.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
