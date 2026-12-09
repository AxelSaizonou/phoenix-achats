# phoenix.v_commentaires_document

## Description

Commentaires avec révision commentée, révision en vigueur et indicateur « à vérifier » (héritage d'une révision à la suivante, E-155)

<details>
<summary><strong>Table Definition</strong></summary>

```sql
CREATE VIEW v_commentaires_document AS (
 SELECT c.commentaire_id,
    c.document_id,
    c.projet_id,
    c.revision_id,
    rc.indice_revision AS indice_commente,
    c.page,
    c.section,
    c.texte,
    c.statut,
    c.ouvert_par,
    c.ouvert_le,
    c.revision_correction_id,
    rx.indice_revision AS indice_correction,
    c.corrige_par,
    c.corrige_le,
    c.valide_par,
    c.valide_le,
    c.motif_cloture,
    c.clos_par,
    c.clos_le,
    rv.revision_id AS revision_en_vigueur_id,
    rv.indice_revision AS indice_en_vigueur,
    ((c.statut = ANY (ARRAY['OUVERT'::text, 'REPONDU'::text])) AND (rv.revision_id IS NOT NULL) AND (rv.revision_id <> c.revision_id)) AS a_verifier,
    ( SELECT count(*) AS count
           FROM reponse_commentaire r
          WHERE (r.commentaire_id = c.commentaire_id)) AS nb_reponses,
    c.visibilite,
    c.fournisseur_id
   FROM (((commentaire_document c
     JOIN revision_document rc ON ((rc.revision_id = c.revision_id)))
     LEFT JOIN revision_document rx ON ((rx.revision_id = c.revision_correction_id)))
     LEFT JOIN revision_document rv ON (((rv.document_id = c.document_id) AND rv.en_vigueur)))
)
```

</details>

## Columns

| Name                   | Type                     | Default | Nullable | Children | Parents | Comment |
| ---------------------- | ------------------------ | ------- | -------- | -------- | ------- | ------- |
| commentaire_id         | bigint                   |         | true     |          |         |         |
| document_id            | bigint                   |         | true     |          |         |         |
| projet_id              | bigint                   |         | true     |          |         |         |
| revision_id            | bigint                   |         | true     |          |         |         |
| indice_commente        | text                     |         | true     |          |         |         |
| page                   | integer                  |         | true     |          |         |         |
| section                | text                     |         | true     |          |         |         |
| texte                  | text                     |         | true     |          |         |         |
| statut                 | text                     |         | true     |          |         |         |
| ouvert_par             | bigint                   |         | true     |          |         |         |
| ouvert_le              | timestamp with time zone |         | true     |          |         |         |
| revision_correction_id | bigint                   |         | true     |          |         |         |
| indice_correction      | text                     |         | true     |          |         |         |
| corrige_par            | bigint                   |         | true     |          |         |         |
| corrige_le             | timestamp with time zone |         | true     |          |         |         |
| valide_par             | bigint                   |         | true     |          |         |         |
| valide_le              | timestamp with time zone |         | true     |          |         |         |
| motif_cloture          | text                     |         | true     |          |         |         |
| clos_par               | bigint                   |         | true     |          |         |         |
| clos_le                | timestamp with time zone |         | true     |          |         |         |
| revision_en_vigueur_id | bigint                   |         | true     |          |         |         |
| indice_en_vigueur      | text                     |         | true     |          |         |         |
| a_verifier             | boolean                  |         | true     |          |         |         |
| nb_reponses            | bigint                   |         | true     |          |         |         |
| visibilite             | text                     |         | true     |          |         |         |
| fournisseur_id         | bigint                   |         | true     |          |         |         |

## Referenced Tables

| Name                                                            | Columns | Comment                                                                                                                                                                                                          | Type       |
| --------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [phoenix.reponse_commentaire](phoenix.reponse_commentaire.md)   | 6       | Fil de réponses d'un commentaire de document, non modifiable ; la base y écrit le motif d'une correction refusée (R-08, E-155)                                                                                   | BASE TABLE |
| [phoenix.commentaire_document](phoenix.commentaire_document.md) | 20      | Commentaire sur une révision de document (page, section) : ouvert, répondu, corrigé par une révision postérieure, validé par une seconde personne, ou clos sans suite avec motif ; jamais supprimé (R-08, E-155) | BASE TABLE |
| [phoenix.revision_document](phoenix.revision_document.md)       | 9       | Révisions conservées, une seule en vigueur, statut documentaire. US-03                                                                                                                                           | BASE TABLE |

## Relations

![er](phoenix.v_commentaires_document.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
