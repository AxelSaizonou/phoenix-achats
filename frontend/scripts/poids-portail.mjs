// Budget de poids d'un portail construit (R-DEV-14) : JavaScript initial ≤ 300 Ko compressé, chargement initial ≤ 800 Ko.
// « Initial » = ce que la page d'accueil charge avant toute navigation : index.html, les scripts et feuilles de style
// qu'il cite, et les polices citées par ces feuilles (déjà compressées, comptées telles quelles). Les morceaux chargés
// à la demande (écrans, connexion Entra) ne comptent pas.
// Usage : node scripts/poids-portail.mjs dist/interne dist/fournisseur   (après les builds ; code 1 si un budget est dépassé)
import { readFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_JS = 300 * 1024;
const BUDGET_TOTAL = 800 * 1024;
const ko = (n) => `${(n / 1024).toFixed(1)} Ko`;

function mesurer(dossier) {
  const html = readFileSync(join(dossier, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="\/?([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  let js = 0, css = 0, polices = 0;
  const vues = new Set();
  for (const ref of refs) {
    const fichier = join(dossier, ref);
    const contenu = readFileSync(fichier);
    const taille = gzipSync(contenu).length;
    if (ref.endsWith('.js')) { js += taille; continue; }
    css += taille;
    for (const m of contenu.toString('utf8').matchAll(/url\(["']?([^"')]+\.(?:woff2?|ttf|otf))["']?\)/g)) {
      const police = m[1].startsWith('/') ? join(dossier, m[1]) : resolve(dirname(fichier), m[1]);
      if (vues.has(police) || !existsSync(police)) continue;
      vues.add(police);
      polices += readFileSync(police).length;
    }
  }
  const total = gzipSync(html).length + js + css + polices;
  return { js, css, polices, total };
}

const dossiers = process.argv.slice(2);
if (!dossiers.length) { console.error('Usage : node scripts/poids-portail.mjs <dist> [<dist> …]'); process.exit(2); }
let depasse = false;
const lignes = ['| Portail | JavaScript initial | Feuilles de style | Polices | Chargement initial |', '|---|---|---|---|---|'];
for (const d of dossiers) {
  const m = mesurer(d);
  const ok = m.js <= BUDGET_JS && m.total <= BUDGET_TOTAL;
  depasse ||= !ok;
  console.log(`${d} : JavaScript initial ${ko(m.js)} (budget ${ko(BUDGET_JS)}), chargement initial ${ko(m.total)} (budget ${ko(BUDGET_TOTAL)}) ${ok ? 'OK' : 'DÉPASSÉ'}`);
  lignes.push(`| ${d} | ${ko(m.js)} | ${ko(m.css)} | ${ko(m.polices)} | ${ko(m.total)} |`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Poids des portails (R-DEV-14, compressé)\n\n${lignes.join('\n')}\n\nBudgets : JavaScript initial ${ko(BUDGET_JS)}, chargement initial ${ko(BUDGET_TOTAL)}.\n`);
}
if (depasse) { console.error('Budget de poids dépassé (R-DEV-14) : charger à la demande ce qui n’est pas utile à la première page.'); process.exit(1); }
