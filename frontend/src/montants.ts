// A4 (réunion du 04/11) : un montant reste lisible pendant la saisie (1 000 000,50 et non 1000000.5).
// Écriture belge : espace entre les milliers, virgule décimale. Le point tapé au clavier est lu comme
// une virgule ; deux décimales au plus. Fonctions pures, testées par tests/montants.test.mjs.

/** Met en forme une saisie ou une valeur de l'API (« 51801.75 ») : « 51 801,75 ». Vide si rien de chiffré. */
export function formaterMontant(v: string | number | null | undefined, maxDecimales = 2): string {
  if (v === null || v === undefined) return '';
  let s = String(v).replace(/[\s  ]/g, '').replace(/\./g, ',').replace(/[^\d,]/g, '');
  if (s === '' || s === ',') return '';
  const i = s.indexOf(',');
  const entier = (i < 0 ? s : s.slice(0, i)).replace(/^0+(?=\d)/, '');
  const decimales = i < 0 ? null : s.slice(i + 1).replace(/,/g, '').slice(0, maxDecimales);
  s = (entier || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decimales === null ? s : `${s},${decimales}`;
}

/** Grandeur technique (exigence, valeur offerte) : mêmes séparateurs, signe moins admis (températures), six décimales au plus. */
export function formaterNombre(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  return (String(v).trim().startsWith('-') ? '-' : '') + formaterMontant(v, 6);
}

/** Valeur numérique d'un montant ou d'une grandeur mis en forme ; null si le champ est vide ou incomplet. */
export function lireMontant(v: string | null | undefined): number | null {
  const s = String(v ?? '').replace(/[\s  ]/g, '').replace(',', '.');
  if (s === '' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
