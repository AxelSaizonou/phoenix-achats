// Logique sans écran du portail : droits d'affichage des pages, libellés, client de l'API.
// Lancer : npm run test:logique -w frontend
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, test } from 'node:test';
import { buildSync } from 'esbuild';
import { accueilDe, oublierPreferences, pageAutorisee, PAGES, projetMemorise, rolesDe } from '../src/acces.ts';
import { date, echeance, euros, exigence, montant, nb, pct, statutRfq } from '../src/libelles.ts';
import { AVERTISSEMENT_MS, delaiInactivite, doitSignaler, etatInactivite, minutesSecondes, SIGNAL_MS } from '../src/inactivite.ts';

// api.ts utilise des propriétés de constructeur, que Node ne sait pas retirer seul, et importe inactivite.ts (N59) :
// passage par esbuild, en un seul module.
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/api.ts', import.meta.url))], bundle: true, format: 'esm', write: false }).outputFiles[0].text;
const { api, configurerApi, ErreurApi, exporter, formulaire, lire, telecharger } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

describe('acces : pages du portail par profil', () => {
  test('chaque profil arrive sur une page qu’il a le droit d’ouvrir', () => {
    for (const r of ['ING', 'PM', 'SAV', 'FOU', 'ADM']) assert.ok(pageAutorisee(accueilDe(r), r), r);
  });
  test('un fournisseur n’ouvre aucune page interne (E-93)', () => {
    for (const c of ['/projets', '/rfq', '/offres', '/messagerie', '/journal', '/admin', '/recherche']) assert.equal(pageAutorisee(c, 'FOU'), false, c);
  });
  test('un employé n’ouvre pas les pages fournisseur', () => {
    for (const r of ['ING', 'PM', 'SAV', 'ADM']) assert.equal(pageAutorisee('/fournisseur', r), false, r);
  });
  test('l’ADM n’ouvre pas le contenu métier (E-07)', () => {
    for (const c of ['/projets', '/documents', '/rfq', '/offres', '/recherche']) assert.equal(pageAutorisee(c, 'ADM'), false, c);
    assert.equal(pageAutorisee('/admin/journal', 'ADM'), true);
  });
  test('le SAV lit mais n’ouvre ni RFQ, ni offres, ni messagerie (D-09)', () => {
    assert.equal(pageAutorisee('/recherche', 'SAV'), true);
    for (const c of ['/rfq', '/offres', '/offres/3', '/messagerie']) assert.equal(pageAutorisee(c, 'SAV'), false, c);
  });
  test('les adresses à paramètre sont reconnues ; une adresse inconnue n’a aucun rôle', () => {
    assert.deepEqual(rolesDe('/rfq/12/notation'), ['ING', 'PM']);
    assert.equal(rolesDe('/inconnue'), null);
    assert.equal(pageAutorisee('/inconnue', 'PM'), false);
  });
  test('aucune page n’est déclarée deux fois', () => {
    const modeles = PAGES.map(([m]) => m);
    assert.equal(new Set(modeles).size, modeles.length);
  });
});

describe('acces : mémoire du dernier projet', () => {
  beforeEach(() => {
    const m = new Map();
    globalThis.localStorage = { getItem: (c) => m.get(c) ?? null, setItem: (c, v) => m.set(c, v), removeItem: (c) => m.delete(c) };
  });
  test('un projet retenu n’est rendu que si le compte y est affecté', () => {
    localStorage.setItem('phoenix.projet', '5');
    assert.equal(projetMemorise([{ projet_id: 5 }]), '5');
    assert.equal(projetMemorise([{ projet_id: 6 }]), '');
  });
  test('la déconnexion oublie les préférences', () => {
    localStorage.setItem('phoenix.projet', '5');
    oublierPreferences();
    assert.equal(projetMemorise([{ projet_id: 5 }]), '');
  });
  test('stockage indisponible : aucune erreur', () => {
    globalThis.localStorage = { getItem() { throw new Error('bloqué'); }, removeItem() { throw new Error('bloqué'); } };
    assert.equal(projetMemorise([{ projet_id: 5 }]), '');
    assert.doesNotThrow(oublierPreferences);
  });
});

