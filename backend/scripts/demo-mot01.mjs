// Jeu de démonstration : un projet par étape du processus RFQ, sur des données ENTIÈREMENT FICTIVES (14/11).
//
// Bômi n'a pas encore dit si le dossier MARSA du lot moteurs peut être montré : aucun tag, exigence, montant ni
// nom de fichier n'en vient. Clients, fournisseurs et tags sont inventés ; comptes aux noms inventés (.example).
//
// Projets créés, du plus avancé au moins avancé (avancement du processus d'achat, demande d'Axel du 17/11) :
// Avancement calculé par la base (v_projet_avancement, E-153 du 18/11) : moyenne des étapes d'achat des packages.
//   H300 · 100 % · commandée (documents finaux, recherche SAV ; 3 commentaires sur la datasheet, révision 2, E-155)
//   R700 ·  90 % · attribuée, commande à passer
//   V900 ·  80 % · attribution en cours de validation : proposée et validée par l'ING, en attente du PM
//   K600 ·  70 % · en négociation (présélection validée)
//   C500 ·  60 % · offres reçues, en analyse
//   T450 ·  50 % · offres reçues, analyse pas commencée
//   F400 ·  40 % · publiée, en attente des offres + un second package dont la RFQ en brouillon a été annulée (non compté)
//   S350 ·  30 % · fournisseurs invités, RFQ en brouillon pas encore publiée
//   P300 ·  20 % · RFQ en brouillon, non publiée
//   E200 ·  10 % · en préparation : composants, exigences et documents saisis, datasheet pas encore validée, pas de RFQ
//                 + FAN-01 « package en préparation » (sur E200 depuis le 18/11 : sur H300 il ramenait le projet à 55 %)
// Le classement de chaque consultation analysée est C 4,55 · A 4,15 · B 2,05 (même grille, mêmes notes).
//   CW500 · 63 % · projet complet (24/11, demo-cw500.mjs) : tour de refroidissement d'une raffinerie côtière, inspiré de la
//                 structure d'un dossier réel de Bômi et anonymisé ; dossier d'ingénierie (spécifications A à D, notes de
//                 calcul, listes, P&ID, plan d'ensemble, HAZOP, un document SECRET) et six packages : FAN-01 commandé
//                 (100 %), MOT-01 attribué (90), GBX-01 en négociation (70), PMP-01 en analyse (60), INST-01 publié (40),
//                 VLV-01 en brouillon (20). Sur la datasheet de PMP-01 : deux fils de commentaires avec Kestrel Pompes,
//                 lus dans son portail, et un commentaire interne qu'il ne voit pas (base v1.31, N49, E-158).
//
// Dates réalistes : la base date chaque action à l'instant réel, donc tout se passe en quelques minutes. Le script
// note un repère au début de chaque étape, avec la période réelle qu'elle représente (en jours avant aujourd'hui),
// et écrit ces repères sur la dernière ligne (« DATES {…} »). backend/scripts/dater-demo-dev.mjs recale ensuite
// toutes les dates de la base sur ce calendrier (développement uniquement, lancé par reinstaller-base).
//
// Prérequis : base de développement installée et amorcée, API ESPACE=tous en mode dev, service de traitement.
// Usage : node scripts/demo-mot01.mjs   (depuis backend/)
// DEMO_ARRET=analyse : seul le projet H300 est créé, arrêté après le classement (vidéo, C38).
import { appel, connexion, formulaire, pdf, traitement, xlsx } from '../test/outils.mjs';
import { CW500, DOSSIER, SECRET, lotsCW500 } from './demo-cw500.mjs';
import { datasheetFan01 } from './demo-datasheet-e200.mjs';

if (process.env.PHOENIX_ENV !== 'DEV') {
  console.error('Refusé : jeu de démonstration réservé au développement (PHOENIX_ENV=DEV).');
  process.exit(1);
}

// Repères de dates : [instant réel, début, fin] en jours avant aujourd'hui, pour la période qui suit
const reperes = [];
const pause = (ms) => new Promise((fin) => setTimeout(fin, ms));
async function repere(debut, fin) {
  await pause(800);
  reperes.push([new Date().toISOString(), debut, fin]);
  await pause(800);
}

const ORDRE = ['preparation', 'brouillon', 'invitations', 'publiee', 'offres', 'analyse', 'negociation', 'validation', 'attribuee', 'commandee'];
const atteint = (etape, palier) => ORDRE.indexOf(etape) >= ORDRE.indexOf(palier);
const CRITERES = [
  ['Conformité technique à la RFQ', 0.15],
  ['Adaptation au service', 0.2],
  ['Références sur des installations comparables', 0.1],
  ['Prix (total normalisé)', 0.15],
  ["Coût de l'énergie sur 10 ans", 0.2],
  ['Rebobinage, pièces et service local', 0.05],
  ['Délai de livraison', 0.15],
];
// Trois postures d'offre (notes dans l'ordre des critères) : A conforme et chère, B non conforme, C la meilleure
const POSTURES = {
  A: { base: 88400, complement: 0, delai: 22, notes: [5, 5, 4, 3, 5, 5, 2], posture: 'Entièrement conforme, prix élevé' },
  B: { base: 79600, complement: 5200, delai: 26, notes: [2, 0, 3, 4, 3, 2, 1], posture: 'Moteur de pompe IP54 / C3 au lieu de IP55 / C4' },
  C: { base: 69900, complement: 3900, delai: 15, notes: [4, 5, 5, 5, 4, 3, 5], posture: 'Prix le plus bas sur la bonne configuration' },
};
// Fournisseurs fictifs (amorcer-dev.mjs) et le contact invité pour chacun
const CONTACT = {
  'Nordwind Moteurs': ['renate.hofmann@nordwind-moteurs.example', 'Hofmann', 'Renate', 'Renate Hofmann'],
  'Elmotec Industrie': ['daniel.keller@elmotec-industrie.example', 'Keller', 'Daniel', 'Daniel Keller'],
  'Voltara Drives': ['bruno.barbosa@voltara-drives.example', 'Barbosa', 'Bruno', 'Bruno Barbosa'],
  'Atlas Rotors': ['anneleen.devos@atlas-rotors.example', 'Devos', 'Anneleen', 'Anneleen Devos'],
  'Kestrel Pompes': ['amelie.girard@kestrel-pompes.example', 'Girard', 'Amélie', 'Amélie Girard'],
  'Boreal Aero': ['bram.elzinga@boreal-aero.example', 'Elzinga', 'Bram', 'Bram Elzinga'],
  'Skyfan Axial': ['michele.carbone@skyfan-axial.example', 'Carbone', 'Michele', 'Michele Carbone'],
  'Gearwell Transmissions': ['stefanie.kramer@gearwell-transmissions.example', 'Kramer', 'Stefanie', 'Stefanie Kramer'],
  'Fjord Instruments': ['astrid.nordby@fjord-instruments.example', 'Nordby', 'Astrid', 'Astrid Nordby'],
  'Lumen Mesure': ['zoe.andries@lumen-mesure.example', 'Andries', 'Zoé', 'Zoé Andries'],
  'Corvane Valves': ['lorenza.deluca@corvane-valves.example', 'De Luca', 'Lorenza', 'Lorenza De Luca'],
};
// Compte fournisseur cherché par nom ET organisation (deux contacts peuvent porter le même nom)
async function connexionFournisseur(nom, organisation) {
  const c = (await appel('GET', '/dev/comptes')).find((x) => `${x.prenom ?? ''} ${x.nom}`.trim() === nom && x.organisation === organisation);
  if (!c) throw new Error(`Compte ${nom} (${organisation}) introuvable`);
  return (await appel('POST', '/dev/connexion', undefined, { utilisateur_id: c.utilisateur_id })).jeton;
}
const eur = (n) => n.toLocaleString('fr-BE', { minimumFractionDigits: 2 }).replace(/ | /g, ' ');
const jour = (joursAvant) => new Date(Date.now() - joursAvant * 864e5).toISOString().slice(0, 10);

