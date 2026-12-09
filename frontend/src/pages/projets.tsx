import { useState } from 'react';
import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, exporterBinaire } from '../api';
import { ExportConfirme } from '../export-confirme';
import { type ChampDe, type Corps, corpsVerifie } from '../contrat';
import { Coque } from '../coque';
import { CLASSIFICATION, date, dateHeure, euros, nomme, ROLE, STATUT_PACKAGE, STATUT_PROJET, statutRfq, pluriel } from '../libelles';
import { formaterMontant, lireMontant } from '../montants';
import { useSession, useSessionAJour } from '../session';
import { Badge, BadgeTable, Btn, Champ, ChampMontant, Charge, Confirmer, Dialogue, Etapes, MenuPlus, Notice, Onglets, Panel, St, Stats, Table, Titre, useAction, useDonnees } from '../ui';

// M6 (réunion du 04/11) : le chemin projet → package → RFQ → publier est rendu visible.
// Prochaine action d'un package, déduite de son état (composants, RFQ, statut).
function prochaineEtape(x: any): { libelle: string; lien: string } | null {
  if (!Number(x.nb_composants)) return { libelle: 'Ajouter les composants', lien: `/packages/${x.package_id}?onglet=composants` };
  if (!x.rfq_id) return { libelle: 'Préparer la RFQ', lien: `/packages/${x.package_id}?onglet=consultation` };
  if (x.statut_rfq === 'BROUILLON') return { libelle: 'Compléter et publier la RFQ', lien: `/rfq/${x.rfq_id}` };
  // Parcours D9 du 02/12 : « Analyser les offres » était proposé sur un package qui n'en avait reçu aucune
  if (x.statut_rfq === 'PUBLIEE' && x.nb_offres !== undefined && !Number(x.nb_offres)) return { libelle: 'Suivre les invitations', lien: `/rfq/${x.rfq_id}/publication` };
  if (x.statut_rfq === 'PUBLIEE' || x.statut_rfq === 'CLOTUREE') return { libelle: 'Analyser les offres', lien: `/rfq/${x.rfq_id}/offres` };
  if (x.statut === 'ATTRIBUE') return { libelle: 'Enregistrer la commande', lien: `/rfq/${x.rfq_id}/offres` };
  return null;
}
// E-153 (base v1.26) : étape d'achat d'un package, décidée par la base (v_package_etape) ; l'écran ne fait que l'afficher.
const ETAPE_ACHAT: Record<string, string> = {
  PREPARATION: 'En préparation', BROUILLON: 'RFQ en brouillon', INVITATIONS: 'Fournisseurs invités', PUBLIEE: 'RFQ publiée',
  OFFRES_RECUES: 'Offres reçues', ANALYSE: 'Offres en analyse', NEGOCIATION: 'En négociation', VALIDATION: 'Attribution en validation',
  ATTRIBUE: 'Attribué', COMMANDE: 'Commandé', ANNULE: 'RFQ annulée, non compté',
};
const ETAPES_PACKAGE = ['Composants', 'Panel', 'RFQ préparée', 'RFQ publiée', 'Offres et attribution', 'Commande'];
function etapePackage(pk: any): number {
  if (!Number(pk.nb_composants)) return 0;
  if (!pk.panel?.length) return 1;
  if (!pk.rfq_id) return 2;
  if (pk.statut_rfq === 'BROUILLON') return 3;
  if (pk.statut === 'EN_PREPARATION' || pk.statut === 'EN_CONSULTATION') return 4;
  if (pk.statut === 'ATTRIBUE') return 5;
  return ETAPES_PACKAGE.length;
}
import { ComposantsPackage, ExigencesPackage } from './composants';

import { Personne } from '../visuels';
import { t as traduire } from '../langue';
import { ListeDocuments } from './documents';

// 03 · Vue d'ensemble (14/11) : chiffres clés, tableau des achats rangé par étape, puis ce qui attend l'utilisateur.
// Remplace aussi l'ancienne page Indicateurs : ses chiffres utiles sont en tête de page.
const ETAPES: [string, string, string][] = [
  ['preparation', 'Préparation', 'Préparer →'], ['publiee', 'Dépôt ouvert', 'Suivre →'], ['analyse', 'Analyse', 'Analyser →'],
  ['attribuee', 'Attribuée', 'Commander →'], ['commandee', 'Commandée', 'Voir →'],
];
// 20/11 : la colonne suit l'étape d'achat décidée par la base (v_package_etape, E-153), package par package,
// y compris ceux qui n'ont pas encore de RFQ. Seule la date limite sépare « Dépôt ouvert » de « Analyse ».
const etapeDe = (r: any): string | null => {
  switch (r.etape) {
    case 'PREPARATION': case 'BROUILLON': case 'INVITATIONS': return 'preparation';
    case 'PUBLIEE': case 'OFFRES_RECUES': return r.date_limite_passee ? 'analyse' : 'publiee';
    case 'ANALYSE': case 'NEGOCIATION': case 'VALIDATION': return 'analyse';
    case 'ATTRIBUE': return 'attribuee';
    case 'COMMANDE': return 'commandee';
    default: return null; // ANNULE : non compté, comme dans l'avancement
  }
};
const lienAchat = (r: any) => (r.rfq_id ? `/rfq/${r.rfq_id}` : `/packages/${r.package_id}`);
const joursRestants = (r: any) => (r.date_limite ? Math.ceil((new Date(r.date_limite).getTime() - Date.now()) / 86400000) : null);

