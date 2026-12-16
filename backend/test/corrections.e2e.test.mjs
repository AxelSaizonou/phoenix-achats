// Corrections de la réunion du 04/11 (compte rendu A1 à A6), au travers de l'API, sur la base v1.8 réelle :
// A1 affectation par le PM (E-109), A3 renommage avec motif (E-110), A5 types de composant par package
// (E-111), A6 exigence désactivée visible, réactivée ou supprimée avant publication (E-106).
// Données FICTIVES, codes uniques à chaque exécution : rien d'existant n'est modifié.
// Prérequis : base démarrée, API lancée (AUTH_MODE=dev), amorçage fait (npm run amorcer -w backend).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appel, connexion, formulaire, refus, xlsx } from './outils.mjs';

const t = {};
const etat = {};

test('0. Connexion des comptes fictifs et projet d’essai', async () => {
  t.adm = await connexion('Frank Mertens');
  t.pm = await connexion('Marie Jansen');
  t.pm2 = await connexion('Delphine Lambert');
  t.ing = await connexion('Marc Gérin');
  t.sav = await connexion('Karim Haddad');
  const p = await appel('POST', '/interne/projets', t.pm, { nom: `Projet corrections 04/11 ${Date.now().toString(36)}` });
  etat.projet = p.projet_id;
  etat.nom = p.nom;
  etat.code = p.code_projet;
});

test('A1 · E-109 : le PM affecte et retire les ingénieurs et le SAV de son projet', async () => {
  const eq = await appel('GET', `/interne/projets/${etat.projet}/equipe`, t.pm);
  assert.equal(eq.membres.length, 1, 'au départ, le PM seul');
  assert.ok(eq.membres[0].moi && eq.membres[0].role_code === 'PM');
  assert.ok(eq.affectables.every((a) => a.role_defaut !== 'ADM' && a.email === undefined), 'ni ADM ni e-mail dans la liste des affectables');
  const id = (n) => eq.affectables.find((a) => a.nom === n).utilisateur_id;
  etat.ing = id('Marc Gérin');
  etat.sav = id('Karim Haddad');
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}`, t.ing)).statut, 403, 'ING non affecté : 403');
  await appel('POST', `/interne/projets/${etat.projet}/equipe`, t.pm, { utilisateur_id: etat.ing, role_code: 'ING' });
  await appel('POST', `/interne/projets/${etat.projet}/equipe`, t.pm, { utilisateur_id: etat.sav, role_code: 'SAV' });
  assert.equal((await appel('GET', `/interne/projets/${etat.projet}`, t.ing)).mon_role, 'ING', 'ING affecté par le PM : accès au projet');
  assert.equal((await refus('POST', `/interne/projets/${etat.projet}/equipe`, t.pm, { utilisateur_id: id('Delphine Lambert'), role_code: 'PM' })).statut, 400,
    'un autre PM : refusé (réservé à l’ADM)');
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}/equipe`, t.ing)).statut, 403, 'l’ING ne gère pas l’équipe');
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}/equipe`, t.pm2)).statut, 403, 'un PM d’un autre projet non plus');
  const moi = eq.membres[0].utilisateur_id;
  assert.equal((await refus('PATCH', `/interne/projets/${etat.projet}/equipe/${moi}`, t.pm, { actif: false })).statut, 409,
    'le PM ne retire pas sa propre affectation (règle de la base)');
  await appel('PATCH', `/interne/projets/${etat.projet}/equipe/${etat.sav}`, t.pm, { actif: false });
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}`, t.sav)).statut, 403, 'SAV retiré : plus d’accès');
  const apres = await appel('GET', `/interne/projets/${etat.projet}/equipe`, t.pm);
  assert.equal(apres.membres.find((m) => m.utilisateur_id === etat.sav).actif, false, 'retrait = désactivation, l’affectation reste visible');
});