describe('libellés', () => {
  const espaces = (s) => s.replace(/\s/g, ' ');
  test('statut d’une RFQ publiée : selon la date limite', () => {
    assert.equal(statutRfq('PUBLIEE', false)[0], 'Publiée · dépôt ouvert');
    assert.equal(statutRfq('PUBLIEE', true)[0], 'Analyse en cours');
    assert.equal(statutRfq('BROUILLON')[0], 'Brouillon');
  });
  test('valeur absente : un tiret, jamais « 0 » ni « null »', () => {
    for (const f of [euros, montant, nb, pct, date, echeance]) assert.equal(f(null), '—');
  });
  test('montants et pourcentages au format belge', () => {
    assert.equal(espaces(euros(51802)), '51 802 €');
    assert.equal(pct(0.125), '12,5 %');
  });
  test('date affichée à l’heure de Bruxelles', () => {
    assert.equal(date('2026-12-05T23:30:00Z'), '06/12/2026');
  });
  test('exigence : selon l’opérateur', () => {
    assert.equal(exigence({ operateur: 'EGAL', valeur_texte: 'IP66' }), '= IP66');
    assert.equal(exigence({ operateur: 'MIN', valeur_min: 55, unite: 'kW' }), '≥ 55 kW');
    assert.equal(exigence({ operateur: 'MAX', valeur_max: 10 }), '≤ 10');
    assert.equal(exigence({ operateur: 'PLAGE', valeur_min: 1, valeur_max: 2, unite: 'bar' }), '1 à 2 bar');
  });
  test('échéance future : décompte en jours ; échéance passée : pas de décompte', () => {
    assert.match(echeance(new Date(Date.now() + 3 * 864e5 - 1000).toISOString()), /J-3$/);
    assert.doesNotMatch(echeance('2020-01-01T00:00:00Z'), /J-/);
  });
});

describe('api : client HTTP', () => {
  let recu;
  const repondre = (statut, corps, type = 'application/json') => {
    globalThis.fetch = async (url, o) => {
      recu = { url, ...o };
      return new Response(type === 'application/json' ? JSON.stringify(corps) : corps, { status: statut, headers: { 'content-type': type } });
    };
  };
  beforeEach(() => configurerApi(async () => 'jeton-test', () => undefined));

  test('le jeton part dans l’en-tête, jamais dans l’adresse (R-DEV-12)', async () => {
    repondre(200, { ok: 1 });
    assert.deepEqual(await lire('/interne/projets'), { ok: 1 });
    assert.equal(recu.url, '/api/interne/projets');
    assert.equal(recu.headers.Authorization, 'Bearer jeton-test');
  });
  test('sans jeton : aucun en-tête d’autorisation', async () => {
    configurerApi(async () => null, () => undefined);
    repondre(200, {});
    await lire('/session/configuration');
    assert.equal(recu.headers.Authorization, undefined);
  });
  test('un corps JSON est sérialisé ; un formulaire part tel quel', async () => {
    repondre(200, {});
    await api('POST', '/x', { a: 1 });
    assert.equal(recu.body, '{"a":1}');
    assert.equal(recu.headers['Content-Type'], 'application/json');
    const f = new FormData();
    await api('POST', '/x', f);
    assert.equal(recu.body, f);
    assert.equal(recu.headers['Content-Type'], undefined);
  });
  test('une réponse texte (CSV) est renvoyée comme texte', async () => {
    repondre(200, 'a;b', 'text/csv');
    assert.equal(await lire('/x.csv'), 'a;b');
  });
  test('refus : message et code de l’API conservés', async () => {
    repondre(403, { message: 'Accès refusé', code: 'DROIT' });
    await assert.rejects(lire('/x'), (e) => e instanceof ErreurApi && e.statut === 403 && e.message === 'Accès refusé' && e.code === 'DROIT');
  });
  test('erreur sans message : statut indiqué', async () => {
    repondre(500, 'panne', 'text/plain');
    await assert.rejects(lire('/x'), /Erreur 500/);
  });
  test('401 : prévient la session, et seulement dans ce cas', async () => {
    let n = 0;
    configurerApi(async () => 'j', () => { n += 1; });
    repondre(403, {});
    await assert.rejects(lire('/x'));
    assert.equal(n, 0);
    repondre(401, {});
    await assert.rejects(lire('/x'));
    assert.equal(n, 1);
  });
  test('serveur injoignable : erreur lisible, statut 0', async () => {
    globalThis.fetch = async () => { throw new TypeError('network'); };
    await assert.rejects(lire('/x'), (e) => e instanceof ErreurApi && e.statut === 0 && /injoignable/.test(e.message));
  });
  test('formulaire : champs vides retirés, fichier sous le champ « fichier »', () => {
    const f = formulaire({ a: 'x', b: '', c: null, d: undefined, e: 0 }, new File(['z'], 'n.pdf'));
    assert.deepEqual([...f.keys()].sort(), ['a', 'e', 'fichier']);
    assert.equal(f.get('fichier').name, 'n.pdf');
  });
  test('téléchargement : suit le lien renvoyé par l’API', async () => {
    let clic = null;
    const a = { click() { clic = this.href; }, remove() {} };
    globalThis.document = { createElement: () => a, body: { appendChild() {} } };
    repondre(200, { url: '/api/fichiers/telechargement/abc', nom: 'n.pdf' });
    await telecharger('/interne/revisions/1/fichier');
    assert.equal(clic, '/api/fichiers/telechargement/abc');
    assert.equal(a.download, 'n.pdf');
  });
  test('export CSV : fichier créé avec le nom demandé', async () => {
    const a = { click() { this.clique = true; } };
    globalThis.document = { createElement: () => a };
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => undefined;
    repondre(200, 'a;b', 'text/csv');
    await exporter('/x.csv', 'comparaison.csv');
    assert.equal(a.download, 'comparaison.csv');
    assert.ok(a.clique);
  });
});