export function Accueil() {
  const { session } = useSession();
  const d = useDonnees('/interne/tableau-de-bord');
  const kpi = useDonnees<any>('/interne/indicateurs');
  const navigate = useNavigate();
  return (
    <Coque fil="Vue d’ensemble">
      <Titre titre={traduire('Bonjour {nom}', { nom: session?.compte.prenom ?? session?.compte.nom ?? '' })} sous="Vos achats, rangés par étape, et ce qui demande votre attention." />
      <Charge d={d}>
        {(t: any) => (
          <>
            {t.chiffres.projets === 0 && <Notice>Vous n’êtes affecté à aucun projet : le PM du projet (ou l’ADM) vous y affecte.{session?.compte.role === 'PM' && <> En tant que PM, vous pouvez <Link to="/projets">créer un projet</Link>.</>}</Notice>}
            {(() => {
                const actives = (t.achats as any[]).filter((r) => etapeDe(r));
                const ouvertes = actives.filter((r) => etapeDe(r) === 'publiee');
                const proches = ouvertes.filter((r) => { const j = joursRestants(r); return j !== null && j <= 3; });
                const engage = kpi.data?.budget?.reduce((s: number, b: any) => s + Number(b.prix_normalise_retenu ?? 0), 0);
                return (
                  <>
                    <Stats items={[
                      ['Montant engagé', engage == null ? '—' : euros(engage), 'offres retenues'],
                      ['Consultations ouvertes', ouvertes.length, `${actives.filter((r) => etapeDe(r) === 'analyse').length} en analyse`],
                      ['Date limite dans 3 jours', proches.length, proches.length ? 'à suivre de près' : 'aucune'],
                      ['Documents à valider', t.chiffres.documents_a_valider, `${pluriel(t.chiffres.valeurs_a_valider, 'valeur(s) extraite(s)')} à valider`],
                    ]} />
                    <div className="tableau-achats" aria-label="Tableau des achats par étape">
                      {ETAPES.map(([cle, titre, action]) => {
                        const cartes = actives.filter((r) => etapeDe(r) === cle);
                        return (
                          <section className="colonne" key={cle}>
                            <h3><span>{traduire(titre)}</span><span>{cartes.length}</span></h3>
                            {cartes.length === 0 && <div className="tag">—</div>}
                            {cartes.map((r) => {
                              const j = joursRestants(r);
                              const chaude = cle === 'publiee' && j !== null && j <= 3;
                              return (
                                <Link key={r.package_id} to={lienAchat(r)} className={`carte-achat${chaude ? ' chaude' : ''}`} title={ETAPE_ACHAT[r.etape] ?? r.etape}>
                                  <b>{r.package_nom}</b>
                                  <span className="mono tag">{r.numero_rfq ?? `${r.code_projet} · ${r.code_package}`}</span>
                                  <div className="pied">
                                    <span>{cle === 'publiee' ? (j !== null && j >= 0 ? `J-${j} · ` : '') + `${r.nb_offres}/${r.nb_invites} offres` : cle === 'preparation' ? (ETAPE_ACHAT[r.etape] ?? r.code_projet) : `${pluriel(r.nb_offres, 'offre(s)')}`}</span>
                                    <span className="action">{traduire(action)}</span>
                                  </div>
                                </Link>
                              );
                            })}
                          </section>
                        );
                      })}
                    </div>
                  </>
                );
            })()}
            <div className="bottomgrid">
              <Panel titre="À votre attention" droite={<span className="flex"><Badge c={t.taches.length ? 'amber' : 'gray'}>{t.taches.length >= 20 ? '20+' : t.taches.length} action(s)</Badge><Link className="lien" to="/taches">Toutes mes tâches</Link></span>}>
                {t.taches.length === 0 && <div className="etat vide">Rien n’attend votre action.</div>}
                {t.taches.map((x: any, i: number) => (
                  <div className="task" key={i}><span className="dot" /><div>{x.titre}<small className="tag" style={{ display: 'block', marginTop: 5 }}>{x.detail}</small></div><Btn onClick={() => navigate(x.lien)}>Ouvrir</Btn></div>
                ))}
              </Panel>
              <Panel titre="Activité récente" droite={<span className="tag">Vos projets</span>}>
                <div className="activity">
                  {t.activite.length === 0 && <div className="etat vide">Aucune activité.</div>}
                  {t.activite.map((x: any, i: number) => <div className="event" key={i}><span className="dot" /><div>{x.titre}<small>{x.detail} · {dateHeure(x.le)}</small></div></div>)}
                </div>
              </Panel>
            </div>
          </>
        )}
      </Charge>
    </Coque>
  );
}

// 04 · Projets
export function Projets() {
  const [filtre, setFiltre] = useState<'' | 'EN_COURS' | 'CLOTURE' | 'ARCHIVE' | 'ANNULE'>('');
  const d = useDonnees<any[]>(`/interne/projets${filtre ? `?statut=${filtre}` : ''}`);
  const { peut } = useSession();
  const [creation, setCreation] = useState(false);
  const navigate = useNavigate();
  return (
    <Coque fil="Projets">
      <Titre titre="Projets" sous="Les projets auxquels vous êtes affecté, avec votre rôle." actions={peut('PROJET_CREER') && <Btn k="primary" onClick={() => setCreation(true)}>+ Nouveau projet</Btn>} />
      <Panel titre="Mes projets">
        <Onglets items={[['', 'Tous'], ['EN_COURS', 'En cours'], ['CLOTURE', 'Clôturé'], ['ARCHIVE', 'Archivé'], ['ANNULE', 'Annulé']]} actif={filtre} surChoix={setFiltre} />
        <Charge d={d}>
          {(lignes) => (
            <Table entetes={['Projet', 'Client', 'Mon rôle', 'Packages', 'Documents', 'Avancement', 'Statut', '']} lignes={lignes} cle={(p) => p.projet_id}
              vide="Aucun projet. Un projet est créé par un PM, qui y affecte ensuite les ingénieurs et le SAV." surClic={(p) => navigate(`/projets/${p.projet_id}`)}
              rendu={(p) => [
                <St t={p.nom} s={p.code_projet} />, p.client ?? '—', ROLE[p.mon_role], `${pluriel(p.nb_packages, 'package(s)')}`, p.nb_documents,
                <>{p.avancement_pct} %<div className="progress"><i style={{ width: `${p.avancement_pct}%` }} /></div><small>{pluriel(p.nb_packages_commandes, 'commandé(s)')} sur {p.nb_packages}</small></>,
                <BadgeTable t={STATUT_PROJET} v={p.statut} />, '↗',
              ]} />
          )}
        </Charge>
      </Panel>
      <Notice><b>Avancement</b> = moyenne des étapes d’achat des packages du projet : 10 % en préparation, 20 % RFQ en brouillon, 30 % fournisseurs invités, 40 % publiée, 50 % offres reçues, 60 % en analyse, 70 % en négociation, 80 % attribution en validation, 90 % attribué, 100 % commandé. Un package dont la RFQ est annulée ne compte pas. Un projet clôturé sans activité depuis le délai paramétré (36 mois) est archivé automatiquement ; le PM peut le reprendre.</Notice>
      {creation && <NouveauProjet surFermer={() => setCreation(false)} surCree={(id) => navigate(`/projets/${id}`)} />}
    </Coque>
  );
}

