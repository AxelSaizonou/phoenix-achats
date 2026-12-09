# phoenix.v_comparaison

## Description

Conformité exigence ↔ valeur offerte, dernière version de chaque offre ; exigences internes exclues, état TOLERANCE à confirmer par l'ingénieur (v1.32)

<details>
<summary><strong>Table Definition</strong></summary>

```sql
CREATE VIEW v_comparaison AS (
 WITH base AS (
         SELECT o.rfq_id,
            o.offre_id,
            org.nom AS fournisseur,
            v.version_id,
            v.numero,
            k.tag,
            e.exigence_id,
            e.caracteristique,
            e.operateur,
            e.valeur_texte AS exige_texte,
            e.valeur_min,
            e.valeur_max,
            e.unite AS unite_exigee,
            e.critique,
            e.tolerance_pct,
            vo.unite AS unite_offerte,
            vo.statut AS statut_validation,
            COALESCE(vo.valeur_validee_texte, vo.valeur_texte) AS offert_texte,
            COALESCE(vo.valeur_validee_num, vo.valeur_num) AS offert_num
           FROM ((((((offre o
             JOIN organisation org ON ((org.organisation_id = o.fournisseur_id)))
             JOIN rfq ON ((rfq.rfq_id = o.rfq_id)))
             JOIN version_offre v ON ((v.version_id = derniere_version(o.offre_id))))
             JOIN composant k ON ((k.package_id = rfq.package_id)))
             JOIN exigence e ON (((e.composant_id = k.composant_id) AND e.actif AND e.visible_fournisseur)))
             LEFT JOIN valeur_offre vo ON (((vo.version_id = v.version_id) AND (vo.exigence_id = e.exigence_id))))
        )
 SELECT b.rfq_id,
    b.offre_id,
    b.fournisseur,
    b.version_id,
    b.numero,
    b.tag,
    b.exigence_id,
    b.caracteristique,
    b.operateur,
    b.exige_texte,
    b.valeur_min,
    b.valeur_max,
    b.unite_exigee,
    b.critique,
    b.tolerance_pct,
    b.unite_offerte,
    b.statut_validation,
    b.offert_texte,
    b.offert_num,
    round(d.ecart, 1) AS ecart_pct,
        CASE
            WHEN ((b.offert_texte IS NULL) AND (b.offert_num IS NULL)) THEN 'NON_TROUVE'::text
            WHEN ((b.unite_offerte IS NOT NULL) AND (b.unite_offerte IS DISTINCT FROM b.unite_exigee)) THEN 'A_VERIFIER'::text
            WHEN ((b.operateur = 'EGAL'::text) AND (b.exige_texte IS NOT NULL)) THEN
            CASE
                WHEN (upper(TRIM(BOTH FROM b.offert_texte)) = upper(TRIM(BOTH FROM b.exige_texte))) THEN 'CONFORME'::text
                ELSE 'NON_CONFORME'::text
            END
            WHEN (b.offert_num IS NULL) THEN 'A_VERIFIER'::text
            WHEN (((b.operateur = 'EGAL'::text) AND (b.offert_num = b.valeur_min)) OR ((b.operateur = 'MIN'::text) AND (b.offert_num >= b.valeur_min)) OR ((b.operateur = 'MAX'::text) AND (b.offert_num <= b.valeur_max)) OR ((b.operateur = 'PLAGE'::text) AND ((b.offert_num >= b.valeur_min) AND (b.offert_num <= b.valeur_max)))) THEN 'CONFORME'::text
            WHEN ((b.tolerance_pct IS NOT NULL) AND (abs(d.ecart) <= b.tolerance_pct)) THEN 'TOLERANCE'::text
            ELSE 'NON_CONFORME'::text
        END AS conformite
   FROM (base b
     CROSS JOIN LATERAL ( SELECT
                CASE
                    WHEN ((b.offert_num IS NULL) OR (b.exige_texte IS NOT NULL)) THEN NULL::numeric
                    WHEN ((b.operateur = 'EGAL'::text) AND (b.offert_num <> b.valeur_min) AND (b.valeur_min <> (0)::numeric)) THEN (((100)::numeric * (b.offert_num - b.valeur_min)) / abs(b.valeur_min))
                    WHEN ((b.operateur = ANY (ARRAY['MIN'::text, 'PLAGE'::text])) AND (b.offert_num < b.valeur_min) AND (b.valeur_min <> (0)::numeric)) THEN (((100)::numeric * (b.offert_num - b.valeur_min)) / abs(b.valeur_min))
                    WHEN ((b.operateur = ANY (ARRAY['MAX'::text, 'PLAGE'::text])) AND (b.offert_num > b.valeur_max) AND (b.valeur_max <> (0)::numeric)) THEN (((100)::numeric * (b.offert_num - b.valeur_max)) / abs(b.valeur_max))
                    ELSE NULL::numeric
                END AS ecart) d)
)
```

