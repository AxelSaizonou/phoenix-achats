/**
 * Délai de livraison ramené en semaines (amélioration 9 du 20/11) : les offres l'écrivent en semaines, en jours ou
 * en mois, parfois en fourchette (« 8-10 weeks », « 6 à 8 semaines »), parfois « ARO » (après réception de la
 * commande). Pour comparer, on garde la borne HAUTE d'une fourchette : c'est l'engagement le moins favorable.
 * 1 semaine = 7 jours ; 1 mois = 52/12 semaines. Résultat arrondi au dixième. Texte illisible : null (la grille
 * affiche alors le texte d'origine, sans inventer de valeur).
 */
export interface DelaiNormalise { semaines: number; min: number; max: number; unite: 'semaines' | 'jours' | 'mois'; aro: boolean }

const UNITES: [RegExp, DelaiNormalise['unite'], number][] = [
  [/^(?:weeks?|wks?|semaines?|sem\.?)$/i, 'semaines', 1],
  [/^(?:days?|jours?|j)$/i, 'jours', 1 / 7],
  [/^(?:months?|mois)$/i, 'mois', 52 / 12],
];
const arrondi = (n: number) => Math.round(n * 10) / 10;

export function delaiEnSemaines(texte?: string | null): DelaiNormalise | null {
  if (!texte) return null;
  const m = texte.trim().match(/(\d+(?:[.,]\d+)?)\s*(?:(?:-|–|à|to|a)\s*(\d+(?:[.,]\d+)?)\s*)?([A-Za-zÀ-ÿ.]+)/);
  if (!m) return null;
  const unite = UNITES.find(([motif]) => motif.test(m[3]));
  if (!unite) return null;
  const lire = (v: string) => Number(v.replace(',', '.'));
  const bas = lire(m[1]);
  const haut = m[2] ? lire(m[2]) : bas;
  if (!(bas > 0) || haut < bas) return null;
  return { semaines: arrondi(haut * unite[2]), min: arrondi(bas * unite[2]), max: arrondi(haut * unite[2]), unite: unite[1], aro: /\bARO\b/i.test(texte) };
}