console.log('0. Connexion des comptes de démonstration');
const t = {
  adm: await connexion('Frank Mertens'),
  ing: await connexion('Marc Gérin'), nicolas: await connexion('Nicolas Hermans'), lucas: await connexion('Lucas Thiry'), dries: await connexion('Dries Claessens'),
  sav: await connexion('Karim Haddad'),
};
const comptes = await appel('GET', '/interne/admin/utilisateurs', t.adm);
const uid = (n) => comptes.find((c) => `${c.prenom ?? ''} ${c.nom}`.trim() === n).utilisateur_id;
const clients = await appel('GET', '/interne/organisations?type=CLIENT', t.adm).catch(() => null)
  ?? await appel('GET', '/interne/organisations?type=CLIENT', await connexion('Marie Jansen'));
const fous = await appel('GET', '/interne/organisations?type=FOURNISSEUR', t.ing);
const client = (nom) => clients.find((c) => c.nom === nom)?.organisation_id ?? (() => { throw new Error(`Client « ${nom} » absent : relancer npm run amorcer -w backend.`); })();
const org = (nom) => fous.find((o) => o.nom === nom)?.organisation_id ?? (() => { throw new Error(`Fournisseur « ${nom} » absent : relancer npm run amorcer -w backend.`); })();

// Exigence écrite en une ligne : ex('INDICE_PROTECTION', 'EGAL', 'IP55', true), ex('NIVEAU_SONORE', 'MAX', 85)
const ex = (caracteristique, operateur, v, critique = false) => ({
  caracteristique, operateur, critique,
  ...(typeof v === 'string' ? { valeur_texte: v } : operateur === 'MAX' ? { valeur_max: v } : { valeur_min: v }),
});
// Valeur offerte par défaut : exactement l'exigence (le lot dit, par fournisseur, où il s'en écarte)
const valeurExigee = (c) => (c.exige_texte != null ? { valeur_texte: c.exige_texte }
  : { valeur_num: c.operateur === 'MAX' ? c.valeur_max : c.valeur_min, ...(c.unite_exigee ? { unite: c.unite_exigee } : {}) });

/** Crée un projet et son équipe. */
async function creerProjet({ nom, clientNom, pm, equipe, cal }) {
  const jpm = await connexion(pm);
  const [ingNom, ing2Nom] = equipe.filter(([, r]) => r === 'ING').map(([x]) => x);
  const ing = await connexion(ingNom);
  const ing2 = await connexion(ing2Nom);
  await repere(...cal.creation);
  const projet = await appel('POST', '/interne/projets', jpm, { nom: `${nom} · démonstration`, client_id: client(clientNom) });
  for (const [x, r] of equipe) await appel('POST', `/interne/admin/projets/${projet.projet_id}/affectations`, t.adm, { utilisateur_id: uid(x), role_code: r });
  // v1.37 · N58 : le PM désigne le second ingénieur responsable technique ; c'est lui qui vérifie les documents du projet
  await appel('PATCH', `/interne/projets/${projet.projet_id}/equipe/${uid(ing2Nom)}`, jpm, { responsable_technique: true });
  return { projet, jpm, ing, ing2 };
}