function NouveauProjet({ surFermer, surCree }: { surFermer: () => void; surCree: (id: number) => void }) {
  const clients = useDonnees<any[]>('/interne/organisations?type=CLIENT');
  const [f, setF] = useState<{ nom: string; client_id: string; classification: ChampDe<'/api/interne/projets', 'post', 'classification'> }>({ nom: '', client_id: '', classification: 'CONFIDENTIAL' });
  const { occupe, executer } = useAction();
  const { recharger } = useSession();
  const soumettre = async () => {
    const r = await executer(() => api('POST', '/interne/projets', corpsVerifie<'/api/interne/projets', 'post'>({ ...f, client_id: f.client_id ? Number(f.client_id) : undefined })), (p: any) => `Projet ${p.code_projet} créé : vous en êtes le PM.`);
    if (r) { await recharger(); surCree((r as any).projet_id); } // le créateur devient PM : la session doit le savoir
  };
  return (
    <Dialogue titre="Nouveau projet" surFermer={surFermer} onSubmit={soumettre} actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Créer le projet</button></>}>
      <Notice>Le <b>code du projet</b> est attribué par Phoenix à la création : <span className="mono">ORV-{new Date().getFullYear()}-001</span>, puis 002, 003… (numéro remis à 1 chaque année). Il ne se modifie plus ensuite.</Notice>
      <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Cooling water system" /></Champ>
      <div className="grid2">
        <Champ label="Client">
          <select value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })}>
            <option value="">— Aucun —</option>
            {clients.data?.map((c) => <option key={c.organisation_id} value={c.organisation_id}>{c.nom}</option>)}
          </select>
        </Champ>
        <Champ label="Classification">
          <select value={f.classification} onChange={(e) => setF({ ...f, classification: e.target.value as ChampDe<'/api/interne/projets', 'post', 'classification'> })}>
            {Object.entries(CLASSIFICATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Champ>
      </div>
      <p className="tag" style={{ margin: 0 }}>Vous en deviendrez le PM. Vous affecterez ensuite les ingénieurs et le SAV depuis la fiche du projet ; un autre PM est affecté par l’ADM.</p>
    </Dialogue>
  );
}

