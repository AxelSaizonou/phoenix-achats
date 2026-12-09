// Test de charge de Phoenix (N47, remarque 2 d’Orvaine : « prouver la scalabilité »). DÉVELOPPEMENT uniquement.
//
// Pourquoi un script Node plutôt que k6 : aucune dépendance à installer ni à auditer (fetch et performance de Node 24),
// et le même script tourne sur le poste et dans la CI. Lecture seule : aucun dépôt, aucune écriture en base.
//
// Scénario : des utilisateurs virtuels se connectent avec les comptes de démonstration (connexion simulée, AUTH_MODE=dev)
// et lisent leurs écrans en boucle, avec un temps de réflexion entre deux écrans :
//   - internes (ING, PM, SAV) : tableau de bord, liste des projets, fiche d'un projet, liste des RFQ, comparaison des
//     offres d'une RFQ, alertes de la cloche ;
//   - fournisseurs : liste de leurs consultations, une consultation, ses messages.
// Deux phases : « réaliste » (temps de réflexion moyen REFLEXION_MS) puis « pointe » (aucun temps de réflexion : chaque
// utilisateur enchaîne les écrans aussi vite que l'API répond, comme la veille d'une date limite, en bien pire).
//
// Usage (depuis la racine, pile Docker démarrée et base de démonstration chargée) :
//   node scripts/charge/test-charge.mjs
// Variables : API_INTERNE (http://127.0.0.1:3001/api), API_FOURNISSEUR (http://127.0.0.1:3000/api), VU_INTERNES (30),
// VU_FOURNISSEURS (70), DUREE_S (60 par phase), REFLEXION_MS (3000), SORTIE (fichier JSON des résultats, facultatif).
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const API_INTERNE = process.env.API_INTERNE ?? 'http://127.0.0.1:3001/api';
const API_FOURNISSEUR = process.env.API_FOURNISSEUR ?? 'http://127.0.0.1:3000/api';
const VU_INTERNES = Number(process.env.VU_INTERNES ?? 30);
const VU_FOURNISSEURS = Number(process.env.VU_FOURNISSEURS ?? 70);
const DUREE_S = Number(process.env.DUREE_S ?? 60);
const REFLEXION_MS = Number(process.env.REFLEXION_MS ?? 3000);

const attendre = (ms) => new Promise((fin) => setTimeout(fin, ms));
const hasard = (liste) => liste[Math.floor(Math.random() * liste.length)];