// Lot moteurs des 10 projets de démonstration (inchangé depuis le 14/11) : 3 moteurs de pompe, 3 moteurs d'agitateur
function lotMoteurs({ code, n, aliasClient, budget }) {
  const pompes = ['A', 'B', 'C'].map((x) => `PM-${n}10${x}`);
  const agitateurs = ['A', 'B', 'C'].map((x) => `AG-${n}20${x}`);
  return {
    type: 'MOT', nom: 'Moteurs électriques (pompes et agitateurs)', budget, incoterm: 'DDP Antwerpen', criteres: CRITERES, postures: POSTURES,
    composants: [
      ...pompes.map((g) => ({ tag: g, designation: `Moteur de pompe 45 kW, ligne ${g.slice(-1)}`, type: 'MOTEUR',
        alias: aliasClient && `${aliasClient}-0${g.slice(3)}`,
        exigences: [ex('PUISSANCE_NOMINALE', 'EGAL', 45), ex('INDICE_PROTECTION', 'EGAL', 'IP55', true), ex('CLASSE_RENDEMENT', 'EGAL', 'IE4', true), ex('SYSTEME_PEINTURE', 'EGAL', 'C4', true)] })),
      ...agitateurs.map((g) => ({ tag: g, designation: `Moteur d’agitateur 22 kW, bassin ${g.slice(-1)}`, type: 'MOTEUR',
        exigences: [ex('PUISSANCE_NOMINALE', 'EGAL', 22), ex('CLASSE_RENDEMENT', 'EGAL', 'IE4', true)] })),
    ],
    ds: { titre: 'Datasheet moteurs MOT-01', nom: `DEMO-${code}-DS-MOT-001_Datasheet_moteurs.xlsx`, texte: `Datasheet moteurs ${code} (fictive)` },
    lettre: { titre: 'Lettre RFQ moteurs MOT-01', nom: 'Lettre_RFQ_MOT-01.pdf', pages: [
      ['REQUEST FOR QUOTATION - LOT MOT-01', `Bômi Industrie, project ${code} (demonstration)`, `Scope: 3 x pump motor 45 kW (PM-${n}10 A/B/C), 3 x agitator motor 22 kW (AG-${n}20 A/B/C)`],
      [`Requirements: see datasheet DEMO-${code}-DS-MOT-001 rev. 1`, 'Delivery: DDP Antwerpen', 'Offers through the Phoenix supplier portal only'],
    ] },
    annonce: 'Merci de joindre la datasheet remplie avec votre offre. Livraison DDP Antwerpen.',
    questionB: 'Le moteur IP54 avec peinture C3 est-il acceptable pour les pompes ? Option IP55 / C4 chiffrée séparément.',
    offert: (l, c, finale) => ({
      INDICE_PROTECTION: l === 'B' ? { valeur_texte: 'IP54' } : undefined,
      SYSTEME_PEINTURE: l === 'B' ? { valeur_texte: 'C3' } : undefined,
      CLASSE_RENDEMENT: l === 'C' && c.tag.startsWith(`PM-${n}10`) && !finale ? { valeur_texte: 'IE3' } : undefined,
    })[c.caracteristique],
    unitePuissance: 'kW',
    complement: { B: 'mise à niveau IP55 et C4', C: 'essai de type témoin' },
    preselection: ['Meilleur score (4,55) et délai le plus court', "D'accord ; négocier l'option IE4 sur les moteurs de pompe",
      'Nous pouvons proposer l’option IE4 sur les moteurs de pompe ; version finale à suivre.'],
    option: { montant: 4700, libelle: 'option IE4', ligne: `Includes IE4 option on PM-${n}10 A/B/C` },
    attribution: 'Version finale conforme, option IE4 retenue : retour sur investissement en 3,5 ans',
    commande: (num, total) => [['PURCHASE ORDER', num, 'Lot MOT-01, 6 motors, IE4 option on pump motors', `EUR ${eur(total)} DDP Antwerpen`]],
    finaux: [{ reference: `FOU-${code}-OM-PM45`, titre: 'Manuel O&M moteurs de pompe 45 kW', famille: 'OM', nom: 'OM_moteurs_pompe.pdf',
      pages: [['Operation and maintenance manual', 'Pump motors 45 kW, IE4']], tags: pompes }],
    serie: [pompes[0], `C-PM45-2026-${n}001`],
  };
}

/**
 * Une consultation complète, menée jusqu'à `etape`. `cal` donne, pour chaque phase, sa période en jours avant
 * aujourd'hui ; `n` fixe les tags (PM-n10A…, AG-n20A…). `fournisseurs` = { A, B, C } (noms d'organisation).
 */
async function consultation(c) {
  const p = await creerProjet(c);
  return lot({ ...p, code: c.code }, lotMoteurs(c), c);
}

/**
 * Un package mené jusqu'à `etape` dans un projet existant. `L` décrit le lot (composants et exigences, documents,
 * offres des trois fournisseurs A, B, C et leurs écarts, négociation, commande, documents finaux).
 */