// 05 · Fiche projet
export function FicheProjet() {
  const { id } = useParams();
  const d = useDonnees(`/interne/projets/${id}`);
  const navigate = useNavigate();
  useSessionAJour(d.data?.projet.projet_id, d.data?.mon_role);
  const [dialogue, setDialogue] = useState<'' | 'package' | 'cloture' | 'reouverture' | 'reprise' | 'renommer' | 'equipe' | 'annulation'>('');
  const [dateInstallation, setDateInstallation] = useState('');
  const { session, recharger } = useSession();
  const { occupe, executer } = useAction();
  // Clôture (avec sa date d'installation), réouverture et reprise : seule la clôture envoie un corps
  const statut = async (action: 'cloture' | 'reouverture' | 'reprise', corps?: Corps<'/api/interne/projets/{id}/cloture', 'post'>) => {
    const r = await executer(() => api('POST', `/interne/projets/${id}/${action}`, corps), 'Statut du projet mis à jour');
    if (r) { setDialogue(''); d.recharger(); void recharger(); }
  };
  return (
    <Coque fil={<><Link to="/projets">Projets</Link> / {d.data ? nomme(d.data.projet.nom, d.data.projet.code_projet, 40) : '…'}</>}>
      <button className="back" onClick={() => navigate('/projets')}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Projets</button>
      <Charge d={d}>
        {(f: any) => {
          const pm = f.mon_role === 'PM';
          const p = f.projet;
          return (
            <>
              <Titre titre={p.nom} sous={`${p.code_projet} · client ${p.client ?? '—'} · classification ${CLASSIFICATION[p.classification]} · créé par ${p.cree_par_nom}`}
                actions={<>
                  <BadgeTable t={STATUT_PROJET} v={p.statut} />
                  {/* 20/11 : deux actions visibles au plus, les autres (dont l'annulation) dans « Plus » */}
                  {pm && p.statut === 'EN_COURS' && <Btn k="primary" onClick={() => setDialogue('package')}>+ Nouveau package</Btn>}
                  {pm && p.statut === 'CLOTURE' && <Btn onClick={() => setDialogue('reouverture')}>Rouvrir</Btn>}
                  {pm && p.statut === 'ARCHIVE' && <Btn k="primary" onClick={() => setDialogue('reprise')}>Reprendre</Btn>}
                  {f.mon_role !== 'SAV' && <Btn onClick={() => navigate(`/documents?projet=${p.projet_id}`)}>Documents</Btn>}
                  {pm && <MenuPlus items={[
                    !['ARCHIVE', 'ANNULE'].includes(p.statut) && ['Renommer', () => setDialogue('renommer')],
                    p.statut === 'EN_COURS' && ['Clôturer le projet', () => setDialogue('cloture')],
                    p.statut === 'EN_COURS' && ['Annuler le projet', () => setDialogue('annulation'), true],
                  ]} />}
                </>} />
              {p.statut === 'ARCHIVE' && <Notice>Projet archivé le {date(p.archive_le)} : lecture seule. Le PM peut le reprendre (retour à « clôturé »).</Notice>}
              {p.statut === 'ANNULE' && <Notice>Projet annulé : lecture seule, sans retour possible. Le motif est gardé au journal, rien n’a été effacé.</Notice>}
              <Stats items={[
                ['Packages', f.packages.length, `${pluriel(p.nb_packages_commandes, 'commandé(s)')} · avancement ${p.avancement_pct} %`],
                ['Composants', f.chiffres.composants, `${f.chiffres.alias} autres écritures tracées`],
                ['Documents', f.chiffres.documents, `${f.chiffres.revisions} révisions conservées`],
                f.mon_role === 'SAV' ? ['Installation', date(p.date_installation), p.date_cloture ? `Clôturé le ${date(p.date_cloture)}` : '—'] : ['Budget des packages', euros(f.chiffres.budget_max), `Min. ${euros(f.chiffres.budget_min)} · max. ${euros(f.chiffres.budget_max)}`],
              ]} />
              <div className="detailgrid">
                <Panel titre="Packages" droite={f.mon_role !== 'SAV' && <span className="tag">Chemin : package → composants → RFQ → publier</span>}>
                  <Table entetes={f.mon_role === 'SAV' ? ['Package', 'Composants', 'Documents', 'Statut'] : ['Package', 'Composants', 'Documents', 'Budget (min – max)', 'Consultation', 'Statut et prochaine étape']} lignes={f.packages} cle={(x: any) => x.package_id}
                    vide={pm ? 'Aucun package : créez le premier.' : 'Aucun package.'} surClic={(x: any) => navigate(`/packages/${x.package_id}`)}
                    rendu={(x: any) => {
                      if (f.mon_role === 'SAV') return [<St t={x.nom} s={x.code_package} />, x.nb_composants, x.nb_documents, <BadgeTable t={STATUT_PACKAGE} v={x.statut} />];
                      const suite = p.statut === 'EN_COURS' ? prochaineEtape(x) : null;
                      return [<St t={x.nom} s={x.code_package} />, x.nb_composants, x.nb_documents, x.budget_min_eur != null || x.budget_max_eur != null ? <span className="nowrap">{euros(x.budget_min_eur)} – {euros(x.budget_max_eur)}</span> : '—',
                        x.rfq_id ? <><span className="mono">{x.numero_rfq}</span><br /><small>{pluriel(x.nb_offres, 'offre(s)')}</small><br /><BadgeTable t={{ x: statutRfq(x.statut_rfq, x.date_limite && new Date(x.date_limite) < new Date(), x.statut) }} v="x" /></> : <span className="muted">—</span>,
                        <div className="pile"><BadgeTable t={STATUT_PACKAGE} v={x.statut} />{x.etape && <small>{ETAPE_ACHAT[x.etape] ?? x.etape}{x.etape_pct != null ? ` · ${x.etape_pct} %` : ''}</small>}{suite && <Btn k="small" onClick={(e) => { e.stopPropagation(); navigate(suite.lien); }}>{suite.libelle}<IconArrowRight size={14} stroke={1.6} aria-hidden /></Btn>}</div>];
                    }} />
                </Panel>
                <div>
                  <Panel titre="Équipe du projet" droite={pm && !['ARCHIVE', 'ANNULE'].includes(p.statut) && <Btn k="small" onClick={() => setDialogue('equipe')}>Gérer l’équipe</Btn>}>
                    <Table entetes={['Personne', 'Rôle', 'Habilitation']} lignes={f.equipe} rendu={(x: any) => [<Personne nom={x.nom} />, x.responsable_technique ? <span className="pile">{ROLE[x.role]}<Badge c="blue">Responsable technique</Badge></span> : ROLE[x.role], x.habilitation ? CLASSIFICATION[x.habilitation] : <span className="muted" title="Aucune habilitation fixée : le plafond du rôle s’applique">Standard</span>]} />
                  </Panel>
                  {f.qualite && (
                    // v1.37 · N58 (remarque T4 d’Orvaine) : une demande de modification laisse une trace mesurable de la qualité de l'ingénierie
                    <Panel titre="Qualité des documents techniques">
                      <div className="pad values">
                        <div><label>{traduire('Approuvés au premier passage')}</label><b>{f.qualite.pct_premier_passage == null ? '—' : `${String(f.qualite.pct_premier_passage).replace('.', ',')} %`}</b><small className="tag" style={{ display: 'block', marginTop: 4 }}>{traduire('{n} sur {total} approuvé(s)', { n: f.qualite.approuves_premier_passage, total: f.qualite.documents_approuves })}</small></div>
                        <div><label>{traduire('Demandes de modification')}</label><b>{f.qualite.demandes_modification}</b><small className="tag" style={{ display: 'block', marginTop: 4 }}>{traduire('{n} par document soumis', { n: String(f.qualite.demandes_par_document).replace('.', ',') })}</small></div>
                        <div><label>{traduire('Documents soumis')}</label><b>{f.qualite.documents_soumis}</b><small className="tag" style={{ display: 'block', marginTop: 4 }}>{traduire('au circuit auteur, vérification, approbation')}</small></div>
                      </div>
                    </Panel>
                  )}
                  <Notice>Clôture : la date d’installation chez le client est obligatoire. Le PM du projet affecte les ingénieurs et le SAV ; un autre PM est affecté par l’ADM{session?.compte.role === 'PM' && !pm ? ' (demande à faire auprès de l’IT)' : ''}.</Notice>
                </div>
              </div>
              {dialogue === 'package' && <NouveauPackage projetId={p.projet_id} surFermer={() => setDialogue('')} surCree={(pk) => navigate(`/packages/${pk}`)} />}
              {dialogue === 'renommer' && <RenommerProjet projet={p} surFermer={() => setDialogue('')} surFait={() => { setDialogue(''); d.recharger(); void recharger(); }} />}
              {dialogue === 'annulation' && <AnnulerProjet projet={p} surFermer={() => setDialogue('')} surFait={() => { setDialogue(''); d.recharger(); void recharger(); }} />}
              {dialogue === 'equipe' && <EquipeProjet projetId={p.projet_id} surFermer={() => setDialogue('')} surFait={() => d.recharger()} />}
              {dialogue === 'cloture' && (
                <Dialogue titre="Clôturer le projet" surFermer={() => setDialogue('')} onSubmit={() => statut('cloture', { date_installation: dateInstallation })}
                  actions={<><Btn onClick={() => setDialogue('')}>Annuler</Btn><button type="submit" className="btn primary" disabled={occupe || !dateInstallation}>Clôturer</button></>}>
                  <Champ label="Date d’installation chez le client (obligatoire)"><input type="date" required value={dateInstallation} onChange={(e) => setDateInstallation(e.target.value)} /></Champ>
                  <p className="tag" style={{ margin: 0 }}>Le projet reste consultable ; il sera archivé automatiquement après le délai sans activité.</p>
                </Dialogue>
              )}
              {dialogue === 'reouverture' && <Confirmer titre="Rouvrir le projet" texte="Le projet repasse « en cours » ; la date de clôture est effacée." surOk={() => statut('reouverture')} surFermer={() => setDialogue('')} occupe={occupe} />}
              {dialogue === 'reprise' && <Confirmer titre="Reprendre le projet archivé" texte="Le projet repasse « clôturé » : lecture et écriture rétablies (par exemple pour le SAV)." surOk={() => statut('reprise')} surFermer={() => setDialogue('')} occupe={occupe} />}
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}

// A3 (réunion du 04/11, E-110) : renommer avec un motif obligatoire, gardé au journal par la base
function RenommerProjet({ projet, surFermer, surFait }: { projet: any; surFermer: () => void; surFait: () => void }) {
  const [f, setF] = useState({ nom: projet.nom as string, motif: '' });
  const { occupe, executer } = useAction();
  const pret = f.nom.trim().length >= 2 && f.motif.trim().length >= 5 && f.nom.trim() !== projet.nom;
  return (
    <Dialogue titre="Renommer le projet" surFermer={surFermer}
      onSubmit={() => void executer(() => api('PATCH', `/interne/projets/${projet.projet_id}`, corpsVerifie<'/api/interne/projets/{id}', 'patch'>({ nom: f.nom.trim(), motif: f.motif.trim() })), 'Projet renommé : ancien nom, nouveau nom et motif gardés au journal').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !pret}>Renommer</button></>}>
      <Notice>Le code <span className="mono">{projet.code_projet}</span> ne change pas. L’ancien nom, le nouveau et le motif sont gardés dans le journal du projet.</Notice>
      <Champ label="Nouveau nom"><input required autoFocus value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
      <Champ label="Motif (obligatoire)" aide="5 caractères au moins, par exemple « Nom contractuel corrigé (avenant 2) ».">
        <textarea required rows={3} value={f.motif} onChange={(e) => setF({ ...f, motif: e.target.value })} />
      </Champ>
    </Dialogue>
  );
}

// Projet créé par erreur : annulé avec un motif gardé au journal, jamais effacé (conservation, P-16)
function AnnulerProjet({ projet, surFermer, surFait }: { projet: any; surFermer: () => void; surFait: () => void }) {
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Annuler le projet" surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/projets/${projet.projet_id}/annulation`, corpsVerifie<'/api/interne/projets/{id}/annulation', 'post'>({ motif: motif.trim() })), 'Projet annulé : motif gardé au journal').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Retour</Btn><button className="btn danger" type="submit" disabled={occupe || motif.trim().length < 5}>Annuler le projet</button></>}>
      <Notice>Le projet <span className="mono">{projet.code_projet}</span> passera en lecture seule, sans retour possible. Rien n’est effacé. Impossible dès qu’une RFQ a été publiée aux fournisseurs.</Notice>
      <Champ label="Motif (obligatoire)" aide="5 caractères au moins, par exemple « Projet créé en double »."><textarea required autoFocus rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
    </Dialogue>
  );
}

// A1 (réunion du 04/11, E-109) : le PM affecte et retire les ingénieurs et les SAV de son projet
function EquipeProjet({ projetId, surFermer, surFait }: { projetId: number; surFermer: () => void; surFait: () => void }) {
  const d = useDonnees<any>(`/interne/projets/${projetId}/equipe`);
  const [f, setF] = useState<{ utilisateur_id: string; role_code: ChampDe<'/api/interne/projets/{id}/equipe', 'post', 'role_code'> }>({ utilisateur_id: '', role_code: 'ING' });
  const { occupe, executer } = useAction();
  const fait = (r: unknown) => { if (r) { d.recharger(); surFait(); } };
  return (
    <Dialogue titre="Équipe du projet" surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/projets/${projetId}/equipe`, corpsVerifie<'/api/interne/projets/{id}/equipe', 'post'>({ utilisateur_id: Number(f.utilisateur_id), role_code: f.role_code })), 'Personne affectée au projet').then((r) => { if (r) setF({ ...f, utilisateur_id: '' }); fait(r); })}
      actions={<><Btn onClick={surFermer}>Fermer</Btn><button className="btn primary" type="submit" disabled={occupe || !f.utilisateur_id}>Affecter</button></>}>
      <Notice>Vous affectez les ingénieurs et les SAV de ce projet. Un autre PM est affecté par l’ADM. Retirer une personne désactive son affectation : l’historique reste au journal.</Notice>
      {/* v1.37 · N58 (remarque T3 d’Orvaine) : le responsable technique vérifie les documents techniques, le PM les approuve */}
      <Notice>Le responsable technique est l’ingénieur qui vérifie les documents techniques du projet (calculs, conformité) avant votre approbation. Un seul à la fois ; en désigner un autre lui transfère la vérification.</Notice>
      <Charge d={d}>
        {(x: any) => (
          <>
            <Table entetes={['Personne', 'Rôle', 'État', '']} lignes={x.membres} cle={(m: any) => m.utilisateur_id} classe={(m: any) => (m.actif ? '' : 'inactive')}
              rendu={(m: any) => [<Personne nom={`${m.nom}${m.moi ? ' (vous)' : ''}`} sous={`groupe ${m.role_defaut}${m.habilitation ? ` · habilitation ${CLASSIFICATION[m.habilitation]}` : ''}`} />, ROLE[m.role_code], m.actif ? <Badge c="green">Actif</Badge> : <Badge>Retiré</Badge>,
                m.role_code !== 'PM' && !m.moi
                  ? <div className="flex">
                      {m.actif && m.role_code === 'ING' && (m.responsable_technique
                        ? <Badge c="blue">Responsable technique</Badge>
                        : <Btn k="small" occupe={occupe} onClick={() => void executer(() => api('PATCH', `/interne/projets/${projetId}/equipe/${m.utilisateur_id}`, corpsVerifie<'/api/interne/projets/{id}/equipe/{utilisateur}', 'patch'>({ responsable_technique: true })), 'Responsable technique désigné').then(fait)}>Désigner responsable technique</Btn>)}
                      <Btn k="small" occupe={occupe} onClick={() => void executer(() => api('PATCH', `/interne/projets/${projetId}/equipe/${m.utilisateur_id}`, corpsVerifie<'/api/interne/projets/{id}/equipe/{utilisateur}', 'patch'>({ actif: !m.actif })), m.actif ? 'Personne retirée du projet' : 'Personne réaffectée').then(fait)}>{m.actif ? 'Retirer' : 'Réaffecter'}</Btn>
                    </div>
                  : '']} />
            <div className="grid2">
              <Champ label="Personne à affecter">
                <select value={f.utilisateur_id} onChange={(e) => { const sav = x.affectables.find((a: any) => String(a.utilisateur_id) === e.target.value)?.role_defaut === 'SAV'; setF({ utilisateur_id: e.target.value, role_code: sav ? 'SAV' : f.role_code }); }}>
                  <option value="">— Choisir —</option>
                  {x.affectables.map((a: any) => <option key={a.utilisateur_id} value={a.utilisateur_id}>{a.nom} (groupe {a.role_defaut}{a.habilitation ? ` · habilitation ${CLASSIFICATION[a.habilitation]}` : ''})</option>)}
                </select>
              </Champ>
              <Champ label="Rôle sur le projet" aide={x.affectables.find((a: any) => String(a.utilisateur_id) === f.utilisateur_id)?.role_defaut === 'SAV' ? 'Un compte du groupe SAV ne peut que consulter le projet.' : undefined}>
                <select value={f.role_code} onChange={(e) => setF({ ...f, role_code: e.target.value as ChampDe<'/api/interne/projets/{id}/equipe', 'post', 'role_code'> })}>
                  {(x.affectables.find((a: any) => String(a.utilisateur_id) === f.utilisateur_id)?.role_defaut === 'SAV' ? ['SAV'] : ['ING', 'SAV']).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
                </select>
              </Champ>
            </div>
          </>
        )}
      </Charge>
    </Dialogue>
  );
}

// L'exemple grisé suit le type choisi : un package Ventilateur ne suggère pas « Moteurs électriques ».
const EXEMPLE_NOM_PACKAGE: Record<string, string> = {
  FAN: 'Ventilateurs de la tour', MOT: 'Moteurs électriques', GBX: 'Réducteurs', VLV: 'Vannes d’isolement', PMP: 'Pompes de circulation', INST: 'Instruments de mesure',
};

function NouveauPackage({ projetId, surFermer, surCree }: { projetId: number; surFermer: () => void; surCree: (id: number) => void }) {
  const refs = useDonnees<any>('/interne/referentiels');
  const [f, setF] = useState({ type_package: '', nom: '', budget_min_eur: '', budget_max_eur: '' });
  const { occupe, executer } = useAction();
  const soumettre = async () => {
    const r: any = await executer(() => api('POST', `/interne/projets/${projetId}/packages`, corpsVerifie<'/api/interne/projets/{id}/packages', 'post'>({
      type_package: f.type_package, nom: f.nom,
      budget_min_eur: lireMontant(f.budget_min_eur) ?? undefined, budget_max_eur: lireMontant(f.budget_max_eur) ?? undefined,
    })), (pk: any) => `Package ${pk.code_package} créé`);
    if (r) surCree(r.package_id);
  };
  return (
    <Dialogue titre="Nouveau package" surFermer={surFermer} onSubmit={soumettre} actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !f.type_package}>Créer le package</button></>}>
      <Champ label="Type de package (liste contrôlée)" aide="Le code est attribué par Phoenix : type + rang dans le projet (MOT-01, puis MOT-02…).">
        <select required value={f.type_package} onChange={(e) => setF({ ...f, type_package: e.target.value })}>
          <option value="">— Choisir —</option>
          {refs.data?.type_package.filter((t: any) => t.actif).map((t: any) => <option key={t.code} value={t.code}>{t.code} · {t.libelle}</option>)}
        </select>
      </Champ>
      {f.type_package && <Champ label="Code attribué"><span className="apercu">{f.type_package}-NN</span></Champ>}
      <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder={EXEMPLE_NOM_PACKAGE[f.type_package] ?? ''} /></Champ>
      <div className="grid2">
        <Champ label="Budget minimum (EUR)"><ChampMontant valeur={f.budget_min_eur} surChange={(v) => setF({ ...f, budget_min_eur: v })} placeholder="50 000" /></Champ>
        <Champ label="Budget maximum (EUR)"><ChampMontant valeur={f.budget_max_eur} surChange={(v) => setF({ ...f, budget_max_eur: v })} placeholder="85 000" /></Champ>
      </div>
    </Dialogue>
  );
}

// 06 · Package : onglets composants, exigences, documents, panel et budget, consultation
export function Package() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const onglet = (params.get('onglet') ?? 'composants') as 'composants' | 'exigences' | 'documents' | 'panel' | 'consultation';
  const d = useDonnees<any>(`/interne/packages/${id}`);
  useSessionAJour(d.data?.projet_id, d.data?.mon_role);
  const navigate = useNavigate();
  return (
    <Coque fil={<><Link to="/projets">Projets</Link> / {d.data ? <Link to={`/projets/${d.data.projet_id}`}>{nomme(d.data.projet_nom, d.data.code_projet, 32)}</Link> : '…'} / {d.data ? nomme(d.data.nom, d.data.code_package, 40) : '…'}</>}>
      <Charge d={d}>
        {(pk: any) => {
          const sav = pk.mon_role === 'SAV';
          const items: [typeof onglet, string][] = sav ? [['composants', 'Composants'], ['documents', 'Documents']] : [['composants', 'Composants'], ['exigences', 'Exigences'], ['documents', 'Documents'], ['panel', 'Panel et budget'], ['consultation', 'Consultation']];
          return (
            <>
              <button className="back" onClick={() => navigate(`/projets/${pk.projet_id}`)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />{nomme(pk.projet_nom, pk.code_projet, 40)}</button>
              <Titre titre={nomme(pk.nom, pk.code_package)} sous={`${pluriel(pk.nb_composants, 'composant(s)')} · ${pluriel(pk.nb_documents, 'document(s)')} · type de package ${pk.type_package ?? '—'} · créé par ${pk.cree_par_nom}`} actions={<>{/* US-27 : export zip, droit EXPORT_PACKAGE (ING, PM), journalisé par l'API */}{(pk.mon_role === 'ING' || pk.mon_role === 'PM') && <ExportPackage pk={pk} />}<BadgeTable t={STATUT_PACKAGE} v={pk.statut} /></>} />
              {!sav && <Etapes items={ETAPES_PACKAGE} courante={etapePackage(pk)} />}
              {!sav && etapePackage(pk) === 3 && <Notice>La RFQ est prête en brouillon : ouvrez-la, fixez la date limite, puis cliquez sur <b>Publier la RFQ</b>. <button className="lien" onClick={() => navigate(`/rfq/${pk.rfq_id}`)}>Ouvrir la RFQ</button></Notice>}
              <Panel titre="Package">
                <Onglets items={items} actif={onglet} surChoix={(o) => setParams({ onglet: o })} />
                {onglet === 'composants' && <ComposantsPackage packageId={pk.package_id} projetId={pk.projet_id} role={pk.mon_role} typePackage={pk.type_package} />}
                {onglet === 'exigences' && <ExigencesPackage packageId={pk.package_id} />}
                {onglet === 'documents' && <ListeDocuments projetId={pk.projet_id} packageId={pk.package_id} role={pk.mon_role} />}
                {onglet === 'panel' && <PanelBudget pk={pk} recharger={d.recharger} />}
                {onglet === 'consultation' && <ConsultationPackage pk={pk} />}
              </Panel>
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}

// US-27, TR-37 : export du package après une seconde authentification (composant partagé, export-confirme.tsx)
function ExportPackage({ pk }: { pk: any }) {
  return <ExportConfirme libelle="Exporter le package (zip)"
    exporter={() => exporterBinaire(`/interne/packages/${pk.package_id}/export.zip`, `${pk.code_projet}-${pk.code_package}_export.zip`)}
    contenu="L’export sort tout le package de Phoenix : documents, offres de tous les fournisseurs et prix." />;
}

function PanelBudget({ pk, recharger }: { pk: any; recharger: () => void }) {
  const pm = pk.mon_role === 'PM';
  const [budget, setBudget] = useState({ min: formaterMontant(pk.budget_min_eur), max: formaterMontant(pk.budget_max_eur) });
  const fournisseurs = useDonnees<any[]>(pm ? '/interne/organisations?type=FOURNISSEUR' : null);
  const [ajout, setAjout] = useState('');
  const [creation, setCreation] = useState(false);
  const [retrait, setRetrait] = useState<any>(null);
  const { occupe, executer } = useAction();
  const verrou = pk.statut_rfq && pk.statut_rfq !== 'BROUILLON';
  const num = lireMontant;
  return (
    <div className="pad grid2">
      <div style={{ display: 'grid', gap: 14 }}>
        <h3>Budget</h3>
        <div className="grid2">
          <Champ label="Budget minimum (EUR)"><ChampMontant disabled={!pm} valeur={budget.min} surChange={(v) => setBudget({ ...budget, min: v })} /></Champ>
          <Champ label="Budget maximum (EUR)"><ChampMontant disabled={!pm} valeur={budget.max} surChange={(v) => setBudget({ ...budget, max: v })} /></Champ>
        </div>
        <p className="tag">Le budget n’est jamais visible du SAV ni des fournisseurs.</p>
        {pm && <Btn k="primary" occupe={occupe} onClick={() => void executer(() => api('PATCH', `/interne/packages/${pk.package_id}`, corpsVerifie<'/api/interne/packages/{id}', 'patch'>({ budget_min_eur: num(budget.min), budget_max_eur: num(budget.max) })), 'Budget enregistré').then((r) => r && recharger())}>Enregistrer le budget</Btn>}
      </div>
      <div>
        <h3>Panel des fournisseurs</h3>
        <p className="tag">Fournisseurs pressentis. Seuls eux pourront être invités sur la RFQ ; plus de retrait après la publication.</p>
        <Table entetes={['Fournisseur', 'Pays', 'Ajouté par', '']} lignes={pk.panel} vide="Panel vide." cle={(x: any) => x.fournisseur_id}
          rendu={(x: any) => [x.nom, x.pays ?? '—', x.ajoute_par_nom, pm && !verrou ? <Btn k="danger small" onClick={() => setRetrait(x)}>Retirer</Btn> : '']} />
        {pm && (
          <div className="flex" style={{ marginTop: 12 }}>
            <select className="cell" style={{ width: 'auto' }} value={ajout} onChange={(e) => setAjout(e.target.value)} aria-label="Fournisseur à ajouter">
              <option value="">— Fournisseur —</option>
              {fournisseurs.data?.filter((f) => !pk.panel.some((p: any) => p.fournisseur_id === f.organisation_id)).map((f) => <option key={f.organisation_id} value={f.organisation_id}>{f.nom}</option>)}
            </select>
            <Btn disabled={!ajout} occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/packages/${pk.package_id}/panel`, corpsVerifie<'/api/interne/packages/{id}/panel', 'post'>({ fournisseur_id: Number(ajout) })), 'Fournisseur ajouté au panel').then((r) => { if (r) { setAjout(''); recharger(); } })}>+ Ajouter un fournisseur</Btn>
            <Btn onClick={() => setCreation(true)}>+ Créer une organisation fournisseur</Btn>
          </div>
        )}
      </div>
      {retrait && <Confirmer titre="Retirer du panel" texte={`Retirer ${retrait.nom} du panel du package ?`} danger libelle="Retirer" occupe={occupe} surFermer={() => setRetrait(null)}
        surOk={() => void executer(() => api('DELETE', `/interne/packages/${pk.package_id}/panel/${retrait.fournisseur_id}`), 'Fournisseur retiré').then((r) => { setRetrait(null); if (r) recharger(); })} />}
      {creation && <NouvelleOrganisation type="FOURNISSEUR" surFermer={() => setCreation(false)} surCree={() => { setCreation(false); fournisseurs.recharger(); }} />}
    </div>
  );
}