// Amélioration 11 du 20/11 : page « Mes tâches »
const { familleDe, FAMILLES, grouperTaches } = await import('../src/taches.ts');
describe('Mes tâches : familles et regroupement par projet', () => {
  const t = (type, projet_id, code) => ({ type, titre: type, detail: '', lien: '/', le: null, projet_id, code_projet: code, projet_nom: code });
  const liste = [t('VALEURS', 1, 'P1'), t('CORRECTION', 2, 'P2'), t('DECISION', 1, 'P1'), t('COMMENTAIRE', 2, 'P2')];
  test('chaque type de tâche de l’API a une famille', () => {
    for (const ty of ['VALEURS', 'VALIDATION', 'ECART', 'ALIAS', 'DOC_FINAL', 'CLARIFICATION', 'CORRECTION', 'COMMENTAIRE', 'DECISION', 'COMMANDE']) assert.notEqual(familleDe(ty), 'AUTRES', ty);
    assert.equal(new Set(FAMILLES.flatMap(([, , x]) => x)).size, 10, 'aucun type dans deux familles');
  });
  test('regroupement par projet, dans l’ordre de la liste reçue', () => {
    const g = grouperTaches(liste, '', '');
    assert.deepEqual(g.map((x) => [x.code, x.taches.length]), [['P1', 2], ['P2', 2]]);
  });
  test('filtres par projet et par famille', () => {
    assert.deepEqual(grouperTaches(liste, '2', '').map((x) => x.code), ['P2']);
    assert.deepEqual(grouperTaches(liste, '', 'DOCUMENTS').flatMap((x) => x.taches.map((y) => y.type)), ['CORRECTION', 'COMMENTAIRE']);
    assert.equal(grouperTaches(liste, '1', 'DOCUMENTS').length, 0);
  });
});

// Amélioration 9 du 20/11 : comparaison critère par critère
const { delaiAffiche, meilleures } = await import('../src/comparaison.ts');
describe('comparaison : meilleure valeur et délai affiché', () => {
  test('meilleure valeur, ex aequo compris ; rien à marquer sans écart', () => {
    assert.deepEqual(meilleures([10, 8, null, 8], 'min'), [1, 3]);
    assert.deepEqual(meilleures([3, 4.5, '4.5'], 'max'), [1, 2]);
    assert.deepEqual(meilleures([5, 5], 'max'), [], 'toutes égales');
    assert.deepEqual(meilleures([7, null], 'min'), [], 'une seule valeur');
  });
  test('délai en semaines avec virgule, sinon texte de l’offre', () => {
    assert.equal(delaiAffiche(6.4, '45 jours'), '6,4 sem.');
    assert.equal(delaiAffiche(null, 'à convenir'), 'à convenir');
    assert.equal(delaiAffiche(null, null), '—');
  });
});