async function lot({ projet, jpm, ing, ing2, code }, L, { fournisseurs, etape, cal }) {
  if (cal.package) await repere(...cal.package);
  const pk = await appel('POST', `/interne/projets/${projet.projet_id}/packages`, jpm, {
    type_package: L.type, nom: L.nom, budget_min_eur: L.budget[0], budget_max_eur: L.budget[1],
  });
  for (const l of ['A', 'B', 'C']) await appel('POST', `/interne/packages/${pk.package_id}/panel`, jpm, { fournisseur_id: org(fournisseurs[l]) });
  const composants = {};
  for (const k of L.composants) composants[k.tag] = await appel('POST', `/interne/packages/${pk.package_id}/composants`, ing, { tag: k.tag, designation: k.designation, type_composant: k.type });
  for (const k of L.composants.filter((x) => x.alias)) {
    const a = await appel('POST', `/interne/composants/${composants[k.tag].composant_id}/alias`, ing, { valeur: k.alias, type_alias: 'CLIENT' });
    await appel('POST', `/interne/alias/${a.alias_id}/validation`, ing2);
  }
  for (const k of L.composants) {
    for (const e of k.exigences) await appel('POST', `/interne/composants/${composants[k.tag].composant_id}/exigences`, ing, e);
  }

  await repere(...cal.documents);
  const tous = Object.values(composants).map((k) => k.composant_id).join(',');
  const ds = await appel('POST', `/interne/projets/${projet.projet_id}/documents`, ing, formulaire(
    { titre: L.ds.titre, famille: 'DS', package_id: pk.package_id, indice_revision: '1', statut_doc: 'IFC', composant_ids: tous },
    { nom: L.ds.nom, contenu: xlsx(L.ds.texte) },
  ));
  const lettre = await appel('POST', `/interne/projets/${projet.projet_id}/documents`, ing, formulaire(
    { titre: L.lettre.titre, famille: 'RFQ', package_id: pk.package_id, indice_revision: '0' },
    { nom: L.lettre.nom, contenu: pdf(L.lettre.pages) },
  ));
  // Autres pièces du dossier du lot (plan d'inspection et d'essais, checklist, liste des soumissionnaires…)
  for (const d of L.pieces ?? []) {
    await appel('POST', `/interne/projets/${projet.projet_id}/documents`, ing, formulaire(
      { titre: d.titre, famille: d.famille, package_id: pk.package_id, indice_revision: d.indice ?? '0', statut_doc: d.statut ?? 'IFC',
        classification: d.classification, composant_ids: d.lies ? tous : undefined },
      { nom: d.nom, contenu: d.nom.endsWith('.xlsx') ? xlsx(d.titre) : pdf(d.pages) },
    ));
  }
  const pompes = L.composants.map((k) => k.tag);
  if (etape === 'preparation') {
    traitement();
    return { projet, pk, composants, pompes, jpm, ing, ing2 };
  }
  for (const rev of [ds.revision_id, lettre.revision_id]) {
    await appel('POST', `/interne/revisions/${rev}/validations`, ing, { etape: 'AUTEUR' });
    await appel('POST', `/interne/revisions/${rev}/validations`, ing2, { etape: 'VERIFICATION', commentaire: 'Conforme à la spécification' });
    await appel('POST', `/interne/revisions/${rev}/validations`, jpm, { etape: 'APPROBATION' });
  }
  traitement();
  const rfq = await appel('POST', `/interne/packages/${pk.package_id}/rfq`, ing, {});
  await appel('PUT', `/interne/rfq/${rfq.rfq_id}/pieces/LETTRE_RFQ`, ing, { obligatoire: true, formats_admis: ['application/pdf'] });
  await appel('PUT', `/interne/rfq/${rfq.rfq_id}/pieces/DATASHEET`, ing, { obligatoire: true });
  await appel('PUT', `/interne/rfq/${rfq.rfq_id}/pieces/OFFRE`, ing, { obligatoire: true });
  await appel('PUT', `/interne/rfq/${rfq.rfq_id}/pieces/DATASHEET_REMPLIE`, ing, { obligatoire: true });
  await appel('POST', `/interne/rfq/${rfq.rfq_id}/dossier`, ing, { revision_id: lettre.revision_id, type_piece: 'LETTRE_RFQ' });
  await appel('POST', `/interne/rfq/${rfq.rfq_id}/dossier`, ing, { revision_id: ds.revision_id, type_piece: 'DATASHEET' });
  await appel('PUT', `/interne/rfq/${rfq.rfq_id}/criteres`, jpm, { criteres: L.criteres.map(([libelle, poids]) => ({ libelle, poids })) });
  const etat = { projet, pk, rfq, composants, pompes, jpm, ing, ing2 };
  if (etape === 'brouillon') return etat;

  await repere(...cal.publication);
  const invitations = {};
  for (const l of ['A', 'B', 'C']) {
    const [email, nomC, prenom] = CONTACT[fournisseurs[l]];
    invitations[l] = await appel('POST', `/interne/rfq/${rfq.rfq_id}/invitations`, ing, { fournisseur_id: org(fournisseurs[l]), email, nom: nomC, prenom });
  }
  if (etape === 'invitations') return etat;
  await appel('POST', `/interne/rfq/${rfq.rfq_id}/publication`, ing, {
    date_limite: new Date(Date.now() + 14 * 864e5).toISOString(), // recalée à publication + 21 jours par dater-demo-dev
    message_annonce: L.annonce,
  });
  const jf = {};
  for (const l of ['A', 'B', 'C']) jf[l] = await connexionFournisseur(CONTACT[fournisseurs[l]][3], fournisseurs[l]);
  await appel('POST', `/fournisseur/invitations/${invitations.A.invitation_id}/activation`, jf.A);
  if (etape === 'publiee') return etat;

  await repere(...cal.offres);
  const versions = {};
  for (const l of ['A', 'B', 'C']) {
    if (l !== 'A') await appel('POST', `/fournisseur/invitations/${invitations[l].invitation_id}/activation`, jf[l]);
    const o = L.postures[l];
    const v = await appel('POST', `/fournisseur/consultations/${rfq.rfq_id}/versions`, jf[l], formulaire({}, {
      nom: L.prefixeOffre ? `${L.prefixeOffre}_${fournisseurs[l].replace(/\s+/g, '_')}_V0.pdf` : `Offre_${l}_V0.pdf`,
      contenu: pdf([
        [`OFFER No. DEMO/${code}/${l}/2026`, fournisseurs[l], `Against ${rfq.numero_rfq ?? 'RFQ'} rev. 0`],
        [`Delivery terms: ${L.incoterm}`, `Total price: EUR ${eur(o.base)}`, `Lead time: ${o.delai} weeks ARO`, `Posture: ${o.posture}`],
        ...(o.detail ? [o.detail] : []),
      ]),
    }));
    await appel('POST', `/fournisseur/versions/${v.version_id}/pieces`, jf[l], formulaire({ type_piece: 'DATASHEET_REMPLIE' }, { nom: `DS_remplie_${l}.xlsx`, contenu: xlsx(`Datasheet remplie ${code} ${l}`) }));
    versions[l] = v.version_id;
  }
  await appel('POST', `/fournisseur/consultations/${rfq.rfq_id}/messages`, jf.B, formulaire({ contenu: L.questionB }));
  traitement();
  traitement();
  if (etape === 'offres') return etat;

  await repere(...cal.analyse);
  const offres = (await appel('GET', `/interne/rfq/${rfq.rfq_id}/offres`, ing)).offres;
  const offre = (l) => offres.find((o) => o.fournisseur === fournisseurs[l]).offre_id;
  async function saisirValeurs(l, versionId, finale = false) {
    const lignes = (await appel('GET', `/interne/offres/${offre(l)}`, ing)).conformite.filter((c) => c.version_id === versionId);
    for (const c of lignes) {
      const defaut = valeurExigee(c);
      if (defaut.valeur_num != null && !defaut.unite && c.caracteristique === 'PUISSANCE_NOMINALE') defaut.unite = L.unitePuissance ?? 'kW';
      const v = L.offert(l, c, finale) ?? defaut;
      const r = await appel('PUT', `/interne/versions/${versionId}/valeurs-offertes`, ing, { exigence_id: c.exigence_id, trouve: true, source: `Datasheet remplie, ${c.tag}`, ...v });
      await appel('POST', `/interne/valeurs-offertes/${r.valeur_id}/validation`, ing, { statut: 'VALIDEE' });
    }
  }
  const validerExtraction = async (l, versionId) => {
    const o = await appel('GET', `/interne/offres/${offre(l)}`, ing);
    await appel('PUT', `/interne/versions/${versionId}/valeurs-extraites`, ing, {
      valeurs: o.valeurs.map((v) => (v.trouve ? { champ: v.champ, statut: 'VALIDEE' } : { champ: v.champ, statut: 'CORRIGEE', valeur_validee: 'non communiqué' })),
    });
  };
  for (const l of ['A', 'B', 'C']) {
    await validerExtraction(l, versions[l]);
    const o = L.postures[l];
    await appel('PUT', `/interne/versions/${versions[l]}/prix-normalise`, jpm, {
      montant_eur: o.base + o.complement,
      justification: L.complement[l] ? `Base ${eur(o.base)} + ${L.complement[l]} (${eur(o.complement)})` : 'Base conforme, aucun complément',
    });
    await saisirValeurs(l, versions[l]);
  }
  const grille = await appel('GET', `/interne/rfq/${rfq.rfq_id}/notation`, ing);
  for (const l of ['A', 'B', 'C']) {
    for (const [j, c] of grille.criteres.entries()) {
      await appel('PUT', `/interne/versions/${versions[l]}/notes/${c.critere_id}`, ing, { note: L.postures[l].notes[j], justification: L.justificationNote ?? 'Grille de démonstration' });
    }
  }
  const comp = await appel('GET', `/interne/rfq/${rfq.rfq_id}/comparaison`, jpm);
  etat.classement = comp.offres.map((o) => `${o.rang}. ${o.fournisseur} ${o.score_sur_5}`).join(' · ');
  if (etape === 'analyse') return etat;

  await repere(...cal.preselection);
  const [justifPre, avisPm, reponseC] = L.preselection;
  const pre = await appel('POST', `/interne/rfq/${rfq.rfq_id}/decisions`, ing, { offre_id: offre('C'), type_decision: 'PRESELECTION', justification: justifPre });
  await appel('POST', `/interne/decisions/${pre.decision_id}/action`, jpm, { action: 'VALIDATION_PM', commentaire: avisPm });
  await appel('POST', `/interne/offres/${offre('C')}/statut`, ing, { statut: 'EN_NEGOCIATION' });
  await appel('POST', `/fournisseur/consultations/${rfq.rfq_id}/messages`, jf.C, formulaire({ contenu: reponseC }));
  if (etape === 'negociation') return etat;

  await repere(...cal.attribution);
  const total = L.postures.C.base + L.option.montant;
  const vf = await appel('POST', `/fournisseur/consultations/${rfq.rfq_id}/versions`, jf.C, formulaire({ est_finale: true }, {
    nom: L.prefixeOffre ? `${L.prefixeOffre}_${fournisseurs.C.replace(/\s+/g, '_')}_finale.pdf` : 'Offre_C_finale.pdf',
    contenu: pdf([[`OFFER No. DEMO/${code}/C/2026 rev. 1 FINAL`, fournisseurs.C], [`Delivery terms: ${L.incoterm}`, `Total price: EUR ${eur(total)}`, L.option.ligne, `Lead time: ${L.postures.C.delai} weeks ARO`]]),
  }));
  await appel('POST', `/fournisseur/versions/${vf.version_id}/pieces`, jf.C, formulaire({ type_piece: 'DATASHEET_REMPLIE' }, { nom: 'DS_remplie_C_finale.xlsx', contenu: xlsx(`Datasheet remplie ${code} C finale`) }));
  traitement();
  traitement();
  await validerExtraction('C', vf.version_id);
  await saisirValeurs('C', vf.version_id, true);
  await appel('PUT', `/interne/versions/${vf.version_id}/prix-normalise`, jpm, { montant_eur: total, justification: `Version finale : base ${eur(L.postures.C.base)} + ${L.option.libelle} (${eur(L.option.montant)})` });
  // 02/12 (parcours D9) : la version finale est notée avant l'attribution, sinon la comparaison n'affiche que
  // l'offre retenue avec un score « incomplet » (0 note sur 7) et l'attribution paraît sans fondement.
  // L'écart de la première version est levé : conformité à 5, sauf grille propre au lot (notesFinales).
  const notesFinales = L.postures.C.notesFinales ?? L.postures.C.notes.map((n, j) => (j === 0 ? 5 : n));
  for (const [j, c] of grille.criteres.entries()) {
    await appel('PUT', `/interne/versions/${vf.version_id}/notes/${c.critere_id}`, ing, {
      note: notesFinales[j],
      justification: notesFinales[j] !== L.postures.C.notes[j]
        ? `Version finale : écart de la première version levé (${L.option.libelle})` : 'Inchangée depuis la première version',
    });
  }
  const att =await appel('POST', `/interne/rfq/${rfq.rfq_id}/decisions`, ing, { offre_id: offre('C'), type_decision: 'ATTRIBUTION', justification: L.attribution });
  await appel('POST', `/interne/decisions/${att.decision_id}/action`, ing2, { action: 'VALIDATION_ING' });
  if (etape === 'validation') return etat;
  await appel('POST', `/interne/decisions/${att.decision_id}/action`, jpm, { action: 'VALIDATION_PM' });
  if (etape === 'attribuee') return etat;

  await repere(...cal.commande);
  const numero = `PO-${projet.code_projet}-${pk.code_package}-001`;
  const cmd = await appel('POST', `/interne/offres/${offre('C')}/commande`, jpm, formulaire(
    { numero_commande: numero, montant: total, devise: 'EUR', date_commande: jour(cal.commande[0]) },
    { nom: `Bon_de_commande_${pk.code_package}.pdf`, contenu: pdf(L.commande(numero, total)) },
  ));
  await repere(...cal.finaux);
  const finaux = [];
  for (const d of L.finaux) {
    const doc = await appel('POST', `/fournisseur/commandes/${cmd.commande_id}/documents`, jf.C, formulaire(
      { reference: d.reference, titre: d.titre, famille: d.famille, indice_revision: '0' },
      { nom: d.nom, contenu: pdf(d.pages) },
    ));
    for (const tag of d.tags) await appel('POST', `/interne/documents/${doc.document_id}/composants`, ing, { composant_id: composants[tag].composant_id });
    finaux.push(doc);
  }
  traitement();
  for (const doc of finaux) await appel('POST', `/interne/documents/${doc.document_id}/verification`, ing, { decision: 'VALIDE' });
  const [tagSerie, numeroSerie] = L.serie;
  const serie = await appel('POST', `/interne/composants/${composants[tagSerie].composant_id}/alias`, ing, { valeur: numeroSerie, type_alias: 'SERIE' });
  await appel('POST', `/interne/alias/${serie.alias_id}/validation`, ing2);
  etat.commande = cmd;
  return etat;
}

