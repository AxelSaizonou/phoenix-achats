// Langue de l'interface : français (par défaut) ou anglais (demande d'Axel du 22/11 ; le néerlandais est laissé de côté).
// Principe : le texte français du code sert de clé ; t('…') rend sa traduction anglaise si elle existe, sinon le français.
// Un texte pas encore traduit reste donc lisible en français, l'écran ne casse jamais.
// La langue est choisie par navigateur (localStorage, toujours dans try/catch) ; la changer recharge la page, ce qui
// remet dans la bonne langue tout ce qui est calculé au chargement (tables de statuts de libelles.ts comprises).
// Chiffres et dates gardent le format belge dans les deux langues (22/11/2026, 1 234,50 €) : les champs de montant
// lisent ce format, l'afficher autrement en anglais rendrait la saisie incohérente avec la lecture.
import { EN } from './i18n/en.ts';
import { EN_INTERNE } from './i18n/en-interne.ts';

// Portail fournisseur publié : en-interne.ts y est remplacé par un module vide (vite.config.ts, C16).
const DICO: Record<string, string> = { ...EN, ...EN_INTERNE };

export type Langue = 'fr' | 'en';
const CLE = 'phoenix.langue';

function lireLangue(): Langue {
  try { return globalThis.localStorage?.getItem(CLE) === 'en' ? 'en' : 'fr'; } catch { return 'fr'; }
}

export const langue: Langue = lireLangue();
if (typeof document !== 'undefined') document.documentElement.lang = langue;

/** Traduction d'un texte français, avec des paramètres {nom} remplacés (dans les deux langues). */
export function t(fr: string, params?: Record<string, string | number>): string {
  const texte = langue === 'en' ? DICO[fr] ?? fr : fr;
  return params ? texte.replace(/\{(\w+)\}/g, (tout: string, k: string) => (k in params ? String(params[k]) : tout)) : texte;
}

/** Même table, libellés traduits (tables de statuts et de libellés de libelles.ts). */
export function traduireTable<T extends Record<string, string | [string, ...unknown[]]>>(table: T): T {
  if (langue === 'fr') return table;
  return Object.fromEntries(Object.entries(table).map(([k, v]) => [k, Array.isArray(v) ? [t(v[0]), ...v.slice(1)] : t(v)])) as T;
}

export function changerLangue(l: Langue) {
  try { localStorage.setItem(CLE, l); } catch { /* stockage indisponible : la langue ne sera pas gardée */ }
  window.location.reload();
}
