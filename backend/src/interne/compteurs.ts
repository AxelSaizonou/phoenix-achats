// N42 (retours Orvaine du 22/11, point 18) : nombre de documents par projet, package et composant.
// Règle unique, reprise par les trois écrans :
//   - ne compte que les documents que la personne peut lire : la sécurité au niveau des lignes de la base (v1.24, E-146)
//     retire ceux au-dessus de son habilitation, d'où la jointure sur `document` même quand on part de `document_component` ;
//   - pour le SAV, seulement les documents validés, comme la liste des documents (DocumentsController.liste).
// Les fragments ne reçoivent que des noms de colonnes écrits dans le code, jamais une donnée de l'utilisateur.

const visible = (sav: string) => `(NOT (${sav}) OR d.statut_validation = 'VALIDE')`;

/** Documents du projet `projet` (colonne SQL). `sav` : expression SQL vraie si le compte est SAV sur ce projet. */
export const docsProjet = (projet: string, sav: string) =>
  `(SELECT count(*)::int FROM document d WHERE d.projet_id = ${projet} AND ${visible(sav)})`;

/** Documents d'un package : rattachés au package ou liés à l'un de ses composants (même règle que les datasheets Excel). */
export const docsPackage = (pk: string, sav: string) =>
  `(SELECT count(*)::int FROM document d WHERE ${visible(sav)} AND (d.package_id = ${pk} OR EXISTS (
       SELECT 1 FROM document_composant dc JOIN composant k USING (composant_id) WHERE dc.document_id = d.document_id AND k.package_id = ${pk})))`;

/** Documents liés au composant `composant`. */
export const docsComposant = (composant: string, sav: string) =>
  `(SELECT count(*)::int FROM document_composant dc JOIN document d ON d.document_id = dc.document_id
     WHERE dc.composant_id = ${composant} AND ${visible(sav)})`;