const resume = [];
const H300 = {
  code: 'H300', nom: 'Station de traitement d’eau H300', clientNom: 'Hydrovia Énergie (fictif)', pm: 'Marie Jansen', n: 1,
  equipe: [['Marc Gérin', 'ING'], ['Nicolas Hermans', 'ING'], ['Dries Claessens', 'ING'], ['Karim Haddad', 'SAV'], ['Olivier Toussaint', 'SAV'], ['Sophie Renard', 'PM']],
  fournisseurs: { A: 'Nordwind Moteurs', B: 'Elmotec Industrie', C: 'Voltara Drives' }, aliasClient: 'HYD-PMP', budget: [50000, 80000],
  cal: { creation: [96, 90], documents: [90, 72], publication: [70, 69], offres: [69, 50], analyse: [48, 40], preselection: [39, 27], attribution: [26, 23], commande: [22, 21], finaux: [20, 6] },
};

if (process.env.DEMO_ARRET === 'analyse') {
  const e = await consultation({ ...H300, etape: 'analyse' });
  await repere(0, 0);
  console.log(`   ${e.projet.code_projet} · classement : ${e.classement}`);
  console.log(JSON.stringify({ projet: e.projet.projet_id, code: e.projet.code_projet, rfq: e.rfq.rfq_id }));
  console.log('DATES ' + JSON.stringify(reperes));
  process.exit(0);
}

