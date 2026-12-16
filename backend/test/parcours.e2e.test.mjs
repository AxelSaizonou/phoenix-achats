// Test de bout en bout : un package de la création du projet à la commande et aux documents
// finaux, sur la base PostgreSQL v1.7 réelle, au travers de l'API (et du service Python).
// Données FICTIVES, codes uniques à chaque exécution : rien n'est supprimé ni modifié d'existant.
// Prérequis : base démarrée, API lancée (AUTH_MODE=dev), amorçage fait (npm run amorcer -w backend).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API, appel, connexion, formulaire, pdf, pdfEicar, refus, sha256, traitement, xlsx } from './outils.mjs';

// Origine de l'API testée (PHOENIX_API_URL) : les liens de téléchargement sont relatifs à elle
const ORIGINE = new URL(API).origin;

const S = Date.now().toString(36).toUpperCase();
const t = {};
const etat = {};

test('0. Connexion des comptes fictifs (mode développement)', async () => {
  t.adm = await connexion('Frank Mertens');
  t.pm = await connexion('Marie Jansen');
  t.pm2 = await connexion('Delphine Lambert');
  t.ing = await connexion('Marc Gérin');
  t.ing2 = await connexion('Nicolas Hermans');
  t.sav = await connexion('Karim Haddad');
  const moi = await appel('GET', '/session/moi', t.pm);
  assert.equal(moi.compte.role, 'PM');
  assert.equal((await refus('GET', '/interne/projets')).statut, 401, 'sans jeton : 401');
  const faux = t.pm.slice(0, -4) + (t.pm.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  assert.equal((await refus('GET', '/interne/projets', faux)).statut, 401, 'jeton à signature fausse : 401');
});

test('1. Projet : créé par le PM (qui en devient PM), refusé à l’ING, auteur imposé', async () => {
  assert.equal((await refus('POST', '/interne/projets', t.ing, { nom: 'Essai interdit' })).statut, 403);
  const clients = await appel('GET', '/interne/organisations?type=CLIENT', t.pm);
  const p = await appel('POST', '/interne/projets', t.pm, { code_projet: 'SAISI-IGNORE', nom: 'Projet d’essai E2E', client_id: clients[0].organisation_id, cree_par: 999 });
  etat.projet = p.projet_id;
  etat.code = p.code_projet;
  assert.match(p.code_projet, /^BMI-\d{4}-\d{3,}$/, 'code projet généré par la base (E-97), valeur envoyée ignorée');
  const fiche = await appel('GET', `/interne/projets/${p.projet_id}`, t.pm);
  assert.equal(fiche.mon_role, 'PM');
  assert.equal(fiche.projet.cree_par_nom, 'Marie Jansen', 'auteur = compte du jeton, pas la valeur envoyée');
  assert.equal((await refus('GET', `/interne/projets/${p.projet_id}`, t.ing)).statut, 403, 'ING non affecté : 403');
});

test('2. Affectations par l’ADM (et refus au PM)', async () => {
  const comptes = await appel('GET', '/interne/admin/utilisateurs', t.adm);
  const id = (n) => comptes.find((c) => `${c.prenom ?? ''} ${c.nom}`.trim() === n).utilisateur_id;
  for (const [n, r] of [['Marc Gérin', 'ING'], ['Nicolas Hermans', 'ING'], ['Karim Haddad', 'SAV']]) {
    await appel('POST', `/interne/admin/projets/${etat.projet}/affectations`, t.adm, { utilisateur_id: id(n), role_code: r });
  }
  assert.equal((await refus('POST', `/interne/admin/projets/${etat.projet}/affectations`, t.pm, { utilisateur_id: id('Delphine Lambert'), role_code: 'ING' })).statut, 403);
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}`, t.adm)).statut, 403, 'ADM sans accès au contenu');
});

test('3. Package, budget, panel, composants, alias, exigences', async () => {
  const pk = await appel('POST', `/interne/projets/${etat.projet}/packages`, t.pm, { type_package: 'MOT', nom: 'Moteurs électriques', budget_min_eur: 51801.75, budget_max_eur: 84042 });
  etat.package = pk.package_id;
  assert.equal(pk.code_package, 'MOT-01', 'code package généré : type + rang (E-97)');
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/packages`, t.ing, { type_package: 'FAN', nom: 'Ventilateurs' })).statut, 403);
  const fous = await appel('GET', '/interne/organisations?type=FOURNISSEUR', t.pm);
  etat.fouA = fous.find((o) => o.nom === 'Nordwind Moteurs').organisation_id;
  etat.fouB = fous.find((o) => o.nom === 'Elmotec Industrie').organisation_id;
  for (const f of [etat.fouA, etat.fouB]) await appel('POST', `/interne/packages/${etat.package}/panel`, t.pm, { fournisseur_id: f });
  const sav = await appel('GET', `/interne/packages/${etat.package}`, t.sav);
  assert.equal(sav.budget_max_eur, undefined, 'budget masqué au SAV');

  const k1 = await appel('POST', `/interne/packages/${etat.package}/composants`, t.ing, { tag: 'M-201A', designation: 'Moteur ventilateur 55 kW', type_composant: 'MOTEUR' });
  const k2 = await appel('POST', `/interne/packages/${etat.package}/composants`, t.ing, { tag: 'M-202A', designation: 'Moteur pompe 160 kW', type_composant: 'MOTEUR' });
  // E-98 : tag facultatif à la création ; E-97 : la référence est générée par la base
  // (dans un package à part : un composant sans datasheet validée bloquerait la RFQ du package, D-18)
  const pkReserve = await appel('POST', `/interne/projets/${etat.projet}/packages`, t.pm, { type_package: 'PMP', nom: 'Pompes (réserve, test E-98)' });
  const sansTag = await appel('POST', `/interne/packages/${pkReserve.package_id}/composants`, t.ing, { designation: 'Pompe de réserve, tag client à venir', type_composant: 'POMPE' });
  assert.equal(sansTag.tag ?? null, null, 'composant créé sans tag (E-98)');
  assert.match(sansTag.reference, /^BMI-\d{4}-\d{3,}-PMP-\d{2,}-\d{3,}$/, 'référence générée (E-97)');
  etat.k1 = k1.composant_id;
  assert.equal(k1.reference, `${etat.code}-MOT-01-001`, 'référence composant générée (E-97)');
  etat.k2 = k2.composant_id;
  const aide = await appel('GET', `/interne/composants/verification-tag?projet=${etat.projet}&tag=m201a`, t.ing);
  assert.equal(aide.existants[0].existant, 'M-201A', 'aide à la saisie : écriture normalisée déjà prise');
  assert.equal((await refus('POST', `/interne/packages/${etat.package}/composants`, t.ing, { tag: 'm 201 a', designation: 'Doublon', type_composant: 'MOTEUR' })).statut, 409);
  const alias = await appel('POST', `/interne/composants/${etat.k1}/alias`, t.ing, { valeur: `42CWS-MTR-${S}`, type_alias: 'CLIENT' });
  await appel('POST', `/interne/alias/${alias.alias_id}/validation`, t.ing2);
  await appel('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'INDICE_PROTECTION', operateur: 'EGAL', valeur_texte: 'IP66', critique: true });
  await appel('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'PUISSANCE_NOMINALE', operateur: 'EGAL', valeur_min: 55 });
  assert.equal((await refus('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'INDICE_PROTECTION', operateur: 'MIN', valeur_min: 3 })).statut, 409, 'caractéristique texte : opérateur EGAL');
  // Base v1.32 · ticket #109 : tolérance (P1-2) et exigence interne (P1-6), saisies par l'API, relues telles quelles
  await appel('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'VITESSE', operateur: 'EGAL', valeur_min: 1500, tolerance_pct: 5 });
  await appel('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'MASSE', operateur: 'MAX', valeur_max: 900, visible_fournisseur: false });
  const critiqueTol = await refus('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'NIVEAU_SONORE', operateur: 'MAX', valeur_max: 80, critique: true, tolerance_pct: 2 });
  assert.equal(critiqueTol.statut, 400, 'v1.32 : tolérance refusée par la base sur une exigence non négociable');
  assert.match(critiqueTol.message, /non négociable n’a pas de tolérance/, 'v1.32 : message clair, lu dans la contrainte de la base');
  assert.equal((await refus('POST', `/interne/composants/${etat.k1}/exigences`, t.ing, { caracteristique: 'NIVEAU_SONORE', operateur: 'MAX', valeur_max: 80, tolerance_pct: 60 })).statut, 400,
    'v1.32 : tolérance au-delà de 50 % refusée dès la validation de la requête');
  const lues = (await appel('GET', `/interne/packages/${etat.package}/exigences`, t.ing)).exigences;
  assert.equal(Number(lues.find((e) => e.caracteristique === 'VITESSE').tolerance_pct), 5, 'v1.32 : tolérance relue');
  assert.equal(lues.find((e) => e.caracteristique === 'MASSE').visible_fournisseur, false, 'v1.32 : exigence interne relue comme interne');
});

test('4. Documents : dépôt en quarantaine, validation en 3 étapes et 3 personnes', async () => {
  const ds = await appel('POST', `/interne/projets/${etat.projet}/documents`, t.ing, formulaire(
    { reference: `BMI-DS-${S}-M-001`, titre: 'Motor datasheet', famille: 'DS', package_id: etat.package, indice_revision: '1', statut_doc: 'IFC', composant_ids: `${etat.k1},${etat.k2}` },
    { nom: 'DS_r1.xlsx', contenu: xlsx('DS ' + S) },
  ));
  etat.dsRev = ds.revision_id;
  // v1.23 · E-125 : la référence est attribuée par la base ; celle envoyée devient une référence externe historique
  assert.match(ds.reference, new RegExp(`^${etat.code}-MOT-01-\\d{3}-DS$`), 'référence attribuée par la base (E-125)');
  assert.match(ds.chemin_stockage, new RegExp(`^${etat.code.toLowerCase()}/mot-01/doc/${etat.code.toLowerCase()}-mot-01-\\d{3}-ds/rev-1/[0-9a-f]{64}\\.xlsx$`), 'adresse calculée par la base');
  const fiche = await appel('GET', `/interne/documents/${ds.document_id}`, t.ing);
  assert.ok(fiche.references.some((r) => r.valeur === `BMI-DS-${S}-M-001` && r.type_reference === 'HISTORIQUE'), 'ancienne référence gardée (E-125)');
  const lettre = await appel('POST', `/interne/projets/${etat.projet}/documents`, t.ing, formulaire(
    { titre: 'Lettre RFQ', famille: 'RFQ', package_id: etat.package, indice_revision: '1' },
    { nom: 'Lettre_RFQ.pdf', contenu: pdf([['Lettre RFQ ' + S]]) },
  ));
  etat.lettreRev = lettre.revision_id;
  assert.match(lettre.reference, new RegExp(`^${etat.code}-MOT-01-\\d{3}-RFQ$`), 'référence document générée, famille en fin (E-97)');
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/documents`, t.ing, formulaire(
    { reference: `X-${S}`, titre: 'Mauvais type', famille: 'AUTRE', indice_revision: '0' }, { nom: 'script.pdf', contenu: Buffer.from('MZ exécutable') },
  ))).statut, 415, 'type réel refusé');
  assert.equal((await refus('GET', `/interne/revisions/${etat.dsRev}/fichier`, t.ing)).statut, 409, 'fichier en analyse : 409');

  assert.equal((await refus('POST', `/interne/revisions/${etat.dsRev}/validations`, t.ing, { etape: 'VERIFICATION' })).statut, 409, 'ordre des étapes');
  // v1.37 · N58 : la vérification attend un responsable technique, désigné par le PM (un ING du projet) ; l'approbation revient au PM
  await appel('POST', `/interne/revisions/${etat.dsRev}/validations`, t.ing, { etape: 'AUTEUR' });
  const sansRt = await refus('POST', `/interne/revisions/${etat.dsRev}/validations`, t.ing2, { etape: 'VERIFICATION' });
  assert.equal(sansRt.statut, 409, 'aucun responsable technique désigné');
  const equipe = await appel('GET', `/interne/projets/${etat.projet}/equipe`, t.pm);
  const nicolas = equipe.membres.find((m) => m.nom === 'Nicolas Hermans');
  assert.equal((await refus('PATCH', `/interne/projets/${etat.projet}/equipe/${nicolas.utilisateur_id}`, t.ing2, { responsable_technique: true })).statut, 403, 'un ING ne se désigne pas');
  await appel('PATCH', `/interne/projets/${etat.projet}/equipe/${nicolas.utilisateur_id}`, t.pm, { responsable_technique: true });
  const marc = equipe.membres.find((m) => m.nom === 'Marc Gérin');
  // Changer de responsable technique : la marque passe d'un ING à l'autre, jamais deux à la fois
  await appel('PATCH', `/interne/projets/${etat.projet}/equipe/${marc.utilisateur_id}`, t.pm, { responsable_technique: true });
  assert.deepEqual((await appel('GET', `/interne/projets/${etat.projet}/equipe`, t.pm)).membres.filter((m) => m.responsable_technique).map((m) => m.nom), ['Marc Gérin']);
  await appel('PATCH', `/interne/projets/${etat.projet}/equipe/${nicolas.utilisateur_id}`, t.pm, { responsable_technique: true });
  assert.equal((await appel('GET', `/interne/documents/${ds.document_id}`, t.ing)).document.responsable_technique_nom, 'Nicolas Hermans', 'le document dit qui vérifie');
  for (const rev of [etat.dsRev, etat.lettreRev]) {
    if (rev !== etat.dsRev) await appel('POST', `/interne/revisions/${rev}/validations`, t.ing, { etape: 'AUTEUR' });
    assert.equal((await refus('POST', `/interne/revisions/${rev}/validations`, t.ing, { etape: 'VERIFICATION' })).statut, 409, 'trois personnes distinctes');
    assert.equal((await refus('POST', `/interne/revisions/${rev}/validations`, t.pm, { etape: 'VERIFICATION' })).statut, 409, 'le PM ne vérifie pas (T3)');
    await appel('POST', `/interne/revisions/${rev}/validations`, t.ing2, { etape: 'VERIFICATION', commentaire: 'Conforme' });
    await appel('POST', `/interne/revisions/${rev}/validations`, t.pm, { etape: 'APPROBATION' });
  }
  const qualite = (await appel('GET', '/interne/indicateurs', t.pm)).validation.find((v) => Number(v.projet_id) === etat.projet);
  assert.equal(Number(qualite.documents_approuves), 2, 'indicateur : deux documents approuvés');
  assert.equal(Number(qualite.pct_premier_passage), 100, 'indicateur : 100 % au premier passage');
  const doc = await appel('GET', `/interne/documents/${ds.document_id}`, t.pm);
  assert.equal(doc.revisions[0].approuvee, true);
});

test('5. Service de traitement : antivirus (contrôles locaux de développement)', async () => {
  const sortie = traitement();
  if (process.env.PHOENIX_TRAITEMENT !== 'docker') assert.match(sortie, /ANTIVIRUS/); // le service Docker ne renvoie pas sa sortie
  const lien = await appel('GET', `/interne/revisions/${etat.lettreRev}/fichier`, t.ing);
  assert.ok(lien.url.includes('/api/fichiers/telechargement/'));
  const r = await fetch(ORIGINE + lien.url);
  assert.equal(r.status, 200);
  assert.equal(sha256(Buffer.from(await r.arrayBuffer())), lien.empreinte_sha256, 'fichier reçu = fichier déposé (SHA-256)');
  const altere = lien.url.slice(0, -3) + 'abc';
  assert.equal((await fetch(ORIGINE + altere)).status, 404, 'lien altéré refusé');
});

test('6. RFQ : dossier, pièces, critères (PM), invitations, publication', async () => {
  const rfq = await appel('POST', `/interne/packages/${etat.package}/rfq`, t.ing, { numero_rfq: `RFQ-${S}-MOT-01` });
  etat.rfq = rfq.rfq_id;
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/LETTRE_RFQ`, t.ing, { obligatoire: true, formats_admis: ['application/pdf'] });
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/DATASHEET`, t.ing, { obligatoire: true });
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/OFFRE`, t.ing, { obligatoire: true });
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/DATASHEET_REMPLIE`, t.ing, { obligatoire: true });
  const futur = new Date(Date.now() + 14 * 864e5).toISOString();
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/publication`, t.ing, { date_limite: futur })).statut, 409, 'dossier incomplet : publication refusée par la base');
  await appel('POST', `/interne/rfq/${etat.rfq}/dossier`, t.ing, { revision_id: etat.lettreRev, type_piece: 'LETTRE_RFQ' });
  await appel('POST', `/interne/rfq/${etat.rfq}/dossier`, t.ing, { revision_id: etat.dsRev, type_piece: 'DATASHEET' });
  await appel('PUT', `/interne/rfq/${etat.rfq}/criteres`, t.ing, { criteres: [{ libelle: 'Prix', poids: 1 }] }); // v1.25 : l'ING fixe aussi la grille
  await appel('PUT', `/interne/rfq/${etat.rfq}/criteres`, t.pm, { criteres: [{ libelle: 'Conformité technique', poids: 0.6 }, { libelle: 'Prix normalisé', poids: 0.4 }] });
  // E-149 et leçon du 17/11 : la lettre part chez le fournisseur ; la route ne renvoie jamais la grille, même quand elle existe
  const lettre = await appel('GET', `/interne/rfq/${etat.rfq}/lettre`, t.ing);
  const brut = JSON.stringify(lettre);
  assert.ok(lettre.composants.length > 0, 'lettre : équipements repris');
  assert.doesNotMatch(brut, /Conformité technique|poids|"criteres"|prix_normalise|budget/i, 'lettre : ni critère, ni poids, ni prix normalisé, ni budget');
  // Base v1.32 · ticket #109 : l'exigence interne (masse) ne part pas ; la tolérance, outil d'évaluation interne, non plus
  const exigeesLettre = lettre.composants.flatMap((k) => k.exigences.map((e) => e.caracteristique));
  assert.ok(exigeesLettre.includes('Vitesse de rotation'), 'lettre : exigence ordinaire reprise');
  assert.ok(!exigeesLettre.includes('Masse'), 'lettre : exigence interne jamais reprise');
  assert.doesNotMatch(brut, /tolerance|visible_fournisseur/i, 'lettre : ni tolérance, ni indicateur interne');
  assert.equal((await appel('GET', `/interne/rfq/${etat.rfq}/lettre`, t.pm)).composants.length, lettre.composants.length, 'lettre : le PM la prépare aussi (E-150)');
  assert.equal((await refus('GET', `/interne/rfq/${etat.rfq}/lettre`, t.sav)).statut, 403, 'lettre : refusée au SAV');
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/invitations`, t.ing, { fournisseur_id: (await appel('GET', '/interne/organisations?type=FOURNISSEUR', t.pm)).find((o) => o.nom === 'Voltara Drives').organisation_id, email: `c-${S}@fournisseur-c.example`, nom: 'C' })).statut, 409, 'hors panel');
  const ia = await appel('POST', `/interne/rfq/${etat.rfq}/invitations`, t.ing, { fournisseur_id: etat.fouA, email: `camille.laurent.${S.toLowerCase()}@nordwind-moteurs.example`, nom: 'Laurent', prenom: `Camille${S}` });
  await appel('POST', `/interne/rfq/${etat.rfq}/invitations`, t.pm, { fournisseur_id: etat.fouB, email: `offres.${S.toLowerCase()}@fournisseur-b.example`, nom: `B${S}`, prenom: 'Contact' });
  etat.invA = ia.invitation_id;
  assert.equal((await refus('GET', `/interne/rfq/${etat.rfq}`, t.sav)).statut, 403, 'SAV : pas d’accès aux RFQ');
  const pub = await appel('POST', `/interne/rfq/${etat.rfq}/publication`, t.ing, { date_limite: futur, message_annonce: 'Merci de joindre la datasheet remplie.' });
  const annulation = await refus('POST', `/interne/projets/${etat.projet}/annulation`, t.pm, { motif: 'Essai après publication' });
  assert.equal(annulation.statut, 409, 'RFQ publiée : projet non annulable');
  assert.match(annulation.message, /publiée/);
  assert.equal(pub.statut, 'PUBLIEE');
  assert.equal((await appel('GET', `/interne/packages/${etat.package}`, t.pm)).statut, 'EN_CONSULTATION');
  assert.equal((await refus('PUT', `/interne/rfq/${etat.rfq}/pieces/GARANTIE`, t.ing, { obligatoire: false })).statut, 409, 'liste figée après publication');
});

test('7. Portail fournisseur : activation, dépôt, cloisonnement', async () => {
  t.fouA = await connexion(`Camille${S} Laurent`);
  t.fouB = await connexion(`Contact B${S}`);
  assert.equal((await refus('GET', '/interne/projets', t.fouA)).statut, 403, 'jeton fournisseur sur une route interne : 403');
  // 403 sur l'API des deux espaces ; 401 sur l'API fournisseur séparée (E-127), qui ne reconnaît même pas un jeton interne
  assert.ok([401, 403].includes((await refus('GET', '/fournisseur/consultations', t.ing)).statut), 'compte interne sur le portail : refusé');
  assert.equal((await refus('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA)).statut, 403, 'invitation non activée');
  await appel('POST', `/fournisseur/invitations/${etat.invA}/activation`, t.fouA);
  const liste = await appel('GET', '/fournisseur/consultations', t.fouB);
  await appel('POST', `/fournisseur/invitations/${liste.consultations.find((c) => c.rfq_id === etat.rfq).invitation_id}/activation`, t.fouB);
  const dossier = await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA);
  assert.equal(dossier.dossier.length, 2);
  const lien = await appel('GET', `/fournisseur/dossier/${etat.lettreRev}/fichier`, t.fouA);
  assert.ok(lien.url);

  const offreA = pdf([['OFFER No. SIM/A/BR/2026-0042', 'Nordwind Moteurs', 'Date: 2026-11-05'], ['Delivery terms: DAP Antwerpen', 'Total price: EUR 72 800,00', 'Lead time: 15 weeks ARO']]);
  const vA = await appel('POST', `/fournisseur/consultations/${etat.rfq}/versions`, t.fouA, formulaire({}, { nom: 'Offre_A_V0.pdf', contenu: offreA }));
  etat.vA0 = vA.version_id;
  assert.equal(vA.numero, 0);
  const vB = await appel('POST', `/fournisseur/consultations/${etat.rfq}/versions`, t.fouB, formulaire({}, { nom: 'Offre_B_V0.pdf', contenu: pdf([['Offre B', 'Total price: EUR 91 900,00']]) }));
  etat.vB0 = vB.version_id;
  const pB = await appel('POST', `/fournisseur/versions/${vB.version_id}/pieces`, t.fouB, formulaire({ type_piece: 'DATASHEET_REMPLIE' }, { nom: 'DS_remplie_B.xlsx', contenu: xlsx('B ' + S) }));
  // Lot C (amélioration 13) : accusé de dépôt, tel que la base l'a enregistré (empreinte du contenu reçu)
  assert.equal(vA.accuse.empreinte_sha256, sha256(offreA), 'accusé : empreinte SHA-256 du fichier reçu');
  assert.equal(vA.accuse.nom_origine, 'Offre_A_V0.pdf');
  assert.ok(vA.accuse.numero_rfq.startsWith('RFQ-') && Number(vA.accuse.taille_octets) === offreA.length && vA.accuse.depose_le, 'accusé : consultation, taille, date');
  assert.equal(pB.accuse.nom_origine, 'DS_remplie_B.xlsx', 'accusé d’une pièce');
  // Lot C : pièces obligatoires manquantes, comptées sur les pièces demandées seulement (A n'a pas déposé la datasheet remplie)
  const ligneA = (await appel('GET', '/fournisseur/consultations', t.fouA)).consultations.find((c) => c.rfq_id === etat.rfq);
  const ligneB = (await appel('GET', '/fournisseur/consultations', t.fouB)).consultations.find((c) => c.rfq_id === etat.rfq);
  assert.ok(Number(ligneA.nb_pieces_manquantes) >= 1, 'A : pièce obligatoire manquante signalée');
  assert.ok(Number(ligneB.nb_pieces_manquantes) < Number(ligneA.nb_pieces_manquantes), 'B : la datasheet déposée ne compte plus');
  const dossierA = await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA);
  assert.equal(dossierA.versions[0].empreinte_sha256, sha256(offreA), 'historique : accusé retrouvable');
  assert.equal((await refus('GET', `/fournisseur/versions/${etat.vB0}/fichier`, t.fouA)).statut, 404, 'A ne voit pas l’offre de B');
  assert.equal((await refus('POST', `/fournisseur/versions/${etat.vB0}/pieces`, t.fouA, formulaire({ type_piece: 'GARANTIE' }, { nom: 'g.pdf', contenu: pdf([['x']]) }))).statut, 404);
  // Base v1.33 · ticket #109 (P1-1) : prix détaillé par ligne, déposé une fois, total calculé par la base, cloisonné
  assert.ok([etat.k1, etat.k2].every((k) => dossierA.composants.some((c) => Number(c.composant_id) === k)), 'composants à chiffrer : ceux du package, lus par la vue');
  assert.ok(dossierA.devises.some((d) => d.code === 'EUR'), 'devises proposées');
  const lignesA = { devise: 'EUR', lignes: [{ composant_id: etat.k1, libelle: 'Moteur ventilateur 55 kW', quantite: 1, prix_unitaire: 70000 }, { libelle: 'Transport DAP Antwerpen', quantite: 2, prix_unitaire: 1400 }] };
  assert.equal((await refus('POST', `/fournisseur/versions/${etat.vA0}/lignes`, t.fouA, { devise: 'EUR', lignes: [{ libelle: 'x', quantite: 0, prix_unitaire: 1 }] })).statut, 400, 'quantité nulle refusée');
  assert.equal((await refus('POST', `/fournisseur/versions/${etat.vA0}/lignes`, t.fouB, lignesA)).statut, 404, 'B ne chiffre pas la version de A');
  const prixA = await appel('POST', `/fournisseur/versions/${etat.vA0}/lignes`, t.fouA, lignesA);
  assert.equal(Number(prixA.total.total), 72800, 'total calculé par la base (70 000 + 2 × 1 400)');
  assert.equal((await refus('POST', `/fournisseur/versions/${etat.vA0}/lignes`, t.fouA, lignesA)).statut, 409, 'second dépôt sur la même version refusé par la base');
  const prixVu = (await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA)).versions[0];
  assert.equal(prixVu.lignes.length, 2, 'lignes relues');
  assert.equal(Number(prixVu.total_lignes), 72800);
  assert.equal(Number(prixVu.lignes[1].montant), 2800, 'montant de la ligne calculé');
  assert.ok(!JSON.stringify(await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouB)).includes('Transport DAP Antwerpen'), 'B ne voit jamais les prix de A');
  const matrice = await appel('GET', `/interne/rfq/${etat.rfq}/prix-lignes`, t.ing);
  const colA = matrice.offres.find((o) => Number(o.total) === 72800);
  assert.ok(colA && colA.devise === 'EUR', 'comparaison interne : total de A par fournisseur');
  assert.equal(Number(matrice.montants.find((m) => m.offre_id === colA.offre_id && Number(m.composant_id) === etat.k1).montant), 70000, 'cellule composant × fournisseur');
  assert.equal(Number(matrice.montants.find((m) => m.offre_id === colA.offre_id && m.composant_id === null).montant), 2800, 'frais du package (ligne sans composant)');
  // C40 (base v1.17) : la base prévient l'ING et le PM du projet à chaque version déposée, jamais le SAV
  const alertes = await appel('GET', '/interne/notifications', t.pm);
  assert.ok(alertes.non_lues >= 2 && alertes.notifications.filter((n) => n.objet_type === 'offre').length >= 2, 'PM : une alerte par version déposée');
  assert.ok(alertes.notifications.some((n) => n.texte.startsWith('Offre déposée · ') && n.texte.includes(' · version 0 · RFQ-')), 'texte de l’alerte : fournisseur, version, RFQ');
  assert.ok((await appel('GET', '/interne/notifications', t.ing)).non_lues >= 2, 'ING : prévenu aussi');
  assert.equal((await appel('GET', '/interne/notifications', t.sav)).notifications.length, 0, 'SAV : jamais prévenu');
  const a0 = alertes.notifications[0];
  assert.equal((await refus('POST', `/interne/notifications/${a0.notification_id}/lecture`, t.ing)).statut, 404, 'alerte d’un autre compte : introuvable');
  await appel('POST', `/interne/notifications/${a0.notification_id}/lecture`, t.pm);
  assert.equal((await appel('GET', '/interne/notifications', t.pm)).non_lues, alertes.non_lues - 1, 'alerte marquée lue');
  // E-99 : la grille reste modifiable après réception des offres (CR du 26/10), jusqu'à la première note
  await appel('PUT', `/interne/rfq/${etat.rfq}/criteres`, t.pm, { criteres: [{ libelle: 'Conformité technique', poids: 0.6 }, { libelle: 'Prix normalisé', poids: 0.4 }] });
  await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: 'Question sur la peinture C5.' }));
  // C41 (base v1.18) : le même envoi rejoué avec la même clé (coupure réseau, second clic) ne crée qu'un message
  const rejouee = { 'Idempotency-Key': `parcours-${S}-question-rejouee` };
  const m1 = await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: `Question rejouée ${S}` }), rejouee);
  const m2 = await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: `Question rejouée ${S}` }), rejouee);
  assert.deepEqual(m2, m1, 'rejeu : même réponse que le premier envoi');
  const prives = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=PRIVE`, t.fouA);
  assert.equal(prives.messages.filter((m) => m.contenu === `Question rejouée ${S}`).length, 1, 'un seul message enregistré');
  const general = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=GENERAL`, t.fouA);
  assert.equal(general.ecriture, false);
  assert.ok(general.messages.some((m) => m.contenu.includes('datasheet remplie')));
});

test('7 bis. Révision de la RFQ publiée (E-104) : invisible avant publication, motif et message à tous, offres gardées', async () => {
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/revision`, t.sav)).statut, 403, 'SAV : pas de révision');
  await appel('POST', `/interne/rfq/${etat.rfq}/revision`, t.ing);
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/GARANTIE`, t.ing, { obligatoire: true, phase: 'COMMANDE' });
  let vu = await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA);
  assert.ok(!vu.demandees.some((d) => d.type_piece === 'GARANTIE'), 'révision non publiée : invisible du fournisseur');
  const avant = (await appel('GET', `/interne/rfq/${etat.rfq}`, t.ing)).rfq.date_limite;
  const nouvelle = new Date(new Date(avant).getTime() + 7 * 864e5).toISOString();
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/revision/publication`, t.ing, { motif: 'Court', date_limite: nouvelle })).statut, 400, 'motif trop court : 400');
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/revision/publication`, t.ing, { motif: 'Garantie demandée après la commande', date_limite: new Date(new Date(avant).getTime() - 864e5).toISOString() })).statut, 409, 'date limite plus tôt : refusée par la base');
  const pub = await appel('POST', `/interne/rfq/${etat.rfq}/revision/publication`, t.ing, { motif: 'Garantie demandée après la commande', date_limite: nouvelle });
  assert.equal(pub.indice_revision, 1);
  vu = await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA);
  assert.ok(vu.demandees.some((d) => d.type_piece === 'GARANTIE' && d.phase === 'COMMANDE'), 'après publication : pièce visible');
  assert.equal(vu.rfq.indice_revision, 1);
  assert.equal(vu.revisions.length, 1);
  assert.equal(vu.versions[vu.versions.length - 1].indice_rfq, 0, 'la V0 déjà déposée répond à l’indice 0');
  const general = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=GENERAL`, t.fouB);
  assert.ok(general.messages.some((m) => m.contenu.startsWith('RFQ révisée, indice 1 : Garantie demandée après la commande')), 'message à tous les fournisseurs');
  const fiche = await appel('GET', `/interne/rfq/${etat.rfq}`, t.pm);
  assert.equal(fiche.revisions[0].motif, 'Garantie demandée après la commande');
  // Révision ouverte puis abandonnée : rien ne reste
  await appel('POST', `/interne/rfq/${etat.rfq}/revision`, t.pm);
  await appel('PUT', `/interne/rfq/${etat.rfq}/pieces/DECLARATION_CE`, t.pm, { obligatoire: false, phase: 'COMMANDE' });
  await appel('DELETE', `/interne/rfq/${etat.rfq}/revision`, t.pm);
  const apres = await appel('GET', `/interne/rfq/${etat.rfq}`, t.pm);
  assert.equal(apres.rfq.revision_en_cours, false);
  assert.equal(apres.rfq.indice_revision, 1);
  assert.ok(!apres.pieces.some((x) => x.type_piece === 'DECLARATION_CE' && x.demandee), 'ajout de la révision abandonnée retiré');
});

