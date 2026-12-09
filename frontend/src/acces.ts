import { matchPath } from 'react-router-dom';
import type { Role } from './session';

const INT: Role[] = ['ING', 'PM'];
const ORVAINE: Role[] = ['ING', 'PM', 'SAV'];
const FOU: Role[] = ['FOU'];
const ADM: Role[] = ['ADM'];

/**
 * Pages du portail et profils (groupe du compte) qui peuvent les ouvrir. Table unique utilisée par
 * les routes, la redirection après connexion et les tests. Affichage seulement : l'API et la base
 * refont tous les contrôles (rôle sur le projet, permissions, confidentialité).
 */
export const PAGES: [string, Role[]][] = [
  ['/', [...INT, 'SAV', 'FOU', 'ADM']],
  ['/projets', ORVAINE], ['/projets/:id', ORVAINE], ['/packages/:id', ORVAINE],
  ['/composants', INT], ['/composants/:id', ORVAINE], ['/recherche', ORVAINE],
  ['/documents', ORVAINE], ['/documents/finaux', INT], ['/documents/:id', ORVAINE],
  ['/rfq', INT], ['/offres', INT], ['/rfq/:id', INT], ['/rfq/:id/criteres', INT], ['/rfq/:id/lettre', INT], ['/rfq/:id/publication', INT],
  ['/rfq/:id/offres', INT], ['/rfq/:id/notation', INT], ['/rfq/:id/comparaison', INT], ['/rfq/:id/decision', INT],
  ['/rfq/:id/commande', INT], ['/offres/:id', INT], ['/offres/:id/conformite', INT],
  ['/messagerie', INT], ['/journal', INT], ['/taches', INT],
  ['/fournisseur', FOU], ['/fournisseur/activation/:id', FOU], ['/fournisseur/consultations/:id', FOU],
  ['/fournisseur/echanges', FOU], ['/fournisseur/documents', FOU],
  ['/admin', ADM], ['/admin/referentiels', ADM], ['/admin/journal', ADM],
];

/** Page d'arrivée de chaque profil. */
export function accueilDe(role: Role): string {
  return { ING: '/', PM: '/', SAV: '/recherche', FOU: '/fournisseur', ADM: '/admin' }[role];
}

/** Rôles autorisés pour une adresse (null si l'adresse n'existe pas). */
export function rolesDe(chemin: string): Role[] | null {
  const p = PAGES.find(([modele]) => matchPath({ path: modele, end: true }, chemin));
  return p ? p[1] : null;
}

export function pageAutorisee(chemin: string, role: Role): boolean {
  return !!rolesDe(chemin)?.includes(role);
}

// Mémoires de confort (dernier projet ou package choisi) : rattachées au compte, jamais réutilisées par un autre
const CLES_MEMOIRE = ['phoenix.projet', 'phoenix.package'];
export function oublierPreferences() {
  try { for (const c of CLES_MEMOIRE) localStorage.removeItem(c); } catch { /* stockage indisponible */ }
}

/** Dernier projet choisi, seulement s'il fait partie des affectations du compte connecté. */
export function projetMemorise(affectations: { projet_id: number }[], cle = 'phoenix.projet'): string {
  let v = '';
  try { v = localStorage.getItem(cle) ?? ''; } catch { /* stockage indisponible */ }
  return affectations.some((x) => String(x.projet_id) === v) ? v : '';
}
