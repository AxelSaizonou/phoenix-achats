import { z } from 'zod';
import { Tx } from '../db/db.service';
import { id, texte } from './validation';

/**
 * Base v1.33 · ticket #109 (P1-1) : prix détaillé par ligne d'une version d'offre.
 * La base décide de tout (dernière version, dépôt en une fois, une devise, composant du package, cloisonnement par
 * fournisseur) : l'API vérifie la forme de la requête, insère toutes les lignes en une seule instruction et relaie.
 */
export const DepotLignesPrix = z.object({
  devise: z.string().trim().toUpperCase().length(3, 'code ISO à 3 lettres'),
  lignes: z
    .array(
      z.object({
        composant_id: id.nullable().optional(),
        libelle: texte(1, 300),
        quantite: z.coerce.number().positive('quantité > 0').max(9_999_999.999),
        prix_unitaire: z.coerce.number().nonnegative('prix ≥ 0').max(999_999_999_999.99),
      }),
    )
    .min(1, 'au moins une ligne')
    .max(500, '500 lignes au plus'),
});
export type DepotLignesPrix = z.infer<typeof DepotLignesPrix>;

/** Insère les lignes en une seule instruction (la base refuse un second dépôt sur la même version) et rend le total. */
export async function deposerLignesPrix(tx: Tx, versionId: number, c: DepotLignesPrix) {
  await tx.query(
    `INSERT INTO ligne_prix (version_id, numero, composant_id, libelle, quantite, prix_unitaire, devise, cree_par)
     SELECT $1, l.n, l.composant_id, l.libelle, l.quantite, l.prix_unitaire, $2, 0
       FROM ROWS FROM (jsonb_to_recordset($3::jsonb) AS (composant_id bigint, libelle text, quantite numeric, prix_unitaire numeric))
            WITH ORDINALITY AS l(composant_id, libelle, quantite, prix_unitaire, n)`,
    [versionId, c.devise, JSON.stringify(c.lignes.map((l) => ({ ...l, composant_id: l.composant_id ?? null })))],
  );
  return totalVersion(tx, versionId);
}

/** Total calculé par la base (v_total_offre), ou null si la version n'est pas chiffrée. */
export async function totalVersion(tx: Tx, versionId: number) {
  return (await tx.one(`SELECT version_id, devise, nb_lignes, total FROM v_total_offre WHERE version_id = $1`, [versionId])) ?? null;
}

/** Lignes d'une version, dans l'ordre du fournisseur, avec le repère du composant (lu par la vue, cloisonnée). */
export const LIGNES_DE_VERSION = (version: string, rfq: string) => `COALESCE((SELECT json_agg(json_build_object(
    'numero', l.numero, 'composant_id', l.composant_id, 'tag', c.tag, 'reference', c.reference, 'libelle', l.libelle,
    'quantite', l.quantite, 'prix_unitaire', l.prix_unitaire, 'devise', l.devise, 'montant', l.montant) ORDER BY l.numero)
  FROM ligne_prix l LEFT JOIN v_composant_a_chiffrer c ON c.composant_id = l.composant_id AND c.rfq_id = ${rfq}
  WHERE l.version_id = ${version}), '[]')`;
