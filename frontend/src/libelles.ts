// Libellés des statuts : table unique (archive/docs/Phoenix_Maquette_Alignement_v1.1, partie 4).
// 22/11 : libellés traduits au chargement selon la langue choisie (langue.ts) ; les codes restent ceux de la base.
import { t as traduire, traduireTable } from './langue.ts';
type Couleur = 'green' | 'amber' | 'blue' | 'gray' | 'red';
type Table = Record<string, [string, Couleur]>;

export const STATUT_PROJET: Table = traduireTable({ EN_COURS: ['En cours', 'blue'], CLOTURE: ['Clôturé', 'gray'], ARCHIVE: ['Archivé · lecture seule', 'gray'], ANNULE: ['Annulé · lecture seule', 'gray'] });
export const STATUT_PACKAGE: Table = traduireTable({
  EN_PREPARATION: ['En préparation', 'gray'], EN_CONSULTATION: ['En consultation', 'blue'], ATTRIBUE: ['Attribué', 'green'],
  COMMANDE: ['Commandé', 'green'], CLOTURE: ['Clôturé', 'gray'],
});
export const STATUT_OFFRE: Table = traduireTable({
  DEPOSEE: ['Déposée', 'blue'], EN_CLARIFICATION: ['Clarification demandée', 'amber'], PRESELECTIONNEE: ['Présélectionnée', 'green'],
  EN_NEGOCIATION: ['En négociation', 'green'], FINALE_SOUMISE: ['Version finale reçue', 'blue'], ATTRIBUEE: ['Attribuée', 'green'],
  COMMANDEE: ['Commandée', 'green'], NON_RETENUE: ['Non retenue', 'gray'],
});
export const STATUT_DOC: Table = traduireTable({ A_VERIFIER: ['À vérifier', 'amber'], VALIDE: ['Validé', 'green'], REFUSE: ['Refusé', 'red'] });
// Base v1.28 · E-155 : commentaire sur un document (statuts décidés par la base)
export const STATUT_COMMENTAIRE: Table = traduireTable({
  OUVERT: ['Ouvert', 'amber'], REPONDU: ['Répondu', 'blue'], CORRIGE: ['Corrigé · à valider', 'blue'],
  VALIDE: ['Validé · clos', 'green'], CLOS_SANS_SUITE: ['Clos sans suite', 'gray'],
});
export const STATUT_FICHIER: Table = traduireTable({ EN_ATTENTE: ['En analyse', 'amber'], SAIN: ['Disponible', 'green'], REJETE: ['Rejeté', 'red'] });
export const STATUT_ALIAS: Table = traduireTable({ A_CONTROLER: ['À contrôler', 'amber'], VALIDE: ['Validé', 'green'] });
export const STATUT_ECART: Table = traduireTable({ OUVERT: ['Ouvert', 'gray'], ENVOYE: ['Envoyé · canal privé', 'blue'], LEVE: ['Levé', 'green'], ACCEPTE: ['Accepté', 'green'], REFUSE: ['Refusé', 'red'] });
export const STATUT_VALEUR: Table = traduireTable({ A_VALIDER: ['À valider', 'amber'], VALIDEE: ['Validée', 'green'], CORRIGEE: ['Corrigée', 'green'] });
export const STATUT_DECISION: Table = traduireTable({
  PROPOSEE: ['Proposée', 'amber'], VALIDEE_ING: ['Validée par l’ING', 'blue'], REVISION_DEMANDEE: ['Révision demandée', 'amber'],
  VALIDEE: ['Validée', 'green'], ABANDONNEE: ['Abandonnée', 'gray'],
});
export const STATUT_INVITATION: Table = traduireTable({ ENVOYEE: ['Envoyée', 'blue'], ACTIVEE: ['Activée', 'green'], DECLINEE: ['Déclinée', 'gray'] });
// Base v1.32 · ticket #109 : TOLERANCE = écart dans la tolérance de l'exigence, à confirmer par l'ING (jamais compté conforme)
export const CONFORMITE: Table = traduireTable({ CONFORME: ['Conforme', 'green'], TOLERANCE: ['Dans la tolérance', 'amber'], NON_CONFORME: ['Non conforme', 'red'], A_VERIFIER: ['À vérifier', 'amber'], NON_TROUVE: ['Non trouvé', 'gray'] });
export const GRAVITE: Table = traduireTable({ BLOQUANT: ['Bloquant', 'red'], MAJEUR: ['Majeur', 'amber'], MINEUR: ['Mineur', 'gray'] });
export const TRAVAIL: Table = traduireTable({ EN_ATTENTE: ['En attente du service', 'amber'], EN_COURS: ['En cours', 'blue'], TERMINE: ['Terminée', 'green'], EN_ERREUR: ['En erreur (saisie manuelle)', 'red'] });

/** RFQ : « Analyse en cours » = publiée et date limite passée — libellé calculé, pas un statut stocké.
 *  25/11 (revue UX, point 1) : une RFQ attribuée dont le package est commandé s'affiche « Commandée », comme la vue
 *  d'ensemble et la fiche composant ; la base garde ATTRIBUEE sur la RFQ et COMMANDE sur le package. */
export function statutRfq(statut: string, dateLimitePassee?: boolean, statutPackage?: string): [string, Couleur] {
  if (statut === 'ATTRIBUEE' && (statutPackage === 'COMMANDE' || statutPackage === 'CLOTURE')) return [traduire('Commandée'), 'green'];
  if (statut === 'PUBLIEE') return dateLimitePassee ? [traduire('Analyse en cours'), 'blue'] : [traduire('Publiée · dépôt ouvert'), 'green'];
  return (traduireTable({ BROUILLON: ['Brouillon', 'gray'], CLOTUREE: ['Clôturée', 'gray'], ATTRIBUEE: ['Attribuée', 'green'], ANNULEE: ['Annulée', 'gray'] }) as Table)[statut] ?? [statut, 'gray'];
}