export function NouvelleOrganisation({ type, surFermer, surCree }: { type: 'FOURNISSEUR' | 'CLIENT' | 'EPC'; surFermer: () => void; surCree: () => void }) {
  const [f, setF] = useState({ nom: '', pays: '', numero_tva: '' });
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={type === 'FOURNISSEUR' ? 'Nouvelle organisation fournisseur' : 'Nouvelle organisation'} surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', '/interne/organisations', corpsVerifie<'/api/interne/organisations', 'post'>({ ...f, type_organisation: type, pays: f.pays || undefined, numero_tva: f.numero_tva || undefined })), 'Organisation créée').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Créer</button></>}>
      <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
      <div className="grid2">
        <Champ label="Pays (code ISO à 2 lettres)"><input maxLength={2} value={f.pays} onChange={(e) => setF({ ...f, pays: e.target.value.toUpperCase() })} /></Champ>
        <Champ label="Numéro de TVA"><input value={f.numero_tva} onChange={(e) => setF({ ...f, numero_tva: e.target.value })} /></Champ>
      </div>
    </Dialogue>
  );
}

function ConsultationPackage({ pk }: { pk: any }) {
  const navigate = useNavigate();
  const { peut } = useSession();
  const { occupe, executer } = useAction();
  if (pk.rfq_id) {
    return (
      <div className="pad flex" style={{ justifyContent: 'space-between' }}>
        <div><b>{pk.numero_rfq}</b> <BadgeTable t={{ x: statutRfq(pk.statut_rfq, pk.date_limite && new Date(pk.date_limite) < new Date(), pk.statut) }} v="x" /><p className="tag">Date limite : {dateHeure(pk.date_limite)}</p></div>
        <div className="flex"><Btn onClick={() => navigate(`/rfq/${pk.rfq_id}`)}>Ouvrir la RFQ</Btn>{pk.statut_rfq !== 'BROUILLON' && <Btn k="primary" onClick={() => navigate(`/rfq/${pk.rfq_id}/offres`)}>Offres reçues</Btn>}</div>
      </div>
    );
  }
  if (!peut('RFQ_CONSTITUER', pk.projet_id)) return <div className="etat vide">Pas encore de consultation sur ce package.</div>;
  return (
    <div className="pad" style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
      <p>Une RFQ par package. Elle reste au statut brouillon jusqu’à sa publication.</p>
      <Champ label="Numéro attribué par Phoenix" aide="Comme les codes de projet et de package : unique, jamais modifié."><span className="apercu">RFQ-{pk.code_projet}-{pk.code_package}</span></Champ>
      <Btn k="primary" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/packages/${pk.package_id}/rfq`, corpsVerifie<'/api/interne/packages/{id}/rfq', 'post'>({})), 'RFQ préparée (brouillon)').then((r: any) => r && navigate(`/rfq/${r.rfq_id}`))}>+ Préparer la RFQ</Btn>
    </div>
  );
}