console.log('1. H300 · 100 % · consultation menée jusqu’à la commande, documents finaux, SAV');
const h = await consultation({ ...H300, etape: 'commandee' });
const r = await appel('GET', `/interne/recherche?q=${encodeURIComponent('hyd pmp 0110a')}`, t.sav);
resume.push(`${h.projet.code_projet} · H300 · commandée (${h.commande.numero_commande}) · classement ${h.classement} · SAV « hyd pmp 0110a » → ${r[0]?.tag}`);
await repere(5, 2);
// Base v1.28 · E-155 (R-08 étape 2) : commentaires sur la datasheet de H300. Un commentaire corrigé par la révision 2
// et validé par le PM (quatre yeux), un commentaire du SAV resté ouvert et hérité par la révision 2 (« à vérifier »),
// un commentaire clos sans suite avec son motif.
const [dsH] = await appel('GET', `/interne/projets/${h.projet.projet_id}/documents?famille=DS`, h.ing);
const c1 = await appel('POST', `/interne/documents/${dsH.document_id}/commentaires`, h.ing, {
  revision_id: dsH.revision_id, page: 2, section: 'Moteurs de pompe · indice de protection',
  texte: 'L’indice IP55 n’apparaît pas pour PM-110B : à compléter avant la mise en service.',
});
await appel('POST', `/interne/commentaires/${c1.commentaire_id}/reponses`, h.ing2, { texte: 'Confirmé par Voltara Drives : IP55 sur les trois moteurs de pompe. La datasheet passe en révision 2.' });
await appel('POST', `/interne/documents/${dsH.document_id}/commentaires`, t.sav, {
  revision_id: dsH.revision_id, section: 'Raccordement', texte: 'Le couple de serrage des bornes n’est pas indiqué ; utile pour la maintenance.',
});
const c3 = await appel('POST', `/interne/documents/${dsH.document_id}/commentaires`, h.jpm, {
  revision_id: dsH.revision_id, page: 1, section: 'Cartouche', texte: 'Faut-il ajouter le logo du client sur le cartouche ?',
});
await appel('POST', `/interne/commentaires/${c3.commentaire_id}/cloture`, h.jpm, { motif: 'Cartouche Bômi conservé : le client n’exige pas son logo sur les datasheets.' });
const rev2 = await appel('POST', `/interne/documents/${dsH.document_id}/revisions`, h.ing, formulaire(
  { indice_revision: '2', statut_doc: 'IFC', commentaire: `IP55 ajouté pour PM-110B (commentaire n° ${c1.commentaire_id})` },
  { nom: 'DEMO-H300-DS-MOT-001_Datasheet_moteurs_rev2.xlsx', contenu: xlsx('Datasheet moteurs H300 (fictive), révision 2') },
));
traitement();
await appel('POST', `/interne/commentaires/${c1.commentaire_id}/correction`, h.ing, { revision_id: rev2.revision_id });
await appel('POST', `/interne/commentaires/${c1.commentaire_id}/validation`, h.jpm);
resume.push(`${h.projet.code_projet} · H300 · datasheet : 3 commentaires (1 corrigé par la révision 2 et validé, 1 ouvert « à vérifier », 1 clos sans suite)`);


