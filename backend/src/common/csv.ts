/**
 * Exports CSV lisibles par Excel (séparateur « ; », UTF-8 avec BOM, fins de ligne CRLF), communs aux trois exports :
 * comparaison des offres, journal du projet et données du package.
 *
 * Injection de formules (OWASP « CSV Injection », CWE-1236) : un tableur exécute une cellule qui commence par
 * =, +, -, @, une tabulation ou un retour chariot, même entre guillemets. Un fournisseur qui écrit
 * « =HYPERLINK(...) » dans un champ libre le ferait exécuter sur le poste de l'ING ou du PM qui ouvre l'export.
 * On préfixe donc ces cellules d'une apostrophe, qui force le texte. Les nombres (y compris négatifs, et ceux que
 * PostgreSQL renvoie en texte pour le type numeric) ne sont pas touchés, pour rester calculables dans Excel.
 */
const DEBUT_DANGEREUX = /^[=+\-@\t\r]/;
const NOMBRE = /^[+-]?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?$/;

/** Une cellule : neutralisée si besoin, puis entre guillemets (les guillemets internes sont doublés). */
export function celluleCsv(v: unknown): string {
  let s = String(v ?? '');
  if (typeof v !== 'number' && typeof v !== 'bigint' && DEBUT_DANGEREUX.test(s) && !NOMBRE.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Document complet : BOM, cellules séparées par « ; », lignes par CRLF. */
export function documentCsv(lignes: unknown[][]): string {
  return '\uFEFF' + lignes.map((l) => l.map(celluleCsv).join(';')).join('\r\n');
}