async function json(api, chemin, jeton, methode = 'GET', corps) {
  const r = await fetch(api + chemin, {
    method: methode,
    headers: { ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status}`);
  return r.json();
}

// Mesures : par phase et par route (chemin générique, sans identifiant)
const mesures = {};
async function mesurer(phase, route, api, chemin, jeton) {
  const debut = performance.now();
  let ok = false;
  let corps = null;
  try {
    const r = await fetch(api + chemin, { headers: { Authorization: `Bearer ${jeton}` } });
    ok = r.ok;
    corps = r.ok ? await r.json() : (await r.arrayBuffer(), null);
  } catch {
    ok = false;
  }
  const m = ((mesures[phase] ??= {})[route] ??= { durees: [], erreurs: 0 });
  m.durees.push(performance.now() - debut);
  if (!ok) m.erreurs += 1;
  return corps;
}

const centile = (triees, p) => (triees.length ? triees[Math.min(triees.length - 1, Math.ceil((p / 100) * triees.length) - 1)] : 0);

// Préparation : un jeton et le contexte (projets, RFQ, consultations) de chaque compte de démonstration
async function comptes(api, roles) {
  const liste = await json(api, '/dev/comptes');
  const choisis = liste.filter((c) => roles.includes(c.role));
  const sortie = [];
  for (const c of choisis) {
    const { jeton } = await json(api, '/dev/connexion', null, 'POST', { utilisateur_id: c.utilisateur_id });
    sortie.push({ ...c, jeton });
  }
  return sortie;
}

console.log('Préparation : connexion des comptes de démonstration');
const internes = await comptes(API_INTERNE, ['ING', 'PM', 'SAV']);
for (const u of internes) {
  u.projets = (await json(API_INTERNE, '/interne/projets', u.jeton)).map((p) => p.projet_id);
  u.rfq = u.role === 'SAV' ? [] : (await json(API_INTERNE, '/interne/rfq', u.jeton).catch(() => [])).map((r) => r.rfq_id);
}
const actifs = internes.filter((u) => u.projets.length);
const fournisseurs = await comptes(API_FOURNISSEUR, ['FOU']);
for (const u of fournisseurs) {
  const r = await json(API_FOURNISSEUR, '/fournisseur/consultations', u.jeton).catch(() => ({ consultations: [] }));
  u.consultations = (r.consultations ?? []).filter((c) => c.statut_invitation === 'ACTIVEE').map((c) => c.rfq_id);
}
console.log(`   ${actifs.length} comptes internes affectés à un projet, ${fournisseurs.length} comptes fournisseurs (${fournisseurs.filter((u) => u.consultations.length).length} avec une consultation)`);

async function parcoursInterne(u, phase, fin, reflexion) {
  while (performance.now() < fin) {
    const ecran = hasard(['tableau', 'projets', 'projet', 'rfq', 'comparaison', 'cloche']);
    if (ecran === 'tableau') await mesurer(phase, 'GET /interne/tableau-de-bord', API_INTERNE, '/interne/tableau-de-bord', u.jeton);
    if (ecran === 'projets') await mesurer(phase, 'GET /interne/projets', API_INTERNE, '/interne/projets', u.jeton);
    if (ecran === 'projet') await mesurer(phase, 'GET /interne/projets/:id', API_INTERNE, `/interne/projets/${hasard(u.projets)}`, u.jeton);
    if (ecran === 'rfq' && u.role !== 'SAV') await mesurer(phase, 'GET /interne/rfq', API_INTERNE, '/interne/rfq', u.jeton);
    if (ecran === 'comparaison' && u.rfq.length) await mesurer(phase, 'GET /interne/rfq/:id/comparaison', API_INTERNE, `/interne/rfq/${hasard(u.rfq)}/comparaison`, u.jeton);
    if (ecran === 'cloche') await mesurer(phase, 'GET /interne/notifications', API_INTERNE, '/interne/notifications', u.jeton);
    if (reflexion) await attendre(reflexion * (0.5 + Math.random()));
  }
}
async function parcoursFournisseur(u, phase, fin, reflexion) {
  while (performance.now() < fin) {
    const ecran = u.consultations.length ? hasard(['liste', 'consultation', 'messages']) : 'liste';
    if (ecran === 'liste') await mesurer(phase, 'GET /fournisseur/consultations', API_FOURNISSEUR, '/fournisseur/consultations', u.jeton);
    if (ecran === 'consultation') await mesurer(phase, 'GET /fournisseur/consultations/:id', API_FOURNISSEUR, `/fournisseur/consultations/${hasard(u.consultations)}`, u.jeton);
    if (ecran === 'messages') await mesurer(phase, 'GET /fournisseur/consultations/:id/messages', API_FOURNISSEUR, `/fournisseur/consultations/${hasard(u.consultations)}/messages?canal=${hasard(['GENERAL', 'PRIVE'])}`, u.jeton);
    if (reflexion) await attendre(reflexion * (0.5 + Math.random()));
  }
}

async function phase(nom, reflexion) {
  console.log(`Phase « ${nom} » : ${VU_INTERNES} internes et ${VU_FOURNISSEURS} fournisseurs pendant ${DUREE_S} s, réflexion ${reflexion} ms`);
  const debut = performance.now();
  const fin = debut + DUREE_S * 1000;
  await Promise.all([
    ...Array.from({ length: VU_INTERNES }, (_, i) => parcoursInterne(actifs[i % actifs.length], nom, fin, reflexion)),
    ...Array.from({ length: VU_FOURNISSEURS }, (_, i) => parcoursFournisseur(fournisseurs[i % fournisseurs.length], nom, fin, reflexion)),
  ]);
  return (performance.now() - debut) / 1000;
}

const durees = { realiste: await phase('realiste', REFLEXION_MS), pointe: await phase('pointe', 0) };

const bilan = { date: new Date().toISOString(), parametres: { VU_INTERNES, VU_FOURNISSEURS, DUREE_S, REFLEXION_MS }, phases: {} };
for (const [nomPhase, routes] of Object.entries(mesures)) {
  const toutes = Object.values(routes).flatMap((m) => m.durees).sort((a, b) => a - b);
  const erreurs = Object.values(routes).reduce((s, m) => s + m.erreurs, 0);
  const p = { requetes: toutes.length, par_seconde: +(toutes.length / durees[nomPhase]).toFixed(1), erreurs,
    p50_ms: Math.round(centile(toutes, 50)), p95_ms: Math.round(centile(toutes, 95)), p99_ms: Math.round(centile(toutes, 99)), routes: {} };
  for (const [route, m] of Object.entries(routes)) {
    const t = [...m.durees].sort((a, b) => a - b);
    p.routes[route] = { requetes: t.length, erreurs: m.erreurs, p50_ms: Math.round(centile(t, 50)), p95_ms: Math.round(centile(t, 95)) };
  }
  bilan.phases[nomPhase] = p;
  console.log(`\n${nomPhase} : ${p.requetes} requêtes (${p.par_seconde}/s), ${erreurs} erreur(s), médiane ${p.p50_ms} ms, 95e centile ${p.p95_ms} ms, 99e ${p.p99_ms} ms`);
  for (const [route, r] of Object.entries(p.routes)) console.log(`   ${route.padEnd(48)} ${String(r.requetes).padStart(6)}  méd. ${String(r.p50_ms).padStart(5)} ms  p95 ${String(r.p95_ms).padStart(5)} ms  ${r.erreurs ? r.erreurs + ' erreur(s)' : ''}`);
}
if (process.env.SORTIE) writeFileSync(process.env.SORTIE, JSON.stringify(bilan, null, 2) + '\n');
