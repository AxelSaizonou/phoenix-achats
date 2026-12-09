// Logique sans écran de la page « Mes tâches » (amélioration 11 du 20/11) : familles et regroupement par projet.
// Testée par tests/logique.unit.test.mjs.

export interface Tache { type: string; titre: string; detail: string; lien: string; le: string | null; projet_id: number; code_projet: string; projet_nom: string }

/** Familles de tâches, dans l'ordre d'affichage du filtre. */
export const FAMILLES: [string, string, string[]][] = [
  ['OFFRES', 'Offres', ['VALEURS', 'ECART', 'CLARIFICATION']],
  ['DOCUMENTS', 'Documents', ['VALIDATION', 'DOC_FINAL', 'COMMENTAIRE', 'CORRECTION']],
  ['DECISIONS', 'Décisions et commandes', ['DECISION', 'COMMANDE']],
  ['COMPOSANTS', 'Composants', ['ALIAS']],
];
export const familleDe = (type: string) => FAMILLES.find(([, , t]) => t.includes(type))?.[0] ?? 'AUTRES';

/** Tâches regroupées par projet (ordre : projet qui a la tâche la plus récente d'abord), après filtres. */
export function grouperTaches(liste: Tache[], projet: string, famille: string) {
  const groupes = new Map<number, { code: string; nom: string; taches: Tache[] }>();
  for (const t of liste) {
    if (projet && String(t.projet_id) !== projet) continue;
    if (famille && familleDe(t.type) !== famille) continue;
    if (!groupes.has(t.projet_id)) groupes.set(t.projet_id, { code: t.code_projet, nom: t.projet_nom, taches: [] });
    groupes.get(t.projet_id)!.taches.push(t);
  }
  return [...groupes.values()];
}