test('E-116 : l’ADM supplée le PM absent, il affecte un ingénieur et remplace un PM', async () => {
  const eq = await appel('GET', `/interne/projets/${etat.projet}/equipe`, t.pm);
  const id = (n) => eq.affectables.find((a) => a.nom === n).utilisateur_id;
  const jordan = id('Delphine Lambert');
  await appel('POST', `/interne/admin/projets/${etat.projet}/affectations`, t.adm, { utilisateur_id: jordan, role_code: 'PM' });
  assert.equal((await appel('GET', `/interne/projets/${etat.projet}`, t.pm2)).mon_role, 'PM', 'un second PM affecté par l’ADM accède au projet');
  await appel('PATCH', `/interne/admin/projets/${etat.projet}/affectations/${jordan}`, t.adm, { actif: false });
  assert.equal((await refus('GET', `/interne/projets/${etat.projet}`, t.pm2)).statut, 403, 'retiré par l’ADM : plus d’accès');
  await appel('PATCH', `/interne/admin/projets/${etat.projet}/affectations/${etat.sav}`, t.adm, { actif: true });
  assert.equal((await appel('GET', `/interne/projets/${etat.projet}`, t.sav)).mon_role, 'SAV', 'l’ADM rétablit une affectation à la place du PM');
  await appel('PATCH', `/interne/admin/projets/${etat.projet}/affectations/${etat.sav}`, t.adm, { actif: false });
});

test('E-121 : un ADM ne se donne pas accès au contenu', async () => {
  const comptes = await appel('GET', '/interne/admin/utilisateurs', t.adm);
  const moi = comptes.find((c) => c.role_defaut === 'ADM').utilisateur_id;
  assert.equal((await refus('PATCH', `/interne/admin/utilisateurs/${moi}`, t.adm, { role_defaut: 'ING' })).statut, 400, 'il ne change pas son propre rôle');
  assert.ok((await refus('POST', `/interne/admin/projets/${etat.projet}/affectations`, t.adm, { utilisateur_id: moi, role_code: 'ING' })).statut >= 400, 'il ne s’affecte pas');
  assert.ok((await refus('PATCH', `/interne/admin/utilisateurs/${etat.ing}`, t.adm, { role_defaut: 'ADM' })).statut >= 400, 'un compte affecté ne devient pas ADM');
});

test('A3 · E-110 : renommer le projet exige un motif, gardé au journal ; le code ne change pas', async () => {
  assert.equal((await refus('PATCH', `/interne/projets/${etat.projet}`, t.pm, { nom: 'Nouveau nom sans motif' })).statut, 400, 'sans motif : 400');
  assert.equal((await refus('PATCH', `/interne/projets/${etat.projet}`, t.ing, { nom: 'Renommé par l’ING', motif: 'Essai interdit' })).statut, 403, 'ING : 403');
  const r = await appel('PATCH', `/interne/projets/${etat.projet}`, t.pm, { nom: `${etat.nom} (renommé)`, motif: 'Nom contractuel corrigé (avenant 2)' });
  assert.equal(r.nom, `${etat.nom} (renommé)`);
  const fiche = await appel('GET', `/interne/projets/${etat.projet}`, t.pm);
  assert.equal(fiche.projet.code_projet, etat.code, 'code inchangé (E-97)');
  const j = await appel('GET', `/interne/projets/${etat.projet}/journal?objet=projet`, t.pm);
  const ren = j.evenements.find((e) => e.action === 'RENOMMAGE');
  assert.ok(ren, 'action RENOMMAGE au journal');
  assert.equal(ren.details.ancien, etat.nom);
  assert.equal(ren.details.motif, 'Nom contractuel corrigé (avenant 2)');
});

test('A5 · E-111 : seuls les types de composant admis par le type du package sont acceptés', async () => {
  const refs = await appel('GET', '/interne/referentiels', t.ing);
  const fan = refs.types_par_package.filter((x) => x.type_package === 'FAN').map((x) => x.type_composant);
  assert.ok(fan.includes('VENTILATEUR') && !fan.includes('MOTEUR'), 'FAN admet le ventilateur, pas le moteur');
  const pk = await appel('POST', `/interne/projets/${etat.projet}/packages`, t.pm, { type_package: 'FAN', nom: 'Ventilateurs (test A5)' });
  etat.package = pk.package_id;
  const r = await refus('POST', `/interne/packages/${pk.package_id}/composants`, t.ing, { designation: 'Moteur dans un package ventilateur', type_composant: 'MOTEUR' });
  assert.equal(r.statut, 409, 'moteur dans un package ventilateur : refusé par la base');
  assert.match(r.message, /hors du package FAN/);
  const sansType = await refus('POST', `/interne/packages/${pk.package_id}/composants`, t.ing, { designation: 'Composant sans type' });
  assert.equal(sansType.statut, 400, 'composant sans type : refusé par l\'API');
  assert.match(sansType.message, /type de composant obligatoire/);
  const k = await appel('POST', `/interne/packages/${pk.package_id}/composants`, t.ing, { designation: 'Ventilateur de tour, cellule A', type_composant: 'VENTILATEUR' });
  etat.composant = k.composant_id;
  await appel('POST', `/interne/packages/${pk.package_id}/composants`, t.ing, { designation: 'Arbre de transmission, cellule A', type_composant: 'ARBRE' });
});