test('7 ter. Documents de Phoenix cités dans la messagerie (base v1.27, E-154) : la base décide de ce qui est citable', async () => {
  const note = await appel('POST', `/interne/projets/${etat.projet}/documents`, t.ing, formulaire(
    { titre: `Grille interne d’analyse ${S}`, famille: 'SPEC', package_id: etat.package, indice_revision: '0' },
    { nom: 'Grille_interne.pdf', contenu: pdf([['Grille interne ' + S]]) },
  ));
  const dossier = (await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA)).dossier.map((p) => p.revision_id).sort();
  // Interne : les documents lisibles du projet ; général : exactement le dossier publié
  const interne = await appel('GET', `/interne/rfq/${etat.rfq}/citables?canal=INTERNE`, t.ing);
  assert.ok(interne.some((r) => r.revision_id === note.revision_id), 'interne : le document interne est citable');
  const general = await appel('GET', `/interne/rfq/${etat.rfq}/citables?canal=GENERAL`, t.ing);
  assert.deepEqual(general.map((r) => r.revision_id).sort(), dossier, 'général : seulement le dossier RFQ publié');
  // Fournisseur : seulement le dossier, et rien d'autre que ce qu'il voit déjà dans le dossier
  const fou = await appel('GET', `/fournisseur/consultations/${etat.rfq}/citables`, t.fouA);
  assert.deepEqual(fou.map((r) => r.revision_id).sort(), dossier, 'fournisseur : seulement le dossier RFQ publié');
  assert.deepEqual(Object.keys(fou[0]).sort(), ['indice_revision', 'nom_origine', 'reference', 'revision_id', 'statut_antivirus', 'titre', 'type_mime'], 'aucune donnée interne dans la réponse');
  const cite = [{ revision_id: dossier[0], page: 2, section: 'Article 4 · Livraison' }];
  await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: `Question sur la lettre ${S}`, citations: JSON.stringify(cite) }));
  const prives = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=PRIVE`, t.fouA);
  const m = prives.messages.find((x) => x.contenu === `Question sur la lettre ${S}`);
  assert.equal(m.citations.length, 1);
  assert.equal(m.citations[0].revision_id, dossier[0]);
  assert.equal(m.citations[0].page, 2);
  assert.equal(m.citations[0].section, 'Article 4 · Livraison');
  const hors = await refus('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: `Refusé ${S}`, citations: JSON.stringify([{ revision_id: note.revision_id }]) }));
  assert.ok(hors.statut >= 400 && hors.statut < 500 && /dossier RFQ publié/.test(hors.message), `fournisseur : document interne refusé par la base (${hors.statut} ${hors.message})`);
  const apres = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=PRIVE`, t.fouA);
  assert.ok(!apres.messages.some((x) => x.contenu === `Refusé ${S}`), 'refus : le message n’est pas enregistré non plus');
  // Bômi : la grille interne ne part pas dans le canal général, mais se cite dans le canal interne
  const gen = await refus('POST', `/interne/rfq/${etat.rfq}/messages`, t.ing, formulaire({ canal: 'GENERAL', contenu: `Annonce ${S}`, citations: JSON.stringify([{ revision_id: note.revision_id }]) }));
  assert.ok(gen.statut >= 400 && gen.statut < 500, 'général : document interne refusé');
  const fils = await appel('GET', `/interne/rfq/${etat.rfq}/fils`, t.ing);
  const offre = fils.fils.find((f) => f.canal === 'INTERNE').offre_id;
  await appel('POST', `/interne/rfq/${etat.rfq}/messages`, t.ing, formulaire({ canal: 'INTERNE', offre_id: offre, contenu: `Voir la grille ${S}`, citations: JSON.stringify([{ revision_id: note.revision_id, page: 1 }]) }));
  const internes = await appel('GET', `/interne/rfq/${etat.rfq}/messages?canal=INTERNE&offre=${offre}`, t.ing);
  assert.equal(internes.find((x) => x.contenu === `Voir la grille ${S}`).citations[0].revision_id, note.revision_id, 'interne : citation enregistrée et relue');
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/messages`, t.ing, formulaire({ canal: 'INTERNE', offre_id: offre, contenu: 'x', citations: 'pas du JSON' }))).statut, 400, 'citations illisibles : 400');
});

test('7 quater. Commentaires de document ouverts au fournisseur (base v1.31, N49 option A, E-158) : visibilité fixée par la base, cloisonnement entre fournisseurs', async () => {
  const pieceA = (await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA)).dossier.find((p) => p.revision_id === etat.lettreRev);
  const doc = pieceA.document_id;
  assert.ok(doc, 'dossier : identifiant du document de chaque pièce');
  assert.equal(Number(pieceA.nb_commentaires), 0, 'dossier : nombre de commentaires du fournisseur');
  // Bômi : la base propose les fournisseurs qui voient la révision (dossier publié de leur consultation)
  const proposes = await appel('GET', `/interne/revisions/${etat.lettreRev}/fournisseurs`, t.ing);
  assert.deepEqual(proposes.map((f) => Number(f.fournisseur_id)).sort(), [etat.fouA, etat.fouB].sort(), 'fournisseurs proposés : les deux invités');
  assert.equal((await refus('GET', `/interne/revisions/${etat.lettreRev}/fournisseurs`, t.sav)).statut, 403, 'SAV : ne choisit pas de fournisseur (fil tenu par l’ING et le PM)');
  assert.equal((await refus('POST', `/interne/documents/${doc}/commentaires`, t.ing, { revision_id: etat.lettreRev, texte: 'x', visibilite: 'FOURNISSEUR' })).statut, 400, 'fournisseur manquant : 400');
  const voltara = (await appel('GET', '/interne/organisations?type=FOURNISSEUR', t.pm)).find((o) => o.nom === 'Voltara Drives').organisation_id;
  const horsConsultation = await refus('POST', `/interne/documents/${doc}/commentaires`, t.ing, { revision_id: etat.lettreRev, texte: `Pour Voltara ${S}`, visibilite: 'FOURNISSEUR', fournisseur_id: voltara });
  assert.ok(horsConsultation.statut >= 400 && horsConsultation.statut < 500 && /ne voit pas/.test(horsConsultation.message), `fournisseur non invité : refusé par la base (${horsConsultation.statut} ${horsConsultation.message})`);
  const pourA = await appel('POST', `/interne/documents/${doc}/commentaires`, t.ing, { revision_id: etat.lettreRev, page: 1, section: 'Article 2', texte: `Précisez le délai de livraison ${S}`, visibilite: 'FOURNISSEUR', fournisseur_id: etat.fouA });
  assert.equal(pourA.visibilite, 'FOURNISSEUR');
  await appel('POST', `/interne/documents/${doc}/commentaires`, t.ing, { revision_id: etat.lettreRev, texte: `Note interne sur A ${S}` });

  // Fournisseur A : son seul fil, Bômi sous son nom d'entreprise, aucun champ interne
  const vuA = await appel('GET', `/fournisseur/documents/${doc}/commentaires`, t.fouA);
  assert.equal(vuA.commentaires.length, 1, 'A : seulement le commentaire ouvert pour lui');
  assert.equal(vuA.commentaires[0].ouvert_par_nom, 'Bômi Industrie', 'A : jamais le nom de l’employé');
  assert.deepEqual(vuA.revisions.map((r) => r.revision_id), [etat.lettreRev], 'A : seulement la révision publiée');
  const brutA = JSON.stringify(vuA);
  assert.doesNotMatch(brutA, /Note interne|Gérin|visibilite|fournisseur_id|motif|corrige|a_verifier|en_vigueur/i, 'A : ni commentaire interne, ni nom, ni champ interne');
  assert.deepEqual(Object.keys(vuA.commentaires[0]).sort(), ['commentaire_id', 'indice_commente', 'ouvert_le', 'ouvert_par_nom', 'ouvert_par_vous', 'page', 'reponses', 'revision_id', 'section', 'statut', 'texte'], 'A : champs choisis un à un');
  // Fournisseur B : rien du fil de A, et il ne peut pas y répondre
  assert.equal((await appel('GET', `/fournisseur/documents/${doc}/commentaires`, t.fouB)).commentaires.length, 0, 'B : ne lit pas le fil de A');
  assert.equal((await refus('POST', `/fournisseur/commentaires/${pourA.commentaire_id}/reponses`, t.fouB, { texte: 'Intrusion' })).statut, 404, 'B : ne répond pas dans le fil de A');
  // A répond : « répondu » ; l'ING le retrouve dans « Mes tâches » (pas d'alerte de la cloche pour une action du fournisseur)
  await appel('POST', `/fournisseur/commentaires/${pourA.commentaire_id}/reponses`, t.fouA, { texte: `Livraison en 15 semaines ${S}` });
  const fil = (await appel('GET', `/interne/documents/${doc}/commentaires`, t.ing)).find((c) => c.commentaire_id === pourA.commentaire_id);
  assert.equal(fil.statut, 'REPONDU');
  assert.equal(fil.fournisseur_nom, 'Nordwind Moteurs', 'Bômi : fournisseur du fil');
  assert.equal(fil.reponses[0].auteur_fournisseur, true, 'Bômi : réponse marquée comme venant du fournisseur');
  const tachesIng = await appel('GET', '/interne/taches', t.ing);
  assert.ok(tachesIng.some((x) => x.titre === 'Lire la réponse du fournisseur' && x.detail.startsWith('Nordwind Moteurs · Lettre RFQ (') && x.lien === `/documents/${doc}#commentaires`), 'ING : réponse du fournisseur dans « Mes tâches », document nommé en clair, code entre parenthèses (N45)');
  // A ouvre son propre commentaire : la base impose la visibilité FOURNISSEUR et son organisation
  const deA = await appel('POST', `/fournisseur/documents/${doc}/commentaires`, t.fouA, { revision_id: etat.lettreRev, page: 2, texte: `La peinture C5 est-elle exigée ? ${S}` });
  etat.comDossier = deA.commentaire_id;
  const interne = (await appel('GET', `/interne/documents/${doc}/commentaires`, t.pm)).find((c) => c.commentaire_id === deA.commentaire_id);
  assert.equal(interne.visibilite, 'FOURNISSEUR');
  assert.equal(Number(interne.fournisseur_id), etat.fouA, 'fournisseur fixé par la base');
  assert.ok((await appel('GET', '/interne/taches', t.pm)).some((x) => x.titre === 'Répondre à un commentaire' && x.detail.includes('La peinture C5')), 'PM : commentaire du fournisseur à traiter');
  await appel('POST', `/interne/commentaires/${deA.commentaire_id}/reponses`, t.pm, { texte: `Oui, C5-M ${S}` });
  const vuA2 = await appel('GET', `/fournisseur/documents/${doc}/commentaires`, t.fouA);
  const sien = vuA2.commentaires.find((c) => c.commentaire_id === deA.commentaire_id);
  assert.equal(sien.ouvert_par_vous, true);
  assert.equal(sien.statut, 'REPONDU');
  assert.equal(sien.reponses[0].auteur, 'Bômi Industrie');
  assert.equal(sien.reponses[0].de_vous, false);
  assert.doesNotMatch(JSON.stringify(vuA2), /Jansen|Gérin/, 'A : aucun nom d’employé');
  assert.equal(Number((await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouA)).dossier.find((p) => p.revision_id === etat.lettreRev).nb_commentaires), 2, 'A : compteur du dossier');
  assert.equal(Number((await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouB)).dossier.find((p) => p.revision_id === etat.lettreRev).nb_commentaires), 0, 'B : compteur à zéro');
  // Hors de son portail : le document interne du projet n'existe pas pour lui ; la clôture reste à Bômi
  const noteInterne = (await appel('GET', `/interne/projets/${etat.projet}/documents`, t.ing)).find((d) => d.titre === `Grille interne d’analyse ${S}`);
  assert.equal((await refus('GET', `/fournisseur/documents/${noteInterne.document_id}/commentaires`, t.fouA)).statut, 404, 'document interne : introuvable');
  assert.equal((await refus('POST', `/fournisseur/documents/${noteInterne.document_id}/commentaires`, t.fouA, { revision_id: noteInterne.revision_id ?? etat.lettreRev, texte: 'x' })).statut, 404);
  await appel('POST', `/interne/commentaires/${pourA.commentaire_id}/cloture`, t.ing, { motif: 'Réponse reçue, délai noté' });
  const clos = (await appel('GET', `/fournisseur/documents/${doc}/commentaires`, t.fouA)).commentaires.find((c) => c.commentaire_id === pourA.commentaire_id);
  assert.equal(clos.statut, 'CLOS_SANS_SUITE', 'A : voit le fil clos');
  assert.doesNotMatch(JSON.stringify(clos), /délai noté/, 'A : jamais le motif de clôture');
  assert.equal((await refus('POST', `/fournisseur/commentaires/${pourA.commentaire_id}/reponses`, t.fouA, { texte: 'Encore' })).statut, 409, 'fil clos : réponse refusée par la base');
});