export const ROLE: Record<string, string> = traduireTable({ ING: 'Ingénieur', PM: 'Project Manager', SAV: 'SAV', ADM: 'Administrateur', FOU: 'Fournisseur' });
export const CLASSIFICATION: Record<string, string> = traduireTable({ PUBLIC: 'Public', RESTRICTED: 'Restreint', CONFIDENTIAL: 'Confidentiel', SECRET: 'Secret' });
export const CHAMP_EXTRAIT: Record<string, string> = traduireTable({
  FOURNISSEUR: 'Fournisseur', REFERENCE: 'Référence', DATE_OFFRE: 'Date de l’offre', PRIX_TOTAL: 'Prix total', DEVISE: 'Devise', INCOTERM: 'Incoterm', DELAI: 'Délai',
});
export const TYPE_ALIAS: Record<string, string> = traduireTable({
  'REFERENCE PHOENIX': 'Référence Phoenix (générée)', TAG: 'Tag (convention maîtresse)', CLIENT: 'Client', EPC: 'EPC', ORVAINE: 'Orvaine', FOURNISSEUR: 'Référence fournisseur', HISTORIQUE: 'Ancien tag (historique)', SERIE: 'Numéro de série',
});
// E-100 : quand le fournisseur doit fournir une pièce demandée
export const PHASE_PIECE: Record<string, string> = traduireTable({ OFFRE: 'Avec l’offre', ATTRIBUTION: 'À l’attribution', COMMANDE: 'Après la commande' });
export const OPERATEUR: Record<string, string> = traduireTable({ EGAL: '=', MIN: '≥', MAX: '≤', PLAGE: 'entre' });
export const ETAPE: Record<string, string> = traduireTable({ AUTEUR: 'Auteur', VERIFICATION: 'Vérification', APPROBATION: 'Approbation' });

export const euros = (n?: number | null) => (n == null ? '—' : new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n));
export const montant = (n?: number | null, devise = 'EUR') => (n == null ? '—' : new Intl.NumberFormat('fr-BE', { style: 'currency', currency: devise, minimumFractionDigits: 2 }).format(n));
export const date = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' }) : '—');
export const dateHeure = (d?: string | null) =>
  d ? new Date(d).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const nb = (n?: number | null, d = 2) => (n == null ? '—' : new Intl.NumberFormat('fr-BE', { maximumFractionDigits: d }).format(n));
export const pct = (p?: number | null) => (p == null ? '—' : `${nb(p * 100, 1)} %`);
/** 25/11 (revue UX, point 9) : « 1 offre », « 3 offres », « 0 offre » (règle française : pluriel à partir de 2).
 *  Le texte marque les mots variables par (s) : pluriel(2, 'écart(s) non levé(s)') → « 2 écarts non levés ».
 *  Une valeur non numérique (« 20+ ») prend le pluriel. */
export const pluriel = (n: number | string | null | undefined, texte: string) => {
  const v = Number(n ?? 0);
  return `${n ?? 0} ${texte.replace(/\(s\)/g, Number.isNaN(v) || Math.abs(v) >= 2 ? 's' : '')}`;
};
export function exigence(e: { operateur: string; valeur_texte?: string | null; valeur_min?: number | null; valeur_max?: number | null; unite?: string | null; tolerance_pct?: number | string | null }) {
  const u = e.unite ? ' ' + e.unite : '';
  if (e.valeur_texte) return `= ${e.valeur_texte}`;
  // Base v1.32 · ticket #109 : tolérance affichée après le seuil (55 kW ± 5 %)
  const tol = e.tolerance_pct != null ? ` ± ${nb(Number(e.tolerance_pct), 1)} %` : '';
  if (e.operateur === 'PLAGE') return `${nb(e.valeur_min)} ${traduire('à')} ${nb(e.valeur_max)}${u}${tol}`;
  if (e.operateur === 'MAX') return `≤ ${nb(e.valeur_max)}${u}${tol}`;
  return `${OPERATEUR[e.operateur]} ${nb(e.valeur_min)}${u}${tol}`;
}
/** Base v1.32 · écart au seuil dépassé, signé (−3,1 %), ou rien si le seuil est tenu. */
export const ecartSeuil = (p?: number | string | null) => (p == null ? '' : `${Number(p) > 0 ? '+' : '−'}${nb(Math.abs(Number(p)), 1)} %`);
/** Échéance affichée à l'heure de Bruxelles, et J-n. */
export function echeance(d?: string | null) {
  if (!d) return '—';
  const jours = Math.ceil((new Date(d).getTime() - Date.now()) / 864e5);
  return `${dateHeure(d)}${jours >= 0 ? ` · J-${jours}` : ''}`;
}

// N45 · E-160 (Axel, 24/11) : un code ne s'affiche jamais seul. Le libellé en clair d'abord, le code ensuite : on lit le
// nom, on cite le code ; renommer ne change jamais le code, la nomenclature reste unique (note Nomenclature, partie 2).
export function nomme(nom?: string | null, code?: string | null, max?: number): string {
  const n = nom && max && nom.length > max ? `${nom.slice(0, max - 1).trimEnd()}…` : nom;
  return n && code ? `${n} (${code})` : n || code || '';
}