test('A5 · E-111 : la liste des types par package est gérée par l’ADM seul', async () => {
  assert.equal((await refus('POST', '/interne/admin/types-par-package', t.pm, { type_package: 'FAN', type_composant: 'MOTEUR' })).statut, 403, 'PM : 403');
  await appel('POST', '/interne/admin/types-par-package', t.adm, { type_package: 'FAN', type_composant: 'MOTEUR' });
  assert.equal((await refus('POST', '/interne/admin/types-par-package', t.adm, { type_package: 'FAN', type_composant: 'MOTEUR' })).statut, 409, 'doublon : 409');
  await appel('DELETE', '/interne/admin/types-par-package/FAN/MOTEUR', t.adm);
  assert.equal((await refus('DELETE', '/interne/admin/types-par-package/FAN/MOTEUR', t.adm)).statut, 404, 'déjà retiré : 404');
});

test('A6 · E-106 : exigence désactivée visible, réactivée, puis supprimée avec un motif avant publication', async () => {
  const e = await appel('POST', `/interne/composants/${etat.composant}/exigences`, t.ing, { caracteristique: 'DEBIT', operateur: 'MIN', valeur_min: 120 });
  await appel('POST', `/interne/exigences/${e.exigence_id}/desactivation`, t.ing);
  let liste = await appel('GET', `/interne/packages/${etat.package}/exigences`, t.ing);
  assert.equal(liste.exigences.find((x) => x.exigence_id === e.exigence_id)?.actif, false, 'désactivée : toujours listée, marquée inactive');
  await appel('POST', `/interne/exigences/${e.exigence_id}/reactivation`, t.ing);
  liste = await appel('GET', `/interne/packages/${etat.package}/exigences`, t.ing);
  assert.equal(liste.exigences.find((x) => x.exigence_id === e.exigence_id)?.actif, true, 'réactivée');
  // v1.41 · E-172, usage 2 : seule une exigence proposée par l'IA se vérifie ; la base refuse une saisie à la main
  assert.equal(liste.exigences.find((x) => x.exigence_id === e.exigence_id)?.ia_verifiee_le, null, 'saisie à la main : rien à vérifier');
  const r = await refus('POST', `/interne/exigences/${e.exigence_id}/verification`, t.ing);
  assert.equal(r.statut, 409, 'vérifier une saisie à la main : refusé par la base (règle métier)');
  assert.match(r.message, /vérifiée une seule fois/);
  assert.equal((await refus('POST', `/interne/exigences/${e.exigence_id}/suppression`, t.ing, {})).statut, 400, 'sans motif : 400');
  assert.equal((await refus('POST', `/interne/exigences/${e.exigence_id}/suppression`, t.sav, { motif: 'Essai interdit' })).statut, 403, 'SAV retiré : 403');
  await appel('POST', `/interne/exigences/${e.exigence_id}/suppression`, t.ing, { motif: 'Saisie en double, reprise de la datasheet' });
  liste = await appel('GET', `/interne/packages/${etat.package}/exigences`, t.ing);
  assert.equal(liste.exigences.some((x) => x.exigence_id === e.exigence_id), false, 'supprimée');
  const j = await appel('GET', `/interne/projets/${etat.projet}/journal?objet=exigence`, t.pm);
  assert.ok(j.evenements.some((x) => x.action === 'SUPPRESSION' && x.details?.motif === 'Saisie en double, reprise de la datasheet'), 'motif au journal');
});

test('v1.14 : un compte du groupe SAV ne reçoit que le rôle SAV', async () => {
  const r = await refus('POST', `/interne/projets/${etat.projet}/equipe`, t.pm, { utilisateur_id: etat.sav, role_code: 'ING' });
  assert.equal(r.statut, 409);
  assert.match(r.message, /groupe SAV/);
});