</details>

## Columns

| Name              | Type         | Default | Nullable | Children | Parents | Comment |
| ----------------- | ------------ | ------- | -------- | -------- | ------- | ------- |
| rfq_id            | bigint       |         | true     |          |         |         |
| offre_id          | bigint       |         | true     |          |         |         |
| fournisseur       | text         |         | true     |          |         |         |
| version_id        | bigint       |         | true     |          |         |         |
| numero            | integer      |         | true     |          |         |         |
| tag               | text         |         | true     |          |         |         |
| exigence_id       | bigint       |         | true     |          |         |         |
| caracteristique   | text         |         | true     |          |         |         |
| operateur         | text         |         | true     |          |         |         |
| exige_texte       | text         |         | true     |          |         |         |
| valeur_min        | numeric      |         | true     |          |         |         |
| valeur_max        | numeric      |         | true     |          |         |         |
| unite_exigee      | text         |         | true     |          |         |         |
| critique          | boolean      |         | true     |          |         |         |
| tolerance_pct     | numeric(4,1) |         | true     |          |         |         |
| unite_offerte     | text         |         | true     |          |         |         |
| statut_validation | text         |         | true     |          |         |         |
| offert_texte      | text         |         | true     |          |         |         |
| offert_num        | numeric      |         | true     |          |         |         |
| ecart_pct         | numeric      |         | true     |          |         |         |
| conformite        | text         |         | true     |          |         |         |

## Referenced Tables

| Name                                              | Columns | Comment                                                                                                                | Type       |
| ------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------- | ---------- |
| [phoenix.offre](phoenix.offre.md)                 | 6       | Une offre par fournisseur et par RFQ ; statut à transitions contrôlées. US-10, US-21                                   | BASE TABLE |
| [phoenix.organisation](phoenix.organisation.md)   | 8       | Orvaine, fournisseurs, client final, EPC. US-01, US-04                                                                   | BASE TABLE |
| [phoenix.rfq](phoenix.rfq.md)                     | 12      | Demande de prix du package. US-05, US-06                                                                               | BASE TABLE |
| [phoenix.version_offre](phoenix.version_offre.md) | 8       | V0, révisions, version finale ; PDF d'origine. US-10, US-12, US-14, US-18                                              | BASE TABLE |
| [phoenix.composant](phoenix.composant.md)         | 13      | Une ligne par tag physique ; nature équipement, composant ou instrument. US-02, US-24, C-01, C-02                      | BASE TABLE |
| [phoenix.exigence](phoenix.exigence.md)           | 22      | Valeur exigée par caractéristique et composant ; figée à la publication (P-04) ; supprimable avant, avec motif (E-106) | BASE TABLE |
| [phoenix.valeur_offre](phoenix.valeur_offre.md)   | 15      | Valeur offerte par version d'offre et exigence, validée par l'ING (P-04)                                               | BASE TABLE |
| [b.unite_exigee](b.unite_exigee.md)               | 0       |                                                                                                                        |            |
| [b.offert_texte](b.offert_texte.md)               | 0       |                                                                                                                        |            |
| [b.exige_texte](b.exige_texte.md)                 | 0       |                                                                                                                        |            |
| [LATERAL](LATERAL.md)                             | 0       |                                                                                                                        |            |

## Relations

![er](phoenix.v_comparaison.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