let fan;
const AUTRES = [
  { code: 'R700', nom: 'Rénovation de la station d’épuration R700', clientNom: 'Port de Vellmar (fictif)', pm: 'Sophie Renard', n: 7, etape: 'attribuee',
    equipe: [['Dries Claessens', 'ING'], ['Lucas Thiry', 'ING'], ['Sarah Kinet', 'SAV']], fournisseurs: { A: 'Atlas Rotors', B: 'Kestrel Pompes', C: 'Voltara Drives' }, budget: [55000, 85000],
    cal: { creation: [84, 79], documents: [79, 64], publication: [62, 61], offres: [61, 42], analyse: [40, 30], preselection: [29, 12], attribution: [8, 3] } },
  { code: 'V900', nom: 'Unité de valorisation des boues V900', clientNom: 'Hydrovia Énergie (fictif)', pm: 'Aline Noël', n: 8, etape: 'validation',
    equipe: [['Marc Gérin', 'ING'], ['Nicolas Hermans', 'ING'], ['Nadia Adam', 'SAV']], fournisseurs: { A: 'Elmotec Industrie', B: 'Kestrel Pompes', C: 'Voltara Drives' }, budget: [52000, 82000],
    cal: { creation: [78, 72], documents: [72, 58], publication: [56, 55], offres: [55, 36], analyse: [34, 24], preselection: [22, 8], attribution: [4, 1] } },
  { code: 'K600', nom: 'Chaufferie biomasse K600', clientNom: 'Calderis Chimie (fictif)', pm: 'Bart Buyse', n: 6, etape: 'negociation',
    equipe: [['Nicolas Hermans', 'ING'], ['Lucas Thiry', 'ING'], ['Sarah Kinet', 'SAV']], fournisseurs: { A: 'Nordwind Moteurs', B: 'Kestrel Pompes', C: 'Atlas Rotors' }, budget: [50000, 80000],
    cal: { creation: [72, 66], documents: [66, 52], publication: [50, 49], offres: [49, 30], analyse: [28, 18], preselection: [16, 2] } },
  { code: 'C500', nom: 'Compresseurs d’air C500', clientNom: 'Calderis Chimie (fictif)', pm: 'Aline Noël', n: 5, etape: 'analyse',
    equipe: [['Lucas Thiry', 'ING'], ['Dries Claessens', 'ING'], ['Nadia Adam', 'SAV']], fournisseurs: { A: 'Elmotec Industrie', B: 'Atlas Rotors', C: 'Voltara Drives' }, budget: [50000, 80000],
    cal: { creation: [58, 52], documents: [52, 40], publication: [38, 37], offres: [36, 18], analyse: [15, 1] } },
  { code: 'T450', nom: 'Traitement des fumées T450', clientNom: 'Calderis Chimie (fictif)', pm: 'Sophie Renard', n: 9, etape: 'offres',
    equipe: [['Marc Gérin', 'ING'], ['Lucas Thiry', 'ING'], ['Nadia Adam', 'SAV']], fournisseurs: { A: 'Nordwind Moteurs', B: 'Elmotec Industrie', C: 'Atlas Rotors' }, budget: [48000, 78000],
    cal: { creation: [50, 44], documents: [44, 30], publication: [28, 27], offres: [27, 3] } },
  { code: 'F400', nom: 'Réseau incendie F400', clientNom: 'Port de Vellmar (fictif)', pm: 'Bart Buyse', n: 4, etape: 'publiee',
    equipe: [['Nicolas Hermans', 'ING'], ['Lucas Thiry', 'ING'], ['Sarah Kinet', 'SAV']], fournisseurs: { A: 'Nordwind Moteurs', B: 'Kestrel Pompes', C: 'Voltara Drives' }, budget: [45000, 75000],
    cal: { creation: [40, 34], documents: [34, 12], publication: [10, 9] } },
  { code: 'S350', nom: 'Station de relevage S350', clientNom: 'Hydrovia Énergie (fictif)', pm: 'Aline Noël', n: 10, etape: 'invitations',
    equipe: [['Nicolas Hermans', 'ING'], ['Dries Claessens', 'ING'], ['Olivier Toussaint', 'SAV']], fournisseurs: { A: 'Kestrel Pompes', B: 'Voltara Drives', C: 'Elmotec Industrie' }, budget: [42000, 70000],
    cal: { creation: [30, 24], documents: [24, 8], publication: [6, 5] } },
  { code: 'P300', nom: 'Station de pompage P300', clientNom: 'Hydrovia Énergie (fictif)', pm: 'Sophie Renard', n: 3, etape: 'brouillon',
    equipe: [['Dries Claessens', 'ING'], ['Marc Gérin', 'ING'], ['Olivier Toussaint', 'SAV']], fournisseurs: { A: 'Atlas Rotors', B: 'Elmotec Industrie', C: 'Voltara Drives' }, budget: [40000, 70000],
    cal: { creation: [21, 15], documents: [15, 4] } },
  { code: 'E200', nom: 'Extension de la station d’eau potable E200', clientNom: 'Port de Vellmar (fictif)', pm: 'Marie Jansen', n: 2, etape: 'preparation',
    equipe: [['Lucas Thiry', 'ING'], ['Marc Gérin', 'ING'], ['Karim Haddad', 'SAV']], fournisseurs: { A: 'Nordwind Moteurs', B: 'Atlas Rotors', C: 'Voltara Drives' }, budget: [45000, 72000],
    cal: { creation: [8, 5], documents: [5, 1] } },
];
const LIBELLE = {
  attribuee: '90 % · attribuée, commande à passer', validation: '80 % · attribution en cours de validation (ING fait, PM à faire)',
  negociation: '70 % · en négociation', analyse: '60 % · offres reçues, en analyse', offres: '50 % · offres reçues, analyse pas commencée',
  publiee: '40 % · publiée, en attente des offres', invitations: '30 % · fournisseurs invités, RFQ pas encore publiée',
  brouillon: '20 % · RFQ en brouillon, non publiée', preparation: '10 % · en préparation, sans RFQ',
};
for (const [i, c] of AUTRES.entries()) {
  console.log(`${i + 2}. ${c.code} · ${LIBELLE[c.etape]}`);
  const e = await consultation(c);
  resume.push(`${e.projet.code_projet} · ${c.code} · ${LIBELLE[c.etape]}${e.classement ? ` · classement ${e.classement}` : ''}`);
  if (c.code === 'F400') {
    // Second package : sa RFQ, jamais envoyée, a été annulée (besoin regroupé avec un autre lot)
    await repere(16, 15);
    const jetonBart = await connexion('Bart Buyse');
    const pk2 = await appel('POST', `/interne/projets/${e.projet.projet_id}/packages`, jetonBart, { type_package: 'FAN', nom: 'Ventilateurs de désenfumage (regroupés avec un autre lot)' });
    const rfq2 = await appel('POST', `/interne/packages/${pk2.package_id}/rfq`, e.ing, {});
    await appel('POST', `/interne/rfq/${rfq2.rfq_id}/annulation`, e.ing);
    resume.push(`${e.projet.code_projet} · F400 · ${pk2.code_package} : RFQ annulée avant envoi`);
  }
  if (c.code === 'E200') {
    // Second package en préparation, sans RFQ : E200 reste à 10 %
    await repere(1, 0);
    const jetonMarie = await connexion('Marie Jansen');
    fan = await appel('POST', `/interne/projets/${e.projet.projet_id}/packages`, jetonMarie, { type_package: 'FAN', nom: 'Ventilateurs de la tour d’aération (FAN-01)', budget_min_eur: 90000, budget_max_eur: 140000 });
    for (const nomF of ['Nordwind Moteurs', 'Voltara Drives']) await appel('POST', `/interne/packages/${fan.package_id}/panel`, jetonMarie, { fournisseur_id: org(nomF) });
    const fa = await appel('POST', `/interne/packages/${fan.package_id}/composants`, e.ing, { tag: 'F-130A', designation: 'Ventilateur d’aération, cellule A', type_composant: 'VENTILATEUR' });
    const fb = await appel('POST', `/interne/packages/${fan.package_id}/composants`, e.ing, { designation: 'Ventilateur d’aération, cellule B (tag client à venir)', type_composant: 'VENTILATEUR' });
    // v1.41 · E-172, usage 2 : datasheet de Bômi en PDF, liée aux deux ventilateurs, pas encore lue. En démonstration :
    // Exigences > « Importer de la datasheet » > « Lire les exigences » ; l'IA propose, l'ingénieur vérifie une à une.
    // PDF fixe à l'octet près : une réponse de l'IA enregistrée sur ce texte (IA_MODE=rejeu) serait retrouvée par l'empreinte
    // de la demande (celles d'avant le 16/12 ne le sont plus, voir le README).
    await appel('POST', `/interne/projets/${e.projet.projet_id}/documents`, e.ing, formulaire(
      { titre: 'Datasheet ventilateurs de la tour d’aération (PDF)', famille: 'DS', package_id: fan.package_id, indice_revision: '0', statut_doc: 'IFC',
        composant_ids: `${fa.composant_id},${fb.composant_id}` },
      { nom: 'DEMO-E200-DS-FAN-001_Datasheet_ventilateurs.pdf', contenu: datasheetFan01() },
    ));
    resume.push(`${e.projet.code_projet} · E200 · ${fan.code_package} : package en préparation, sans RFQ ; datasheet PDF à lire par l'IA`);
  }
}