test('v1.14 : annuler un projet créé par erreur, avec un motif, sans rien effacer', async () => {
  const p = await appel('POST', '/interne/projets', t.pm, { nom: `Projet à annuler ${Date.now().toString(36)}` });
  assert.equal((await refus('POST', `/interne/projets/${p.projet_id}/annulation`, t.pm, { motif: 'Non' })).statut, 400, 'motif trop court');
  assert.equal((await refus('POST', `/interne/projets/${p.projet_id}/annulation`, t.ing, { motif: 'Essai par un ingénieur' })).statut, 403);
  const a = await appel('POST', `/interne/projets/${p.projet_id}/annulation`, t.pm, { motif: 'Projet créé en double' });
  assert.equal(a.statut, 'ANNULE');
  assert.equal((await refus('POST', `/interne/projets/${p.projet_id}/annulation`, t.pm, { motif: 'Projet créé en double' })).statut, 409, 'une seule fois');
  assert.equal((await refus('POST', `/interne/projets/${p.projet_id}/packages`, t.pm, { type_package: 'MOT', nom: 'Interdit' })).statut, 409, 'lecture seule');
  assert.equal((await appel('GET', '/interne/projets', t.pm)).some((x) => x.projet_id === p.projet_id), false, 'hors de la liste par défaut');
  assert.equal((await appel('GET', '/interne/projets?statut=ANNULE', t.pm)).some((x) => x.projet_id === p.projet_id), true, 'visible dans l’onglet Annulé');
  const j = await appel('GET', `/interne/projets/${p.projet_id}/journal?objet=projet`, t.pm);
  assert.ok(j.evenements.some((x) => x.action === 'ANNULATION' && x.details?.motif === 'Projet créé en double'), 'motif au journal');
});

test('v1.14 : caractéristiques proposées par type de composant, gérées par l’ADM', async () => {
  const refs = await appel('GET', '/interne/referentiels', t.ing);
  assert.ok(refs.caracteristiques_par_type.some((x) => x.type_composant === 'MOTEUR' && x.caracteristique === 'PUISSANCE_NOMINALE'));
  assert.equal((await refus('POST', '/interne/admin/caracteristiques-par-type', t.pm, { type_composant: 'MOTEUR', caracteristique: 'MASSE' })).statut, 403);
  await appel('POST', '/interne/admin/caracteristiques-par-type', t.adm, { type_composant: 'MOTEUR', caracteristique: 'MASSE' });
  await appel('DELETE', '/interne/admin/caracteristiques-par-type/MOTEUR/MASSE', t.adm);
  assert.equal((await refus('DELETE', '/interne/admin/caracteristiques-par-type/MOTEUR/MASSE', t.adm)).statut, 404);
});
test('Indicateurs : vues de la base limitées aux projets du compte', async () => {
  const k = await appel('GET', '/interne/indicateurs', t.pm);
  assert.ok(Array.isArray(k.rfq) && Array.isArray(k.budget) && Array.isArray(k.avancement));
  assert.ok(k.avancement.every((p) => typeof p.code_projet === 'string'), 'avancement par projet');
  const sav = await appel('GET', '/interne/indicateurs', t.sav);
  assert.equal(sav.rfq.length + sav.budget.length + sav.avancement.length, 0, 'SAV : aucun indicateur d’achat');
});

