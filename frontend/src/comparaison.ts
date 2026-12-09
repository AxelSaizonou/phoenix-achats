// Logique sans écran de la comparaison critère par critère (amélioration 9 du 20/11). Testée par tests/logique.unit.test.mjs.

/** Positions des meilleures valeurs d'une ligne (ex aequo compris) ; aucune s'il y a moins de deux valeurs à comparer. */
export function meilleures(valeurs: (number | null | undefined)[], sens: 'min' | 'max'): number[] {
  const lues = valeurs.map((v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v)));
  const presentes = lues.filter((v): v is number => v !== null);
  if (presentes.length < 2) return [];
  const cible = sens === 'min' ? Math.min(...presentes) : Math.max(...presentes);
  if (presentes.every((v) => v === cible)) return [];
  return lues.flatMap((v, i) => (v === cible ? [i] : []));
}

/** Délai affiché : « 10 sem. » (fourchette et unité d'origine dans le texte brut), sinon le texte tel quel. */
export function delaiAffiche(semaines: number | null | undefined, brut: string | null | undefined): string {
  if (semaines === null || semaines === undefined) return brut || '—';
  return `${String(semaines).replace('.', ',')} sem.`;
}