test('8. Extraction Python, validation des valeurs, prix normalisé, notation, comparaison', async () => {
  traitement(); // antivirus des offres
  traitement(); // extraction des fichiers devenus sains
  const offres = await appel('GET', `/interne/rfq/${etat.rfq}/offres`, t.ing);
  etat.offreA = offres.offres.find((o) => o.fournisseur === 'Nordwind Moteurs').offre_id;
  etat.offreB = offres.offres.find((o) => o.fournisseur === 'Elmotec Industrie').offre_id;
  const oA = await appel('GET', `/interne/offres/${etat.offreA}`, t.ing);
  const prix = oA.valeurs.find((v) => v.champ === 'PRIX_TOTAL');
  assert.equal(prix.trouve, true, 'prix trouvé dans le PDF');
  assert.equal(prix.valeur_brute, '72 800,00');
  assert.equal(oA.valeurs.find((v) => v.champ === 'INCOTERM').valeur_brute, 'DAP Antwerpen');
  // v1.25 · E-150 : le PM a tous les droits de l'ING ; c'est lui qui valide ici (le droit de l'ING est testé par la base)
  await appel('PUT', `/interne/versions/${etat.vA0}/valeurs-extraites`, t.pm, { valeurs: oA.valeurs.map((v) => (v.trouve ? { champ: v.champ, statut: 'VALIDEE' } : { champ: v.champ, statut: 'CORRIGEE', valeur_validee: 'saisie ING' })) });
  // v1.23 · E-145 : le PM saisit le prix normalisé, l'ING le lit
  assert.equal((await refus('PUT', `/interne/versions/${etat.vA0}/prix-normalise`, t.ing, { montant_eur: 72800, justification: 'Saisie par l’ingénieur' })).statut, 403, 'prix normalisé refusé à l’ING (E-145)');
  for (const [v, m] of [[etat.vA0, 72800], [etat.vB0, 91900]]) await appel('PUT', `/interne/versions/${v}/prix-normalise`, t.pm, { montant_eur: m, justification: 'DAP Antwerpen, périmètre de base' });
  const grille = await appel('GET', `/interne/rfq/${etat.rfq}/notation`, t.ing);
  for (const o of grille.offres) {
    assert.ok(o.conformite.total > 0, 'grille : nombre d\'exigences comparées');
    assert.ok(o.conformite.conformes <= o.conformite.total, 'grille : conformes parmi les exigences');
  }
  for (const c of grille.criteres) {
    await appel('PUT', `/interne/versions/${etat.vA0}/notes/${c.critere_id}`, t.ing, { note: 4.5, justification: 'Essai' });
    await appel('PUT', `/interne/versions/${etat.vB0}/notes/${c.critere_id}`, t.ing, { note: 3, justification: 'Essai' });
  }
  // v1.25 : le PM note aussi (même note, pour garder le classement attendu)
  await appel('PUT', `/interne/versions/${etat.vA0}/notes/${grille.criteres[0].critere_id}`, t.pm, { note: 4.5, justification: 'Relu par le PM' });
  // v1.25 : la grille n'est plus figée ; un critère déjà noté se modifie mais ne se retire pas
  const gardes = grille.criteres.map((c) => ({ critere_id: c.critere_id, libelle: c.libelle, poids: Number(c.poids) }));
  await appel('PUT', `/interne/rfq/${etat.rfq}/criteres`, t.ing, { criteres: gardes });
  assert.equal((await refus('PUT', `/interne/rfq/${etat.rfq}/criteres`, t.pm, { criteres: [{ ...gardes[0], poids: 1 }] })).statut, 409, 'critère déjà noté : retrait refusé par la base');
  const comp = await appel('GET', `/interne/rfq/${etat.rfq}/comparaison`, t.pm);
  assert.equal(comp.offres[0].fournisseur, 'Nordwind Moteurs');
  assert.equal(Number(comp.offres[0].score_sur_5), 4.5);
  assert.equal(comp.offres[0].rang, 1);
  assert.equal(comp.offres[0].complete, false, 'A incomplète : datasheet remplie manquante');
  // Amélioration 9 : toutes les informations lues dans l'offre, et le délai ramené en semaines (null si l'offre n'en donne pas de lisible)
  assert.equal(comp.offres[0].valeurs.INCOTERM.valeur, 'DAP Antwerpen', 'comparaison : informations de l’offre');
  assert.equal(comp.offres[0].delai_semaines, 15, 'délai « 15 weeks ARO » ramené à 15 semaines');
  const csv = await (await fetch(`${API}/interne/rfq/${etat.rfq}/comparaison.csv`, { headers: { Authorization: `Bearer ${t.pm}` } })).text();
  assert.ok(csv.split('\r\n')[0].includes('"Délai (semaines)"'), 'export : colonne du délai en semaines');
});