test('v1.28 · E-155 : commentaire sur une révision, réponse, correction par la révision suivante, quatre yeux, héritage', async () => {
  const p = await appel('POST', '/interne/projets', t.pm, { nom: `Projet commentaires ${Date.now().toString(36)}` });
  const eq = await appel('GET', `/interne/projets/${p.projet_id}/equipe`, t.pm);
  const id = (n) => eq.affectables.find((a) => a.nom === n).utilisateur_id;
  await appel('POST', `/interne/projets/${p.projet_id}/equipe`, t.pm, { utilisateur_id: id('Marc Gérin'), role_code: 'ING' });
  await appel('POST', `/interne/projets/${p.projet_id}/equipe`, t.pm, { utilisateur_id: id('Karim Haddad'), role_code: 'SAV' });
  const doc = await appel('POST', `/interne/projets/${p.projet_id}/documents`, t.ing,
    formulaire({ titre: 'Datasheet commentée', famille: 'DS', indice_revision: 'A' }, { nom: 'DS_A.xlsx', contenu: xlsx('Datasheet A') }));
  const url = `/interne/documents/${doc.document_id}/commentaires`;
  const c = await appel('POST', url, t.ing, { revision_id: doc.revision_id, page: 2, section: 'Tableau 3', texte: 'Puissance absente pour la cellule A.' });
  assert.equal(c.statut, 'OUVERT');
  assert.equal((await refus('GET', url, t.pm2)).statut, 404, 'PM d’un autre projet : le document et ses commentaires n’existent pas pour lui');
  assert.equal((await refus('POST', url, t.ing, { revision_id: doc.revision_id, page: 0, texte: 'x' })).statut, 400, 'page 0 refusée par la validation');
  await appel('POST', `/interne/commentaires/${c.commentaire_id}/reponses`, t.sav, { texte: 'Relevé sur site : 45 kW.' });
  let liste = await appel('GET', url, t.pm);
  assert.equal(liste[0].statut, 'REPONDU', 'réponse du SAV : « répondu », posé par la base');
  assert.equal(liste[0].reponses.length, 1);
  const b = await appel('POST', `/interne/documents/${doc.document_id}/revisions`, t.ing, formulaire({ indice_revision: 'B' }, { nom: 'DS_B.xlsx', contenu: xlsx('Datasheet B') }));
  liste = await appel('GET', `${url}?statut=ouverts`, t.pm);
  assert.ok(liste[0].a_verifier && liste[0].indice_en_vigueur === 'B' && liste[0].indice_commente === 'A', 'héritage : « à vérifier sur la révision B »');
  assert.equal((await refus('POST', `/interne/commentaires/${c.commentaire_id}/correction`, t.ing, { revision_id: doc.revision_id })).statut, 409,
    'la révision commentée ne corrige pas son propre commentaire');
  await appel('POST', `/interne/commentaires/${c.commentaire_id}/correction`, t.ing, { revision_id: b.revision_id });
  const yeux = await refus('POST', `/interne/commentaires/${c.commentaire_id}/validation`, t.ing);
  assert.ok(yeux.statut === 409 && /quatre yeux/.test(yeux.message), 'quatre yeux : la base refuse, l’API relaie son motif');
  assert.equal((await refus('POST', `/interne/commentaires/${c.commentaire_id}/validation`, t.sav)).statut, 409, 'le SAV ne valide pas');
  await appel('POST', `/interne/commentaires/${c.commentaire_id}/validation`, t.pm);
  liste = await appel('GET', url, t.pm);
  assert.ok(liste[0].statut === 'VALIDE' && liste[0].indice_correction === 'B' && liste[0].valide_par_nom && liste[0].corrige_par_nom,
    'trace : corrigé par la révision B, validé par une autre personne');
  assert.equal((await appel('GET', `${url}?statut=ouverts`, t.pm)).length, 0, 'filtre « non clos » : plus rien');
  assert.equal((await refus('POST', `/interne/commentaires/${c.commentaire_id}/reponses`, t.sav, { texte: 'Encore' })).statut, 409, 'commentaire clos : plus de réponse');
  // Clôture sans suite (motif) et correction refusée (motif écrit par la base dans le fil)
  const c2 = await appel('POST', url, t.pm, { revision_id: b.revision_id, texte: 'Logo du client sur le cartouche ?' });
  assert.equal((await refus('POST', `/interne/commentaires/${c2.commentaire_id}/cloture`, t.pm, { motif: 'non' })).statut, 400, 'motif trop court');
  await appel('POST', `/interne/commentaires/${c2.commentaire_id}/cloture`, t.pm, { motif: 'Le client n’exige pas son logo' });
  const c3 = await appel('POST', url, t.pm, { revision_id: doc.revision_id, section: 'Peinture', texte: 'Système C4 exigé.' });
  await appel('POST', `/interne/commentaires/${c3.commentaire_id}/correction`, t.ing, { revision_id: b.revision_id });
  await appel('POST', `/interne/commentaires/${c3.commentaire_id}/reouverture`, t.pm, { motif: 'C4 toujours absent' });
  const r3 = (await appel('GET', url, t.pm)).find((x) => x.commentaire_id === c3.commentaire_id);
  assert.ok(r3.statut === 'OUVERT' && r3.revision_correction_id === null && r3.reponses.some((x) => x.texte === 'Correction par la révision B refusée : C4 toujours absent'),
    'correction refusée : commentaire rouvert, révision refusée et motif dans le fil');
});

