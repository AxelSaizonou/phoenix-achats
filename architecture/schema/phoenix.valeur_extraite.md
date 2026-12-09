# phoenix.valeur_extraite

## Description

Extraction des 7 informations d'en-tête : Python seul, ou IA contrôlée par Python (v1.34) ; toujours validée par l'ING. US-11

## Columns

| Name           | Type                     | Default           | Nullable | Children | Parents                                           | Comment                                                                                       |
| -------------- | ------------------------ | ----------------- | -------- | -------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| valeur_id      | bigint                   |                   | false    |          |                                                   |                                                                                               |
| version_id     | bigint                   |                   | false    |          | [phoenix.version_offre](phoenix.version_offre.md) |                                                                                               |
| champ          | text                     |                   | false    |          |                                                   |                                                                                               |
| trouve         | boolean                  |                   | false    |          |                                                   |                                                                                               |
| valeur_brute   | text                     |                   | true     |          |                                                   |                                                                                               |
| page_source    | integer                  |                   | true     |          |                                                   |                                                                                               |
| valeur_validee | text                     |                   | true     |          |                                                   |                                                                                               |
| statut         | text                     | 'A_VALIDER'::text | false    |          |                                                   |                                                                                               |
| validee_par    | bigint                   |                   | true     |          | [phoenix.utilisateur](phoenix.utilisateur.md)     |                                                                                               |
| validee_le     | timestamp with time zone |                   | true     |          |                                                   |                                                                                               |
| extrait_le     | timestamp with time zone | now()             | false    |          |                                                   |                                                                                               |
| source         | text                     | 'PYTHON'::text    | false    |          |                                                   | Qui a lu la valeur retenue : PYTHON (règles) ou IA (v1.34)                                    |
| controle       | text                     |                   | true     |          |                                                   | Valeur de l'IA seulement : CONCORDANTE si Python lit la même, sinon A_VERIFIER (E-124, v1.34) |
| valeur_python  | text                     |                   | true     |          |                                                   |                                                                                               |
| citation       | text                     |                   | true     |          |                                                   |                                                                                               |

## Constraints

| Name                                 | Type        | Definition                                                                                                                                                     |
| ------------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| valeur_extraite_champ_check          | CHECK       | CHECK ((champ = ANY (ARRAY['FOURNISSEUR'::text, 'REFERENCE'::text, 'DATE_OFFRE'::text, 'PRIX_TOTAL'::text, 'DEVISE'::text, 'INCOTERM'::text, 'DELAI'::text]))) |
| valeur_extraite_check                | CHECK       | CHECK ((trouve OR ((valeur_brute IS NULL) AND (page_source IS NULL))))                                                                                         |
| valeur_extraite_check1               | CHECK       | CHECK (((statut = 'A_VALIDER'::text) OR (validee_par IS NOT NULL)))                                                                                            |
| valeur_extraite_citation             | CHECK       | CHECK ((length(citation) <= 300))                                                                                                                              |
| valeur_extraite_controle             | CHECK       | CHECK ((controle = ANY (ARRAY['CONCORDANTE'::text, 'A_VERIFIER'::text])))                                                                                      |
| valeur_extraite_ia_controlee         | CHECK       | CHECK (((source = 'IA'::text) = (controle IS NOT NULL)))                                                                                                       |
| valeur_extraite_ia_trouvee           | CHECK       | CHECK (((source = 'PYTHON'::text) OR trouve))                                                                                                                  |
| valeur_extraite_page_source_check    | CHECK       | CHECK ((page_source > 0))                                                                                                                                      |
| valeur_extraite_python_seul          | CHECK       | CHECK (((source = 'IA'::text) OR ((valeur_python IS NULL) AND (citation IS NULL))))                                                                            |
| valeur_extraite_source               | CHECK       | CHECK ((source = ANY (ARRAY['PYTHON'::text, 'IA'::text])))                                                                                                     |
| valeur_extraite_statut_check         | CHECK       | CHECK ((statut = ANY (ARRAY['A_VALIDER'::text, 'VALIDEE'::text, 'CORRIGEE'::text])))                                                                           |
| valeur_extraite_valeur_python        | CHECK       | CHECK ((length(valeur_python) <= 200))                                                                                                                         |
| valeur_extraite_validee_par_fkey     | FOREIGN KEY | FOREIGN KEY (validee_par) REFERENCES utilisateur(utilisateur_id)                                                                                               |
| valeur_extraite_version_id_fkey      | FOREIGN KEY | FOREIGN KEY (version_id) REFERENCES version_offre(version_id)                                                                                                  |
| valeur_extraite_pkey                 | PRIMARY KEY | PRIMARY KEY (valeur_id)                                                                                                                                        |
| valeur_extraite_version_id_champ_key | UNIQUE      | UNIQUE (version_id, champ)                                                                                                                                     |

## Indexes

| Name                                 | Definition                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| valeur_extraite_pkey                 | CREATE UNIQUE INDEX valeur_extraite_pkey ON phoenix.valeur_extraite USING btree (valeur_id)                         |
| valeur_extraite_version_id_champ_key | CREATE UNIQUE INDEX valeur_extraite_version_id_champ_key ON phoenix.valeur_extraite USING btree (version_id, champ) |

## Triggers

| Name              | Definition                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| b_regle           | CREATE TRIGGER b_regle BEFORE INSERT OR UPDATE ON phoenix.valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_valeur_extraite()                    |
| z_non_supprimable | CREATE TRIGGER z_non_supprimable BEFORE DELETE ON phoenix.valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_non_supprimable()                    |
| zz_journal        | CREATE TRIGGER zz_journal AFTER INSERT OR DELETE OR UPDATE ON phoenix.valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_journaliser('valeur_id') |
| c_ia              | CREATE TRIGGER c_ia BEFORE INSERT ON phoenix.valeur_extraite FOR EACH ROW EXECUTE FUNCTION trg_valeur_extraite_ia()                              |

## Relations

![er](phoenix.valeur_extraite.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