test('8 bis. Demande de clarification avec sa question (base v1.29, N32, E-156) : un seul bloc, lue par le fournisseur ; non lus et alerte de réponse (v1.30)', async () => {
  // L'ancienne route ne passe plus « en clarification » ; une question vide est refusée
  assert.equal((await refus('POST', `/interne/offres/${etat.offreA}/statut`, t.ing, { statut: 'EN_CLARIFICATION' })).statut, 400);
  assert.equal((await refus('POST', `/interne/offres/${etat.offreA}/clarification`, t.ing, { question: '   ' })).statut, 400);
  const question = `Merci de confirmer la classe de rendement ${S}`;
  const r = await appel('POST', `/interne/offres/${etat.offreA}/clarification`, t.ing, { question });
  assert.equal(r.statut, 'EN_CLARIFICATION');
  assert.ok(r.message_id > 0, 'la question est un message du fil privé');
  const vu = await appel('GET', `/fournisseur/consultations/${etat.rfq}/messages?canal=PRIVE`, t.fouA);
  assert.ok(vu.messages.some((m) => m.contenu === question), 'le fournisseur lit la question dans son fil privé');
  // v1.30 · Messages non lus (amélioration 8) : la question est non lue jusqu'à ce que le portail marque le fil lu
  assert.ok(vu.non_lus >= 1, 'la question est un message non lu pour le fournisseur');
  const ligne = async () => (await appel('GET', '/fournisseur/consultations', t.fouA)).consultations.find((c) => c.rfq_id === etat.rfq);
  assert.ok(Number((await ligne()).non_lus_prive) >= 1, 'liste des consultations : non lus du canal privé');
  assert.ok((await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages/lecture`, t.fouA, { canal: 'PRIVE' })).marques_lus >= 1);
  assert.equal(Number((await ligne()).non_lus_prive), 0, 'fil privé marqué lu');
  // v1.30 · Alerte (amélioration 16) : la réponse du fournisseur pendant la clarification prévient l'ING et le PM
  await appel('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouA, formulaire({ contenu: `Classe IE3 confirmée ${S}` }));
  for (const qui of [t.ing, t.pm]) {
    const a = (await appel('GET', '/interne/notifications', qui)).notifications.find((n) => n.objet_type === 'offre' && n.objet_id === etat.offreA && n.texte.startsWith('Réponse à la clarification · '));
    assert.ok(a && !a.lue_le, 'alerte « réponse à la clarification » non lue');
  }
  assert.equal((await appel('GET', '/interne/notifications', t.sav)).notifications.length, 0, 'SAV : jamais prévenu');
  // Amélioration 11 : « Mes tâches » propose de lire la réponse, à l'ING comme au PM ; le SAV n'a aucune tâche d'achat ni de validation
  for (const qui of [t.ing, t.pm]) {
    const taches = await appel('GET', '/interne/taches', qui);
    assert.ok(taches.some((x) => x.type === 'CLARIFICATION' && x.lien.startsWith(`/offres/${etat.offreA}`) && x.code_projet), 'tâche « lire la réponse à la clarification », avec son projet');
  }
  assert.deepEqual(await appel('GET', '/interne/taches', t.sav), [], 'SAV : aucune tâche (ni validation de document, ni achat)');
  const prive = async () => (await appel('GET', `/interne/rfq/${etat.rfq}/fils`, t.ing)).fils.find((f) => f.canal === 'PRIVE' && f.offre_id === etat.offreA);
  assert.ok((await prive()).non_lus >= 1, 'ING : la réponse est non lue dans le fil privé');
  assert.equal((await refus('POST', `/interne/rfq/${etat.rfq}/fils/lecture`, t.ing, { canal: 'PRIVE' })).statut, 400, 'fil privé : offre obligatoire');
  await appel('POST', `/interne/rfq/${etat.rfq}/fils/lecture`, t.ing, { canal: 'PRIVE', offre_id: etat.offreA });
  assert.equal((await prive()).non_lus, 0, 'ING : fil marqué lu, pour lui seul');
  assert.ok((await appel('GET', `/interne/rfq/${etat.rfq}/fils`, t.pm)).fils.find((f) => f.canal === 'PRIVE' && f.offre_id === etat.offreA).non_lus >= 1, 'PM : toujours non lu');
  await appel('POST', `/interne/offres/${etat.offreA}/statut`, t.ing, { statut: 'DEPOSEE' }); // clarification close : la suite du parcours reprend
});

test('9. Présélection : dérogation exigée, validation PM, canaux privés fermés', async () => {
  const sans = await refus('POST', `/interne/rfq/${etat.rfq}/decisions`, t.ing, { offre_id: etat.offreA, type_decision: 'PRESELECTION', justification: 'Meilleur score' });
  assert.equal(sans.statut, 409);
  assert.match(sans.message, /incomplète/i);
  const d = await appel('POST', `/interne/rfq/${etat.rfq}/decisions`, t.ing, { offre_id: etat.offreA, type_decision: 'PRESELECTION', justification: 'Meilleur score', derogation_incompletude: 'Datasheet remplie demandée en négociation' });
  assert.equal((await refus('POST', `/interne/decisions/${d.decision_id}/action`, t.ing, { action: 'VALIDATION_PM' })).statut, 403);
  await appel('POST', `/interne/decisions/${d.decision_id}/action`, t.pm, { action: 'VALIDATION_PM', commentaire: 'D’accord' });
  assert.equal((await appel('GET', `/interne/offres/${etat.offreA}`, t.ing)).offre.statut, 'PRESELECTIONNEE');
  const ferme = await refus('POST', `/fournisseur/consultations/${etat.rfq}/messages`, t.fouB, formulaire({ contenu: 'Encore une question' }));
  assert.equal(ferme.statut, 409, 'canal privé de B fermé après la présélection');
  assert.equal((await appel('GET', '/fournisseur/consultations', t.fouB)).consultations.find((c) => c.rfq_id === etat.rfq).statut_offre, 'DEPOSEE', 'B non informé avant l’attribution');
});

test('10. Négociation, version finale, attribution (ING puis PM distinct), commande', async () => {
  await appel('POST', `/interne/offres/${etat.offreA}/statut`, t.ing, { statut: 'EN_NEGOCIATION' });
  const vf = await appel('POST', `/fournisseur/consultations/${etat.rfq}/versions`, t.fouA, formulaire({ est_finale: true }, { nom: 'Offre_A_finale.pdf', contenu: pdf([['Offre finale A', 'Total price: EUR 71 500,00']]) }));
  assert.equal(vf.est_finale, true);
  await appel('POST', `/fournisseur/versions/${vf.version_id}/pieces`, t.fouA, formulaire({ type_piece: 'DATASHEET_REMPLIE' }, { nom: 'DS_remplie_A.xlsx', contenu: xlsx('A ' + S) }));
  const att = await appel('POST', `/interne/rfq/${etat.rfq}/decisions`, t.ing, { offre_id: etat.offreA, type_decision: 'ATTRIBUTION', justification: 'Version finale conforme', derogation_incompletude: 'Informations d’en-tête de la version finale saisies après extraction' });
  assert.equal((await refus('POST', `/interne/decisions/${att.decision_id}/action`, t.pm, { action: 'VALIDATION_PM' })).statut, 409, 'validation ING requise avant le PM');
  await appel('POST', `/interne/decisions/${att.decision_id}/action`, t.ing2, { action: 'VALIDATION_ING' });
  await appel('POST', `/interne/decisions/${att.decision_id}/action`, t.pm, { action: 'VALIDATION_PM' });
  const offres = (await appel('GET', `/interne/rfq/${etat.rfq}/offres`, t.pm)).offres;
  assert.equal(offres.find((o) => o.offre_id === etat.offreA).statut, 'ATTRIBUEE');
  assert.equal(offres.find((o) => o.offre_id === etat.offreB).statut, 'NON_RETENUE');
  assert.equal((await refus('PUT', `/interne/versions/${etat.vB0}/prix-normalise`, t.pm, { montant_eur: 1, justification: 'Essai après attribution' })).statut, 409, 'dossier figé après l’attribution');
  assert.equal((await refus('POST', `/interne/offres/${etat.offreA}/commande`, t.ing, formulaire({ numero_commande: `PO-${S}`, montant: 71500, date_commande: '2026-11-14' }, { nom: 'PO.pdf', contenu: pdf([['PO']]) }))).statut, 403, 'commande : PM');
  const cmd = await appel('POST', `/interne/offres/${etat.offreA}/commande`, t.pm, formulaire({ numero_commande: `PO-${S}-001`, montant: 71500, devise: 'EUR', date_commande: '2026-11-14' }, { nom: `PO-${S}-001_signe.pdf`, contenu: pdf([['Bon de commande ' + S]]) }));
  etat.commande = cmd.commande_id;
  assert.equal((await appel('GET', `/interne/packages/${etat.package}`, t.pm)).statut, 'COMMANDE');
  assert.equal((await appel('GET', '/fournisseur/consultations', t.fouB)).consultations.find((c) => c.rfq_id === etat.rfq).statut_offre, 'NON_RETENUE');
  // US-21 : le fournisseur non retenu ne voit ni le nom ni le montant du gagnant
  const vueB = JSON.stringify([await appel('GET', '/fournisseur/consultations', t.fouB), await appel('GET', `/fournisseur/consultations/${etat.rfq}`, t.fouB), await appel('GET', '/fournisseur/commandes', t.fouB)]);
  assert.equal(vueB.includes('Nordwind Moteurs'), false, 'US-21 : nom du gagnant invisible pour le non-retenu');
  assert.equal(/71\s?500/.test(vueB), false, 'US-21 : montant du gagnant invisible pour le non-retenu');
  assert.equal(vueB.includes(`PO-${S}`), false, 'US-21 : numéro de commande du gagnant invisible');
});

test('11. Documents finaux du fournisseur, vérification ING, SAV', async () => {
  const cmds = await appel('GET', '/fournisseur/commandes', t.fouA);
  assert.equal(cmds.find((c) => c.commande_id === etat.commande).montant, 71500);
  assert.equal((await appel('GET', '/fournisseur/commandes', t.fouB)).length, 0, 'B ne voit pas la commande de A');
  const d = await appel('POST', `/fournisseur/commandes/${etat.commande}/documents`, t.fouA, formulaire({ reference: `DOC-FOU-OM-${S}`, titre: 'Manuel O&M M-201', famille: 'OM', indice_revision: '0' }, { nom: 'OM_M201.pdf', contenu: pdf([['Manuel O&M']]) }));
  await appel('POST', `/interne/documents/${d.document_id}/composants`, t.ing, { composant_id: etat.k1 });
  traitement();
  const savAvant = await appel('GET', `/interne/composants/${etat.k1}`, t.sav);
  assert.equal(savAvant.documents.some((x) => x.document_id === d.document_id), false, 'SAV : document final non validé invisible');
  // v1.25 · E-150 : le PM valide aussi un document final ; le SAV, lui, reste refusé
  assert.equal((await refus('POST', `/interne/documents/${d.document_id}/verification`, t.sav, { decision: 'VALIDE' })).statut, 403);
  await appel('POST', `/interne/documents/${d.document_id}/verification`, t.pm, { decision: 'VALIDE' });
  const resultats = await appel('GET', `/interne/recherche?q=${encodeURIComponent('42cws mtr ' + S.toLowerCase())}`, t.sav);
  assert.equal(resultats[0].tag, 'M-201A', 'recherche par toute écriture (alias client, casse et tirets ignorés)');
  const fiche = await appel('GET', `/interne/composants/${etat.k1}`, t.sav);
  assert.equal(fiche.achat.fournisseur, 'Nordwind Moteurs');
  assert.equal(fiche.achat.montant, undefined, 'SAV : aucun montant');
  assert.equal(fiche.achat.prix_normalise, undefined);
  assert.ok(fiche.documents.some((x) => x.document_id === d.document_id), 'document validé visible du SAV');
  assert.equal(fiche.exigences.length, 0);
  assert.equal((await refus('GET', `/interne/commandes/${etat.commande}/fichier`, t.sav)).statut >= 400, true);

  // N61 (Axel, 27/11) : le fournisseur dépose, depuis un fil de commentaire, la révision corrigée de SON document final ;
  // la note cite le commentaire, une réponse le signale à Bômi, qui déclare puis valide la correction (quatre yeux)
  const fichierPdf = (nom, texte) => ({ nom, contenu: pdf([[texte]]) });
  const d2 = await appel('POST', `/fournisseur/commandes/${etat.commande}/documents`, t.fouA, formulaire({ titre: 'Certificat matière', famille: 'OM', indice_revision: '0' }, fichierPdf('Cert_0.pdf', 'Certificat')));
  const cm = await appel('POST', `/interne/documents/${d2.document_id}/commentaires`, t.ing, { revision_id: d2.revision_id, texte: `Nuance des roues absente ${S}`, visibilite: 'FOURNISSEUR', fournisseur_id: etat.fouA });
  assert.equal((await refus('POST', `/interne/commentaires/${cm.commentaire_id}/revision-corrigee`, t.ing, formulaire({ indice_revision: '1' }, fichierPdf('x.pdf', 'x')))).statut, 409, 'Bômi ne dépose pas la révision d’un document du fournisseur');
  assert.equal((await refus('POST', `/fournisseur/commentaires/${cm.commentaire_id}/revision-corrigee`, t.fouB, formulaire({ indice_revision: '1' }, fichierPdf('x.pdf', 'x')))).statut, 404, 'B : commentaire introuvable');
  assert.equal((await refus('POST', `/fournisseur/commentaires/${etat.comDossier}/revision-corrigee`, t.fouA, formulaire({ indice_revision: '9' }, fichierPdf('x.pdf', 'x')))).statut, 403, 'pièce du dossier : elle appartient à Bômi');
  const rc = await appel('POST', `/fournisseur/commentaires/${cm.commentaire_id}/revision-corrigee`, t.fouA, formulaire({ indice_revision: '1', commentaire: 'nuance 1.4517 ajoutée' }, fichierPdf('Cert_1.pdf', 'Certificat 1.4517')));
  assert.equal(rc.note, `Corrige le commentaire n° ${cm.commentaire_id} : nuance 1.4517 ajoutée`, 'note de la révision');
  const fil = (await appel('GET', `/interne/documents/${d2.document_id}/commentaires`, t.ing)).find((x) => x.commentaire_id === cm.commentaire_id);
  assert.ok(fil.statut === 'REPONDU' && fil.reponses.some((r) => r.auteur_fournisseur && r.texte.startsWith('Révision 1 déposée')), 'réponse du fournisseur dans le fil');
  assert.ok((await appel('GET', '/interne/taches', t.ing)).some((x) => x.titre === 'Lire la réponse du fournisseur' && x.lien === `/documents/${d2.document_id}#commentaires`), 'ING : dans « Mes tâches »');
  const fiche2 = await appel('GET', `/interne/documents/${d2.document_id}`, t.ing);
  assert.equal(fiche2.revisions.find((r) => r.revision_id === rc.revision_id).commentaire, rc.note);
  await appel('POST', `/interne/commentaires/${cm.commentaire_id}/correction`, t.ing, { revision_id: rc.revision_id });
  await appel('POST', `/interne/commentaires/${cm.commentaire_id}/validation`, t.pm);
  assert.equal((await appel('GET', `/fournisseur/documents/${d2.document_id}/commentaires`, t.fouA)).commentaires[0].statut, 'VALIDE', 'le fournisseur voit le fil validé');
  traitement();
});

test('11 bis. Export du package (US-27) : ING et PM, natif + CSV, refusé au SAV, journalisé', async () => {
  const r = await fetch(`${API}/interne/packages/${etat.package}/export.zip`, { headers: { Authorization: `Bearer ${t.pm}` } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), new RegExp(`${etat.code}-MOT-01_export\\.zip`));
  const zip = Buffer.from(await r.arrayBuffer()).toString('latin1');
  for (const nom of ['LISEZMOI.txt', 'inventaire.csv', 'composants.csv', 'offres.csv', 'commandes.csv', 'documents/', 'offres/Nordwind Moteurs/', 'commandes/Nordwind Moteurs/']) {
    assert.ok(zip.includes(nom), `l'export contient ${nom}`);
  }
  assert.ok(zip.includes(`${etat.code}-MOT-01-001`), 'inventaire : référence du composant');
  assert.equal((await refus('GET', `/interne/packages/${etat.package}/export.zip`, t.sav)).statut, 403, 'SAV : pas d’export');
  assert.equal((await refus('GET', `/interne/packages/${etat.package}/export.zip`, t.adm)).statut, 403, 'ADM : pas d’export');
});

test('12. Journal : PM oui, SAV et ING non ; lectures journalisées ; pas d’e-mail', async () => {
  const j = await appel('GET', `/interne/projets/${etat.projet}/journal?jours=1&limite=1000`, t.pm);
  assert.ok(j.evenements.some((e) => e.action === 'RECHERCHE' || e.action === 'CONSULTATION'), 'consultations SAV journalisées');
  assert.ok(j.evenements.some((e) => e.action === 'TELECHARGEMENT'), 'téléchargements journalisés');
  assert.ok(j.evenements.some((e) => e.action === 'EXPORT' && e.objet_type === 'package'), 'export du package journalisé');
  assert.ok(j.evenements.some((e) => e.objet_type === 'decision' && e.action === 'UPDATE'));
  assert.equal(JSON.stringify(j.evenements).includes('@nordwind-moteurs.example'), false, 'aucune adresse e-mail dans le journal');
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}/journal`, t.sav)).statut, 403);
  // v1.23 · E-147 : l'ING lit le journal de son projet ; métier et technique séparés, rien n'est retiré
  const jIng = await appel('GET', `/interne/projets/${etat.projet}/journal?jours=1&limite=1000&categorie=METIER`, t.ing);
  assert.ok(jIng.evenements.length > 0 && jIng.evenements.every((e) => e.categorie === 'METIER'), 'journal métier lu par l’ING');
  assert.ok(jIng.evenements.some((e) => e.objet_type === 'decision'), 'une décision est une action métier');
  const jTech = await appel('GET', `/interne/projets/${etat.projet}/journal?jours=1&limite=1000&categorie=TECHNIQUE`, t.ing);
  assert.ok(jTech.evenements.some((e) => e.action === 'TELECHARGEMENT') && jTech.evenements.every((e) => e.categorie === 'TECHNIQUE'), 'téléchargements au journal technique');
  const adm = await appel('GET', '/interne/admin/journal?jours=1', t.adm);
  assert.equal(adm[0].details, undefined, 'ADM : sans contenu métier');
});

test('13. Quarantaine : fichier EICAR rejeté, jamais téléchargeable', async () => {
  const d = await appel('POST', `/interne/projets/${etat.projet}/documents`, t.ing, formulaire({ reference: `BMI-EICAR-${S}`, titre: 'Essai antivirus', famille: 'AUTRE', indice_revision: '0' }, { nom: 'eicar.pdf', contenu: pdfEicar() }));
  traitement();
  const doc = await appel('GET', `/interne/documents/${d.document_id}`, t.ing);
  assert.equal(doc.revisions[0].statut_antivirus, 'REJETE');
  const r = await refus('GET', `/interne/revisions/${d.revision_id}/fichier`, t.ing);
  assert.equal(r.statut, 409);
  assert.match(r.message, /EICAR/);
});

test('14. Clôture du projet : date d’installation obligatoire', async () => {
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/cloture`, t.pm, {})).statut, 400);
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/cloture`, t.ing, { date_installation: '2026-11-20' })).statut, 403);
  const p = await appel('POST', `/interne/projets/${etat.projet}/cloture`, t.pm, { date_installation: '2026-11-20' });
  assert.equal(p.statut, 'CLOTURE');
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/reprise`, t.pm)).statut, 409, 'reprise : projet non archivé');
  await appel('POST', `/interne/projets/${etat.projet}/reouverture`, t.pm);
});