test('27/11 · Révision corrigée déposée depuis un commentaire : révision, note et « corrigé » d’un seul bloc, plusieurs commentaires', async () => {
  const p = await appel('POST', '/interne/projets', t.pm, { nom: `Projet révision corrigée ${Date.now().toString(36)}` });
  const eq = await appel('GET', `/interne/projets/${p.projet_id}/equipe`, t.pm);
  const id = (n) => eq.affectables.find((a) => a.nom === n).utilisateur_id;
  await appel('POST', `/interne/projets/${p.projet_id}/equipe`, t.pm, { utilisateur_id: id('Marc Gérin'), role_code: 'ING' });
  await appel('POST', `/interne/projets/${p.projet_id}/equipe`, t.pm, { utilisateur_id: id('Karim Haddad'), role_code: 'SAV' });
  const doc = await appel('POST', `/interne/projets/${p.projet_id}/documents`, t.ing,
    formulaire({ titre: 'Datasheet à corriger', famille: 'DS', indice_revision: 'A' }, { nom: 'DS_A.xlsx', contenu: xlsx('Datasheet A') }));
  const url = `/interne/documents/${doc.document_id}/commentaires`;
  const c1 = await appel('POST', url, t.pm, { revision_id: doc.revision_id, texte: 'Puissance absente.' });
  const c2 = await appel('POST', url, t.pm, { revision_id: doc.revision_id, texte: 'Peinture C5-M absente.' });
  const c3 = await appel('POST', url, t.pm, { revision_id: doc.revision_id, texte: 'Hors sujet : à clore.' });
  await appel('POST', `/interne/commentaires/${c3.commentaire_id}/cloture`, t.pm, { motif: 'Sans objet pour cette datasheet' });
  const route = `/interne/commentaires/${c1.commentaire_id}/revision-corrigee`;
  const fichierB = () => ({ nom: 'DS_B.xlsx', contenu: xlsx('Datasheet B corrigée') });
  assert.equal((await refus('POST', route, t.sav, formulaire({ indice_revision: 'B' }, fichierB()))).statut, 403, 'SAV : pas de révision corrigée');
  const clos = await refus('POST', route, t.ing, formulaire({ indice_revision: 'B', autres_commentaires: String(c3.commentaire_id) }, fichierB()));
  assert.equal(clos.statut, 409, 'un commentaire clos ne peut pas être déclaré corrigé');
  assert.equal((await appel('GET', `/interne/documents/${doc.document_id}`, t.ing)).revisions.length, 1, 'refus : aucune révision créée (un seul bloc)');
  const r = await appel('POST', route, t.ing, formulaire({ indice_revision: 'B', commentaire: 'puissance et peinture ajoutées', autres_commentaires: String(c2.commentaire_id) }, fichierB()));
  assert.deepEqual(r.commentaires_corriges, [c1.commentaire_id, c2.commentaire_id]);
  const fiche = await appel('GET', `/interne/documents/${doc.document_id}`, t.ing);
  const rb = fiche.revisions.find((x) => x.revision_id === r.revision_id);
  assert.equal(rb.commentaire, `Corrige les commentaires n° ${c1.commentaire_id}, ${c2.commentaire_id} : puissance et peinture ajoutées`, 'note de la révision écrite');
  assert.ok(rb.en_vigueur, 'la révision corrigée est en vigueur');
  const liste = await appel('GET', url, t.pm);
  for (const c of [c1, c2]) {
    const x = liste.find((y) => y.commentaire_id === c.commentaire_id);
    assert.ok(x.statut === 'CORRIGE' && x.revision_correction_id === r.revision_id && x.indice_correction === 'B', `commentaire ${c.commentaire_id} corrigé par la révision B`);
  }
  // Quatre yeux inchangé : l'ING qui a déposé ne valide pas, le PM oui
  assert.equal((await refus('POST', `/interne/commentaires/${c1.commentaire_id}/validation`, t.ing)).statut, 409, 'quatre yeux');
  await appel('POST', `/interne/commentaires/${c1.commentaire_id}/validation`, t.pm);
  assert.equal((await appel('GET', url, t.pm)).find((y) => y.commentaire_id === c1.commentaire_id).statut, 'VALIDE');
});
