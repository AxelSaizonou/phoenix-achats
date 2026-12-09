# phoenix.v_package_etape

## Description

Étape d'achat d'un package et son avancement (10 préparation … 100 commandé), lue dans les données (E-153)

<details>
<summary><strong>Table Definition</strong></summary>

```sql
CREATE VIEW v_package_etape AS (
 SELECT pk.package_id,
    pk.projet_id,
    pk.code_package,
    e.etape,
    e.avancement_pct
   FROM (((package pk
     LEFT JOIN rfq r ON ((r.package_id = pk.package_id)))
     CROSS JOIN LATERAL ( SELECT
                CASE
                    WHEN (r.statut = 'ANNULEE'::text) THEN 'ANNULE'::text
                    WHEN (pk.statut = ANY (ARRAY['COMMANDE'::text, 'CLOTURE'::text])) THEN 'COMMANDE'::text
                    WHEN ((pk.statut = 'ATTRIBUE'::text) OR (r.statut = 'ATTRIBUEE'::text)) THEN 'ATTRIBUE'::text
                    WHEN (EXISTS ( SELECT 1
                       FROM decision d
                      WHERE ((d.rfq_id = r.rfq_id) AND (d.type_decision = 'ATTRIBUTION'::text) AND (d.statut <> 'ABANDONNEE'::text)))) THEN 'VALIDATION'::text
                    WHEN (EXISTS ( SELECT 1
                       FROM decision d
                      WHERE ((d.rfq_id = r.rfq_id) AND (d.type_decision = 'PRESELECTION'::text) AND (d.statut = 'VALIDEE'::text)))) THEN 'NEGOCIATION'::text
                    WHEN (EXISTS ( SELECT 1
                       FROM (offre o
                         JOIN version_offre v ON ((v.offre_id = o.offre_id)))
                      WHERE ((o.rfq_id = r.rfq_id) AND ((EXISTS ( SELECT 1
                               FROM note n
                              WHERE (n.version_id = v.version_id))) OR (EXISTS ( SELECT 1
                               FROM prix_normalise p
                              WHERE (p.version_id = v.version_id))))))) THEN 'ANALYSE'::text
                    WHEN (EXISTS ( SELECT 1
                       FROM (offre o
                         JOIN version_offre v ON ((v.offre_id = o.offre_id)))
                      WHERE (o.rfq_id = r.rfq_id))) THEN 'OFFRES_RECUES'::text
                    WHEN (r.statut = ANY (ARRAY['PUBLIEE'::text, 'CLOTUREE'::text])) THEN 'PUBLIEE'::text
                    WHEN ((r.statut = 'BROUILLON'::text) AND (EXISTS ( SELECT 1
                       FROM invitation i
                      WHERE (i.rfq_id = r.rfq_id)))) THEN 'INVITATIONS'::text
                    WHEN (r.statut = 'BROUILLON'::text) THEN 'BROUILLON'::text
                    ELSE 'PREPARATION'::text
                END AS etape) s)
     CROSS JOIN LATERAL ( SELECT s.etape,
                CASE s.etape
                    WHEN 'PREPARATION'::text THEN 10
                    WHEN 'BROUILLON'::text THEN 20
                    WHEN 'INVITATIONS'::text THEN 30
                    WHEN 'PUBLIEE'::text THEN 40
                    WHEN 'OFFRES_RECUES'::text THEN 50
                    WHEN 'ANALYSE'::text THEN 60
                    WHEN 'NEGOCIATION'::text THEN 70
                    WHEN 'VALIDATION'::text THEN 80
                    WHEN 'ATTRIBUE'::text THEN 90
                    WHEN 'COMMANDE'::text THEN 100
                    ELSE NULL::integer
                END AS avancement_pct) e)
)
```

</details>

## Columns

| Name           | Type    | Default | Nullable | Children | Parents | Comment |
| -------------- | ------- | ------- | -------- | -------- | ------- | ------- |
| package_id     | bigint  |         | true     |          |         |         |
| projet_id      | bigint  |         | true     |          |         |         |
| code_package   | text    |         | true     |          |         |         |
| etape          | text    |         | true     |          |         |         |
| avancement_pct | integer |         | true     |          |         |         |

## Referenced Tables

| Name                                                | Columns | Comment                                                                                          | Type       |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------ | ---------- |
| [phoenix.package](phoenix.package.md)               | 10      | Package (ex. MOT-01) : budget, panel, RFQ. US-01, US-04                                          | BASE TABLE |
| [phoenix.rfq](phoenix.rfq.md)                       | 12      | Demande de prix du package. US-05, US-06                                                         | BASE TABLE |
| [LATERAL](LATERAL.md)                               | 0       |                                                                                                  |            |
| [phoenix.decision](phoenix.decision.md)             | 14      | Présélection puis attribution, validations imposées par la base. US-17, US-19                    | BASE TABLE |
| [phoenix.offre](phoenix.offre.md)                   | 6       | Une offre par fournisseur et par RFQ ; statut à transitions contrôlées. US-10, US-21             | BASE TABLE |
| [phoenix.version_offre](phoenix.version_offre.md)   | 8       | V0, révisions, version finale ; PDF d'origine. US-10, US-12, US-14, US-18                        | BASE TABLE |
| [phoenix.note](phoenix.note.md)                     | 7       | Note 0 à 5 par critère et version, par l'ING. US-16                                              | BASE TABLE |
| [phoenix.prix_normalise](phoenix.prix_normalise.md) | 5       | Prix normalisé par version d'offre, saisi par le PM avec justification (D1, E-145), lu par l'ING | BASE TABLE |
| [phoenix.invitation](phoenix.invitation.md)         | 8       | Fournisseur consulté, compte activé. US-06, US-07                                                | BASE TABLE |

## Relations

![er](phoenix.v_package_etape.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