// Lot C (amélioration 13 du 20/11) : compte à rebours et taille des fichiers du portail fournisseur
const { taille, tempsRestant } = await import('../src/delai.ts');
describe('portail fournisseur : compte à rebours et accusé de dépôt', () => {
  const t0 = new Date('2026-11-20T10:00:00Z');
  test('jours et heures, puis heures et minutes, puis minutes', () => {
    assert.equal(tempsRestant('2026-11-23T14:30:00Z', t0).texte, 'Il reste 3 j 4 h');
    assert.equal(tempsRestant('2026-11-20T15:20:00Z', t0).texte, 'Il reste 5 h 20 min');
    assert.equal(tempsRestant('2026-11-20T10:07:30Z', t0).texte, 'Il reste 7 min');
  });
  test('urgent dans les 48 dernières heures ; passé à l’échéance', () => {
    assert.equal(tempsRestant('2026-11-22T10:00:00Z', t0).urgent, true);
    assert.equal(tempsRestant('2026-11-22T10:01:00Z', t0).urgent, false);
    assert.deepEqual([tempsRestant(t0, t0).passe, tempsRestant('2026-11-19T10:00:00Z', t0).texte], [true, 'Date limite passée']);
  });
  test('taille lisible', () => {
    assert.deepEqual([taille(512), taille(2048), taille(5 * 1024 ** 2 + 1)], ['512 o', '2,0 Ko', '5,0 Mo']);
  });
});

describe('N59 · déconnexion après inactivité (durées validées par le pôle Cyber le 25/11)', () => {
  const min = 60_000;
  test('15 min pour l’administrateur, 30 min pour les internes et les fournisseurs', () => {
    assert.equal(delaiInactivite('ADM'), 15 * min);
    for (const r of ['ING', 'PM', 'SAV', 'FOU', null]) assert.equal(delaiInactivite(r), 30 * min, String(r));
  });
  test('avertissement 2 min avant, puis déconnexion', () => {
    const t0 = 1_000_000;
    assert.deepEqual(etatInactivite(t0 + 27 * min, t0, 30 * min, 0), { etat: 'actif' });
    assert.deepEqual(etatInactivite(t0 + 28 * min, t0, 30 * min, 0), { etat: 'avertir', restantMs: AVERTISSEMENT_MS });
    assert.deepEqual(etatInactivite(t0 + 30 * min, t0, 30 * min, 0), { etat: 'deconnecter' });
    assert.deepEqual(etatInactivite(t0 + 14 * min, t0, 15 * min, 0), { etat: 'avertir', restantMs: min }, 'administrateur');
  });
  test('un envoi de fichier en cours n’est jamais coupé', () => {
    assert.deepEqual(etatInactivite(10 * 60 * min, 0, 30 * min, 1), { etat: 'actif' });
  });
  test('compte à rebours lisible', () => {
    assert.equal(minutesSecondes(65_000), '1:05');
    assert.equal(minutesSecondes(-5), '0:00');
  });  // v1.35 · E-170 : la base décide ; l'écran lit son délai et lui signale l'activité qui ne passe par aucun appel
  test('le délai fixé par la base l’emporte sur le délai par profil', () => {
    assert.equal(delaiInactivite('ING', 20), 20 * min);
    assert.equal(delaiInactivite('ADM', 15), 15 * min);
    assert.equal(delaiInactivite('ADM', null), 15 * min, 'sans réponse de la base : délai du profil');
  });
  test('l’activité sans appel (lecture, envoi en cours) est signalée à la base au plus toutes les 4 min', () => {
    assert.equal(SIGNAL_MS, 4 * min);
    assert.equal(doitSignaler(4 * min, 0, true, 0), true, 'la personne lit depuis 4 min');
    assert.equal(doitSignaler(3 * min, 0, true, 0), false, 'pas plus souvent que toutes les 4 min');
    assert.equal(doitSignaler(4 * min, 0, false, 0), false, 'aucune activité : rien à signaler, la base fermera la session');
    assert.equal(doitSignaler(4 * min, 0, false, 1), true, 'un envoi de fichier en cours garde la session ouverte côté base');
  });
});
