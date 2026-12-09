import { NotFoundException } from '@nestjs/common';
import type { Tx } from '../db/db.service';

/** Projet (et informations utiles) d'un objet métier, pour le contrôle d'accès. 404 si l'objet n'existe pas. */
const REQUETES = {
  package: `SELECT pk.projet_id, pk.package_id, p.classification, pk.code_package FROM package pk JOIN projet p USING (projet_id) WHERE pk.package_id = $1`,
  composant: `SELECT c.projet_id, c.package_id, p.classification FROM composant c JOIN projet p USING (projet_id) WHERE c.composant_id = $1`,
  alias: `SELECT a.projet_id, a.composant_id, p.classification FROM alias_composant a JOIN projet p USING (projet_id) WHERE a.alias_id = $1`,
  exigence: `SELECT e.projet_id, e.composant_id, p.classification FROM exigence e JOIN projet p USING (projet_id) WHERE e.exigence_id = $1`,
  document: `SELECT d.projet_id, d.package_id, d.classification, d.origine, d.statut_validation, d.commande_id FROM document d WHERE d.document_id = $1`,
  revision: `SELECT d.projet_id, d.document_id, d.classification, d.origine, d.statut_validation, d.famille, rv.fichier_id FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = $1`,
  rfq: `SELECT pk.projet_id, r.rfq_id, r.package_id, r.statut, p.classification FROM rfq r JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id WHERE r.rfq_id = $1`,
  offre: `SELECT projet_de_offre(o.offre_id) AS projet_id, o.rfq_id, o.fournisseur_id, o.statut, (SELECT classification FROM projet WHERE projet_id = projet_de_offre(o.offre_id)) AS classification FROM offre o WHERE o.offre_id = $1`,
  version: `SELECT projet_de_offre(v.offre_id) AS projet_id, v.offre_id, o.rfq_id, o.fournisseur_id, v.fichier_id, v.numero, (SELECT classification FROM projet WHERE projet_id = projet_de_offre(v.offre_id)) AS classification FROM version_offre v JOIN offre o USING (offre_id) WHERE v.version_id = $1`,
  decision: `SELECT projet_de_rfq(d.rfq_id) AS projet_id, d.rfq_id, d.offre_id, d.type_decision, d.statut FROM decision d WHERE d.decision_id = $1`,
  ecart: `SELECT projet_de_rfq(rfq_de_version(e.version_id)) AS projet_id, e.version_id, v.offre_id, rfq_de_version(e.version_id) AS rfq_id FROM ecart e JOIN version_offre v USING (version_id) WHERE e.ecart_id = $1`,
  commande: `SELECT projet_de_offre(c.offre_id) AS projet_id, c.offre_id, c.fichier_id, o.rfq_id, o.fournisseur_id FROM commande c JOIN offre o USING (offre_id) WHERE c.commande_id = $1`,
  valeur_offre: `SELECT projet_de_rfq(rfq_de_version(v.version_id)) AS projet_id, v.version_id FROM valeur_offre v WHERE v.valeur_id = $1`,
  import_liste: `SELECT i.projet_id, i.package_id, i.statut, p.classification FROM import_liste i JOIN projet p USING (projet_id) WHERE i.import_id = $1`,
  // base v1.28 · E-155 : un commentaire suit son document (sécurité au niveau des lignes : illisible = introuvable)
  commentaire: `SELECT c.projet_id, c.document_id, c.statut, d.classification, d.statut_validation FROM commentaire_document c JOIN document d USING (document_id) WHERE c.commentaire_id = $1`,
} as const;

const NOMS: Record<keyof typeof REQUETES, string> = {
  package: 'Package', composant: 'Composant', alias: 'Écriture (alias)', exigence: 'Exigence', document: 'Document',
  revision: 'Révision', rfq: 'Consultation (RFQ)', offre: 'Offre', version: 'Version d’offre', decision: 'Décision',
  ecart: 'Écart', commande: 'Commande', valeur_offre: 'Valeur offerte', import_liste: 'Import de liste', commentaire: 'Commentaire',
};

export async function contexte(tx: Tx, type: keyof typeof REQUETES, id: number): Promise<Record<string, any> & { projet_id: number }> {
  const r = await tx.one(REQUETES[type], [id]);
  if (!r) throw new NotFoundException(`${NOMS[type]} introuvable.`);
  return r as any;
}