// Projet complet CW500 (24/11) : six packages à des étapes différentes, dossier d'ingénierie complet (demo-cw500.mjs)
console.log(`${AUTRES.length + 2}. CW500 · projet complet : dossier du projet et six packages, de la commande au brouillon`);
const cw = await creerProjet(CW500);
await repere(...CW500.cal.dossier);
for (const [i, [famille, titre, origine, texte, classification]] of DOSSIER.entries()) {
  const tableur = ['CALC', 'LST', 'HAZ'].includes(famille);
  await appel('POST', `/interne/projets/${cw.projet.projet_id}/documents`, cw.ing, formulaire(
    { titre, famille, origine, classification, indice_revision: '0', statut_doc: 'IFC' },
    { nom: `DEMO-CW500-${String(i + 1).padStart(2, '0')}-${famille}.${tableur ? 'xlsx' : 'pdf'}`, contenu: tableur ? xlsx(texte) : pdf([[texte, 'Project CW500 (demonstration, fictitious data)']]) },
  ));
}
{
  const [famille, titre, origine, texte] = SECRET;
  await appel('POST', `/interne/projets/${cw.projet.projet_id}/documents`, cw.ing, formulaire(
    { titre, famille, origine, classification: 'SECRET', indice_revision: '0', statut_doc: 'IFC' },
    { nom: 'DEMO-CW500-SURETE.pdf', contenu: pdf([[texte]]) },
  ));
}
traitement();
let pmp;
for (const x of lotsCW500(ex, eur)) {
  const e = await lot({ ...cw, code: 'CW500' }, x.L, x);
  if (x.L.type === 'PMP') pmp = { e, x };
  resume.push(`${cw.projet.code_projet} · CW500 · ${e.pk.code_package} · ${x.etape}${e.classement ? ` · classement ${e.classement}` : ''}${e.commande ? ` · ${e.commande.numero_commande}` : ''}`);
}
// Base v1.31 · N49 option A, E-158 : fils de commentaires avec un fournisseur sur la datasheet du dossier publié de PMP-01
// (en analyse). Kestrel Pompes ouvre une question, l'ING répond ; l'ING ouvre une question à Kestrel, qui répond ; un
// commentaire interne sur la même pièce, que Kestrel ne voit jamais, pas plus qu'Elmotec ou Atlas Rotors.
{
  await repere(6, 2);
  const { e, x } = pmp;
  const nomC = x.fournisseurs.C;
  const jc = await connexionFournisseur(CONTACT[nomC][3], nomC);
  const piece = (await appel('GET', `/fournisseur/consultations/${e.rfq.rfq_id}`, jc)).dossier.find((p) => p.type_piece === 'DATASHEET');
  const q = await appel('POST', `/fournisseur/documents/${piece.document_id}/commentaires`, jc, {
    revision_id: piece.revision_id, section: 'Feuille Pompes, ligne NPSH', texte: 'Le NPSH disponible au bassin n’est pas indiqué. Pouvez-vous le préciser au débit de 2 600 m3/h ?' });
  await appel('POST', `/interne/commentaires/${q.commentaire_id}/reponses`, e.ing, { texte: 'NPSH disponible : 9,5 m au niveau bas du bassin. La datasheet sera complétée à la prochaine révision.' });
  const m = await appel('POST', `/interne/documents/${piece.document_id}/commentaires`, e.ing, {
    revision_id: piece.revision_id, section: 'Matériaux', texte: 'Merci de confirmer la nuance duplex des roues (1.4462 ou 1.4517) et le certificat matière fourni.',
    visibilite: 'FOURNISSEUR', fournisseur_id: org(nomC) });
  await appel('POST', `/fournisseur/commentaires/${m.commentaire_id}/reponses`, jc, { texte: 'Roues en 1.4517 (duplex moulé), certificat matière 3.1 selon EN 10204.' });
  await appel('POST', `/interne/documents/${piece.document_id}/commentaires`, e.ing, {
    revision_id: piece.revision_id, texte: 'Interne : reprendre le NPSH de 9,5 m dans la révision 2 de la datasheet, pour les trois soumissionnaires.' });
  resume.push(`${cw.projet.code_projet} · CW500 · ${e.pk.code_package} · datasheet : 2 fils avec ${nomC} (portail fournisseur), 1 commentaire interne`);
}
await repere(0, 0);

console.log('\nDémonstration prête : un projet par étape du processus RFQ (Delphine Lambert reste sans projet).');
for (const l of resume) console.log('   ' + l);
console.log(JSON.stringify({ projet: h.projet.projet_id, code: h.projet.code_projet, package: h.pk.package_id, rfq: h.rfq.rfq_id, composant: h.composants['PM-110A'].composant_id, commande: h.commande.commande_id, fan: fan.package_id }));
console.log('DATES ' + JSON.stringify(reperes));
