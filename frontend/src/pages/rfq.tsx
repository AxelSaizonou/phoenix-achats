import { ReactNode, useEffect, useState } from 'react';
import { IconArrowLeft, IconCheck, IconMessages } from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErreurApi } from '../api';
import { corpsVerifie } from '../contrat';
import { Coque } from '../coque';
import { PanneauDiscussion, useDiscussion } from '../panneau-discussion';
import { dateHeure, echeance, nomme, PHASE_PIECE, STATUT_INVITATION, statutRfq, pluriel } from '../libelles';
import { Badge, BadgeFichier, BadgeTable, Btn, Champ, Charge, Check, Confirmer, Dialogue, Notice, Onglets, Panel, St, Table, Titre, useAction, useDonnees } from '../ui';

export const ETAPES_RFQ = ['Dossier et pièces', 'Critères', 'Invitations', 'Publication', 'Offres', 'Analyse', 'Attribution', 'Commande'];
const LIENS = ['', '/criteres', '/publication', '/publication', '/offres', '/comparaison', '/decision', '/commande'];
const MIME: Record<string, string> = { 'application/pdf': 'PDF', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel (XLSX)', 'application/vnd.ms-excel': 'Excel (XLS)', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word (DOCX)', 'image/vnd.dwg': 'DWG' };

/** Étape en cours, jamais en deçà de ce que la RFQ a déjà franchi (parcours D9 du 02/12 : la page des offres restait
 *  à « Attribution » alors que la commande était passée). `page` : l'étape propre à la page. */
export function etapeAtteinte(r: any, page: number): number {
  return Math.max(page, r?.statut_package === 'COMMANDE' ? 8 : r?.statut === 'ATTRIBUEE' ? 7 : 0);
}

/** Étapes cliquables du circuit de consultation. */
export function EtapesRfq({ rfqId, courante }: { rfqId: number; courante: number }) {
  const navigate = useNavigate();
  return (
    <div className="steps">
      {ETAPES_RFQ.map((s, i) => (
        <button key={s} type="button" className={`step lien ${i < courante ? 'done' : i === courante ? 'now' : ''}`} style={{ textDecoration: 'none', textAlign: 'left' }} onClick={() => navigate(`/rfq/${rfqId}${LIENS[i]}`)}>
          <b>{i < courante ? <IconCheck size={13} stroke={2} aria-hidden /> : i + 1}</b>{s}
        </button>
      ))}
    </div>
  );
}

const libRfq = (r: any) => statutRfq(r.statut, r.date_limite_passee, r.statut_package);

// 17 · Liste des consultations : un seul point d'entrée (fusion des menus « Dossier RFQ » et « Offres et comparaison »,
// retour d'Axel du 14/11). Un clic ouvre l'étape où en est la consultation ; la frise d'étapes mène ensuite partout.
export function prochaineEtape(r: any): { action: string; lien: string } {
  if (r.statut === 'BROUILLON') return { action: 'Compléter le dossier et publier', lien: `/rfq/${r.rfq_id}` };
  if (r.statut === 'ANNULEE') return { action: '—', lien: `/rfq/${r.rfq_id}` };
  if (r.statut === 'ATTRIBUEE') return { action: r.statut_package === 'COMMANDE' || r.statut_package === 'CLOTURE' ? 'Voir la commande et les documents finaux' : 'Passer la commande', lien: `/rfq/${r.rfq_id}/commande` };
  if (!r.date_limite_passee) return { action: Number(r.nb_offres) ? 'Suivre les offres reçues' : 'Attendre les offres', lien: `/rfq/${r.rfq_id}/offres` };
  return { action: 'Noter les offres', lien: `/rfq/${r.rfq_id}/notation` };
}

export function ListeRfq() {
  const [filtre, setFiltre] = useState('');
  const d = useDonnees<any[]>('/interne/rfq');
  const navigate = useNavigate();
  const lignes = d.data?.filter((r) => !filtre || (filtre === 'ANALYSE' ? r.statut === 'PUBLIEE' && r.date_limite_passee : filtre === 'PUBLIEE' ? r.statut === 'PUBLIEE' && !r.date_limite_passee : r.statut === filtre));
  return (
    <Coque fil="Consultations RFQ">
      <Titre titre="Consultations RFQ" sous="Une RFQ par package : dossier, fournisseurs invités, offres reçues, notation, comparaison et décision. Cliquez sur une ligne pour ouvrir l’étape en cours."
        actions={<Btn k="primary" onClick={() => navigate('/projets')}>+ Préparer une RFQ</Btn>} />
      <Panel titre="Mes consultations">
        <Onglets items={[['', 'Toutes'], ['BROUILLON', 'Brouillon'], ['PUBLIEE', 'Publiée'], ['ANALYSE', 'Analyse en cours'], ['ATTRIBUEE', 'Attribuée'], ['ANNULEE', 'Annulée']]} actif={filtre} surChoix={setFiltre} />
        <Charge d={d}>
          {() => (
            <Table entetes={['Consultation', 'Package', 'Date limite', 'Offres reçues', 'Statut', 'Prochaine action']} lignes={lignes} cle={(r) => r.rfq_id}
              vide={<>Aucune consultation. Une RFQ se prépare depuis l’onglet « Consultation » d’un package.</>}
              surClic={(r) => navigate(prochaineEtape(r).lien)}
              rendu={(r) => [<St t={r.numero_rfq} s={`${r.package_nom} · rév. ${r.indice_revision}`} />, <St t={r.projet_nom ?? r.code_projet} s={`${r.code_projet} · ${r.code_package}`} />, dateHeure(r.date_limite), r.statut === 'BROUILLON' ? '—' : `${r.nb_offres} / ${r.nb_invites} invités`, <BadgeTable t={{ x: libRfq(r) }} v="x" />,
                prochaineEtape(r).action === '—' ? '—' : <span className="lien">{prochaineEtape(r).action} →</span>]} />
          )}
        </Charge>
      </Panel>
      <Notice>« Analyse en cours » : la RFQ est publiée et sa date limite est passée. Les fournisseurs ne peuvent plus déposer ; vous comparez les offres reçues.</Notice>
    </Coque>
  );
}

/** Cadre commun des écrans d'une RFQ (fil, retour, titre, étapes). */
export function CadreRfq({ id, etape, titre, children, actions }: { id: string; etape: number; titre?: (r: any) => ReactNode; children: (x: any, recharger: () => void) => ReactNode; actions?: (x: any, recharger: () => void) => ReactNode }) {
  const d = useDonnees(`/interne/rfq/${id}`);
  const navigate = useNavigate();
  const discussion = useDiscussion();
  const publiee = !!d.data && d.data.rfq.statut !== 'BROUILLON' && d.data.rfq.statut !== 'ANNULEE';
  return (
    <Coque fil={<><Link to="/rfq">Consultations</Link> / {d.data ? nomme(d.data.rfq.package_nom, d.data.rfq.numero_rfq, 40) : '…'}</>}>
      <button className="back" onClick={() => navigate(etape === 0 ? '/rfq' : `/rfq/${id}`)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />{etape === 0 ? 'Consultations' : d.data ? nomme(d.data.rfq.package_nom, d.data.rfq.numero_rfq, 40) : 'RFQ'}</button>
      <Charge d={d}>
        {(x: any) => (
          <>
            <Titre titre={titre ? titre(x.rfq) : `${x.rfq.numero_rfq} · ${x.rfq.package_nom}`} sous={`${nomme(x.rfq.projet_nom, x.rfq.code_projet)} · package ${x.rfq.code_package} · révision ${x.rfq.indice_revision}${x.rfq.publiee_le ? ` · publiée le ${dateHeure(x.rfq.publiee_le)} par ${x.rfq.publiee_par_nom}` : ''}`}
              actions={<><BadgeTable t={{ x: libRfq(x.rfq) }} v="x" />{publiee && <Btn onClick={() => discussion.ouvrir({ canal: 'GENERAL', offre_id: null })}><IconMessages size={14} stroke={1.6} aria-hidden />Discussion</Btn>}{actions?.(x, d.recharger)}</>} />
            <EtapesRfq rfqId={x.rfq.rfq_id} courante={etape} />
            {children(x, d.recharger)}
          </>
        )}
      </Charge>
      {publiee && <PanneauDiscussion rfqId={id} />}
    </Coque>
  );
}

// 14 · Dossier et liste des pièces
export function DossierRfq() {
  const { id } = useParams();
  const { occupe, executer } = useAction();
  const [ajout, setAjout] = useState<string | null>(null);
  const [annulation, setAnnulation] = useState(false);
  const [revision, setRevision] = useState<'' | 'ouvrir' | 'publier' | 'abandonner'>('');
  const [demandee, setDemandee] = useState({ type: '', phase: 'OFFRE' });
  const navigate = useNavigate();
  return (
    <CadreRfq id={id!} etape={0} actions={(x, recharger) => <>
      {/* US-31 : lettre préremplie, à relire avant de la joindre au dossier */}
      {x.rfq.statut !== 'ANNULEE' && <Btn onClick={() => navigate(`/rfq/${x.rfq.rfq_id}/lettre`)}>Préremplir la lettre RFQ</Btn>}
      {(x.rfq.statut === 'BROUILLON' || x.rfq.statut === 'PUBLIEE') && !x.rfq.revision_en_cours ? <Btn k="danger" onClick={() => setAnnulation(true)}>Annuler la RFQ</Btn>
      : x.rfq.statut === 'ANNULEE' && !x.rfq.publiee_le ? <Btn occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/rfq/${x.rfq.rfq_id}/reprise`), 'Brouillon repris').then((r) => r && recharger())}>Reprendre le brouillon</Btn> : null}</>}>
      {(x, recharger) => {
        const brouillon = x.rfq.statut === 'BROUILLON';
        // E-104 : pendant une révision ouverte, on ajoute ou remplace ; on ne retire que ce que la révision a ajouté
        const enRevision = !!x.rfq.revision_en_cours;
        const suivant = x.rfq.indice_revision + 1;
        const modifiable = brouillon || enRevision;
        const revisable = ['PUBLIEE', 'CLOTUREE'].includes(x.rfq.statut) && x.mon_role !== 'SAV';
        const ajouteeIci = (n: number | null | undefined) => brouillon || (enRevision && n === suivant);
        const envoyees = x.pieces.filter((p: any) => p.sens === 'ENVOYEE');
        const demandees = x.pieces.filter((p: any) => p.sens === 'DEMANDEE');
        const piece = (type: string, corps: any) => void executer(() => api('PUT', `/interne/rfq/${x.rfq.rfq_id}/pieces/${type}`, corpsVerifie<'/api/interne/rfq/{id}/pieces/{type}', 'put'>(corps)), 'Liste des pièces mise à jour').then((r) => r && recharger());
        const retirer = (type: string) => void executer(() => api('DELETE', `/interne/rfq/${x.rfq.rfq_id}/pieces/${type}`), 'Pièce retirée de la liste').then((r) => r && recharger());
        const format = (formats: string[] | null) => (formats?.length ? formats.map((m) => MIME[m] ?? m).join(', ') : 'Libre');
        return (
          <>
            {revisable && !enRevision && (
              <Notice>RFQ publiée : le dossier envoyé aux fournisseurs est figé. Pour changer une pièce (nouvelle révision d’une datasheet, pièce oubliée), ouvrez une <b>révision de la RFQ</b>, comme on émet l’indice suivant d’un plan.{' '}
                <Btn k="small" onClick={() => setRevision('ouvrir')}>Réviser la RFQ</Btn></Notice>
            )}
            {enRevision && (
              <Notice><b>Révision en cours (indice {suivant}).</b> Les fournisseurs voient toujours l’indice {x.rfq.indice_revision} jusqu’à la publication. Ajoutez ou remplacez des pièces ; rien n’est retiré de ce qui a déjà été envoyé.{' '}
                <span className="flex" style={{ display: 'inline-flex', marginLeft: 8 }}>
                  <Btn k="primary small" onClick={() => setRevision('publier')}>Publier la révision</Btn>
                  <Btn k="small" onClick={() => setRevision('abandonner')}>Abandonner</Btn>
                </span></Notice>
            )}
            <div className="grid2">
              <Panel titre="Pièces envoyées au fournisseur">
                <Table entetes={['Pièce', 'Obligatoire', 'Format', 'Document du dossier']} lignes={envoyees.filter((p: any) => p.demandee || x.dossier.some((d: any) => d.type_piece === p.type_piece))} vide="Aucune pièce : ajoutez-en ci-dessous."
                  rendu={(p: any) => {
                    const docs = x.dossier.filter((d: any) => d.type_piece === p.type_piece);
                    return [
                      p.libelle,
                      brouillon && p.demandee ? <input type="checkbox" aria-label="Obligatoire" checked={p.obligatoire} onChange={(e) => piece(p.type_piece, { obligatoire: e.target.checked, formats_admis: p.formats_admis })} /> : p.obligatoire ? 'Oui' : 'Non',
                      brouillon && p.demandee ? (
                        <select className="cell" style={{ width: 'auto' }} value={p.formats_admis?.[0] ?? ''} onChange={(e) => piece(p.type_piece, { obligatoire: p.obligatoire, formats_admis: e.target.value ? [e.target.value] : null })} aria-label="Format admis">
                          <option value="">Libre</option>{Object.entries(MIME).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                        </select>
                      ) : format(p.formats_admis),
                      <div style={{ display: 'grid', gap: 6 }}>
                        {docs.map((d: any) => (
                          <div key={d.revision_id} className="flex" style={d.remplacee_a_indice ? { opacity: 0.6 } : undefined}>
                            <Link to={`/documents/${d.document_id}`}>{nomme(d.titre, d.reference)} rév. {d.indice_revision}</Link>
                            {d.remplacee_a_indice != null && <Badge>Remplacée à l’indice {d.remplacee_a_indice}</Badge>}
                            {d.indice_rfq > 0 && <Badge c="blue">Ajoutée à l’indice {d.indice_rfq}</Badge>}
                            {d.approuvee ? <Badge c="green">Approuvé</Badge> : <Badge c="amber">Non approuvé ({d.etapes_approuvees}/3)</Badge>}
                            <BadgeFichier statut={d.statut_antivirus} />
                            {p.formats_admis?.length && !p.formats_admis.includes(d.type_mime) && <Badge c="red">Mauvais format</Badge>}
                            {ajouteeIci(d.indice_rfq) && <Btn k="small" onClick={() => void executer(() => api('DELETE', `/interne/rfq/${x.rfq.rfq_id}/dossier/${d.revision_id}`), 'Pièce retirée du dossier').then((r) => r && recharger())}>Retirer</Btn>}
                            {enRevision && d.remplacee_a_indice == null && d.revision_plus_recente != null && (
                              <Btn k="small" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/rfq/${x.rfq.rfq_id}/dossier/${d.revision_id}/remplacement`), `Pièce remplacée par la révision ${d.revision_plus_recente}`).then((r) => r && recharger())}>Remplacer par la rév. {d.revision_plus_recente}</Btn>
                            )}
                          </div>
                        ))}
                        {modifiable && <Btn k="small" onClick={() => setAjout(p.type_piece)}>+ Ajouter</Btn>}
                        {p.demandee && ajouteeIci(p.indice_rfq) && !docs.length && <button className="lien" onClick={() => retirer(p.type_piece)}>retirer de la liste</button>}
                      </div>,
                    ];
                  }} />
                {modifiable && (
                  <div className="pad-sm">
                    <select className="cell" style={{ width: 260 }} value="" onChange={(e) => e.target.value && piece(e.target.value, { obligatoire: true })} aria-label="Ajouter une pièce envoyée">
                      <option value="">+ Ajouter une pièce envoyée</option>
                      {envoyees.filter((p: any) => !p.demandee).map((p: any) => <option key={p.type_piece} value={p.type_piece}>{p.libelle}</option>)}
                    </select>
                  </div>
                )}
              </Panel>
              <Panel titre="Pièces demandées au fournisseur">
                <Table entetes={['Pièce', 'Obligatoire', 'À fournir', 'Format', '']} lignes={demandees.filter((p: any) => p.demandee)} vide="Aucune pièce demandée : la publication sera refusée."
                  rendu={(p: any) => [
                    p.libelle,
                    brouillon ? <input type="checkbox" aria-label="Obligatoire" checked={p.obligatoire} onChange={(e) => piece(p.type_piece, { obligatoire: e.target.checked, formats_admis: p.formats_admis, phase: p.phase })} /> : p.obligatoire ? 'Oui' : 'Non',
                    brouillon && p.type_piece !== 'OFFRE'
                      ? <select className="cell" style={{ width: 'auto' }} aria-label="Phase" value={p.phase ?? 'OFFRE'} onChange={(e) => piece(p.type_piece, { obligatoire: p.obligatoire, formats_admis: p.formats_admis, phase: e.target.value })}>
                          {Object.entries(PHASE_PIECE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      : PHASE_PIECE[p.phase ?? 'OFFRE'],
                    format(p.formats_admis),
                    ajouteeIci(p.indice_rfq) ? <Btn k="small" onClick={() => retirer(p.type_piece)}>Retirer</Btn> : p.indice_rfq > 0 ? <Badge c="blue">Indice {p.indice_rfq}</Badge> : '',
                  ]} />
                {brouillon && (
                  <div className="pad-sm">
                    <select className="cell" style={{ width: 260 }} value="" onChange={(e) => e.target.value && piece(e.target.value, { obligatoire: true })} aria-label="Ajouter une pièce demandée">
                      <option value="">+ Ajouter une pièce demandée</option>
                      {demandees.filter((p: any) => !p.demandee).map((p: any) => <option key={p.type_piece} value={p.type_piece}>{p.libelle}</option>)}
                    </select>
                  </div>
                )}
                {enRevision && (
                  <div className="pad-sm flex">
                    <select className="cell" style={{ width: 240 }} value={demandee.type} onChange={(e) => setDemandee({ ...demandee, type: e.target.value })} aria-label="Pièce demandée à ajouter">
                      <option value="">+ Pièce demandée à ajouter</option>
                      {demandees.filter((p: any) => !p.demandee).map((p: any) => <option key={p.type_piece} value={p.type_piece}>{p.libelle}</option>)}
                    </select>
                    <select className="cell" style={{ width: 'auto' }} value={demandee.phase} onChange={(e) => setDemandee({ ...demandee, phase: e.target.value })} aria-label="À fournir">
                      {Object.entries(PHASE_PIECE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Btn k="small" disabled={!demandee.type} onClick={() => { piece(demandee.type, { obligatoire: true, phase: demandee.phase }); setDemandee({ type: '', phase: 'OFFRE' }); }}>Ajouter</Btn>
                  </div>
                )}
              </Panel>
            </div>
            <Notice>Seules les révisions en vigueur entrent dans le dossier. Une pièce demandée manquante rend l’offre « incomplète » : signalée, jamais bloquée.{!brouillon && !enRevision && (revisable ? ' Dossier figé depuis la publication ; pour le changer, réviser la RFQ.' : ' Dossier figé.')}</Notice>
            {x.revisions?.length > 0 && (
              <Panel titre="Révisions publiées">
                <Table entetes={['Indice', 'Motif (montré aux fournisseurs)', 'Date limite', 'Publiée']} lignes={x.revisions} cle={(r: any) => r.indice}
                  rendu={(r: any) => [r.indice, r.motif, dateHeure(r.date_limite), <St t={dateHeure(r.publiee_le)} s={r.publiee_par_nom} />]} />
              </Panel>
            )}
            <div className="flex" style={{ justifyContent: 'flex-end' }}><Btn k="primary" onClick={() => navigate(`/rfq/${x.rfq.rfq_id}/criteres`)}>Étape suivante : critères</Btn></div>
            {ajout && <AjoutDossier rfq={x.rfq} type={ajout} surFermer={() => setAjout(null)} surAjout={() => { setAjout(null); recharger(); }} />}
            {revision === 'ouvrir' && <Confirmer titre="Réviser la RFQ" libelle="Ouvrir la révision" occupe={occupe} surFermer={() => setRevision('')}
              texte={<>Une révision (indice {suivant}) permet d’ajouter des pièces, de remplacer une pièce par sa nouvelle révision et de demander une pièce de plus. Les fournisseurs ne voient rien avant sa publication ; les offres déjà reçues restent valables.</>}
              surOk={() => void executer(() => api('POST', `/interne/rfq/${x.rfq.rfq_id}/revision`), 'Révision ouverte').then((r) => { setRevision(''); if (r) recharger(); })} />}
            {revision === 'publier' && <PublierRevision rfq={x.rfq} surFermer={() => setRevision('')} surFait={() => { setRevision(''); recharger(); }} />}
            {revision === 'abandonner' && <Confirmer titre="Abandonner la révision" danger libelle="Abandonner" occupe={occupe} surFermer={() => setRevision('')}
              texte="Les pièces ajoutées par cette révision sont retirées et les remplacements annulés. Rien n’a été montré aux fournisseurs."
              surOk={() => void executer(() => api('DELETE', `/interne/rfq/${x.rfq.rfq_id}/revision`), 'Révision abandonnée').then((r) => { setRevision(''); if (r) recharger(); })} />}
            {annulation && <Confirmer titre="Annuler la RFQ" danger libelle="Annuler la RFQ" occupe={occupe} texte={x.rfq.statut === 'BROUILLON' ? 'Le brouillon est mis de côté : rien n’a été envoyé aux fournisseurs. Il pourra être repris.' : 'Le dossier sera figé ; aucune offre ne pourra plus être déposée. Cette action ne se défait pas.'} surFermer={() => setAnnulation(false)}
              surOk={() => void executer(() => api('POST', `/interne/rfq/${x.rfq.rfq_id}/annulation`), 'RFQ annulée').then((r) => { setAnnulation(false); if (r) recharger(); })} />}
          </>
        );
      }}
    </CadreRfq>
  );
}

// E-104 : publier la révision ; motif montré aux fournisseurs ; date limite au moins égale à l'actuelle
function PublierRevision({ rfq, surFermer, surFait }: { rfq: any; surFermer: () => void; surFait: () => void }) {
  const versLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const actuelle = new Date(rfq.date_limite);
  const [f, setF] = useState({ motif: '', date: versLocal(new Date(Math.max(actuelle.getTime(), Date.now()) + 7 * 86400000)) });
  const { occupe, executer } = useAction();
  const pret = f.motif.trim().length >= 10 && !!f.date && new Date(f.date) >= actuelle;
  return (
    <Dialogue titre={`Publier la révision (indice ${rfq.indice_revision + 1})`} surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/rfq/${rfq.rfq_id}/revision/publication`, corpsVerifie<'/api/interne/rfq/{id}/revision/publication', 'post'>({ motif: f.motif.trim(), date_limite: new Date(f.date).toISOString() })), (r: any) => `Révision publiée : indice ${r.indice_revision}, fournisseurs prévenus dans le canal général`).then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button type="submit" className="btn primary" disabled={occupe || !pret}>Publier la révision</button></>}>
      <Notice>Phoenix vérifie de nouveau que le dossier est complet, les datasheets approuvées et les fichiers sains. Un message part à tous les fournisseurs invités : indice, motif, pièces changées, nouvelle date limite. Les offres déjà déposées restent valables et gardent l’indice auquel elles répondent.</Notice>
      <Champ label="Motif (montré aux fournisseurs, 10 caractères au moins)"><textarea required autoFocus rows={3} value={f.motif} onChange={(e) => setF({ ...f, motif: e.target.value })} placeholder="Datasheet révisée : puissance des moteurs M-202 portée à 180 kW" /></Champ>
      <Champ label="Nouvelle date limite (heure de Bruxelles)" aide={`Au moins égale à l’actuelle (${actuelle.toLocaleString('fr-BE')}). Recommandation : 5 jours ouvrables de plus si une pièce technique change (à confirmer par Orvaine).`}>
        <input type="datetime-local" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
      </Champ>
    </Dialogue>
  );
}

function AjoutDossier({ rfq, type, surFermer, surAjout }: { rfq: any; type: string; surFermer: () => void; surAjout: () => void }) {
  const docs = useDonnees<any[]>(`/interne/projets/${rfq.projet_id}/documents`);
  const [rev, setRev] = useState('');
  const { occupe, executer } = useAction();
  const candidats = docs.data?.filter((d) => d.revision_id && d.origine !== 'FOURNISSEUR' && (d.package_id === rfq.package_id || !d.package_id)) ?? [];
  return (
    <Dialogue titre="Ajouter au dossier RFQ" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/rfq/${rfq.rfq_id}/dossier`, corpsVerifie<'/api/interne/rfq/{id}/dossier', 'post'>({ revision_id: Number(rev), type_piece: type })), 'Pièce ajoutée au dossier').then((r) => r && surAjout())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={!rev || occupe}>Ajouter</button></>}>
      <Champ label="Document (révision en vigueur)" aide="Documents du package ou communs au projet ; les documents des fournisseurs sont exclus.">
        <select required value={rev} onChange={(e) => setRev(e.target.value)}>
          <option value="">— Choisir —</option>
          {candidats.map((d) => <option key={d.revision_id} value={d.revision_id}>{d.reference} · rév. {d.indice_revision} · {d.titre} {d.etapes_approuvees === 3 ? '(approuvé)' : `(${d.etapes_approuvees}/3)`}</option>)}
        </select>
      </Champ>
      {docs.data && !candidats.length && <Notice>Aucun document : déposez d’abord le document dans la bibliothèque.</Notice>}
    </Dialogue>
  );
}

// 15 · Grille de critères (PM)
export function CriteresRfq() {
  const { id } = useParams();
  const navigate = useNavigate();
  return (
    <CadreRfq id={id!} etape={1} titre={() => 'Critères et poids'}
      actions={() => <Badge c="green">Modifiable à tout moment par l’ING ou le PM</Badge>}>
      {(x, recharger) => <GrilleCriteres x={x} recharger={recharger} suivant={() => navigate(`/rfq/${id}/publication`)} />}
    </CadreRfq>
  );
}

function GrilleCriteres({ x, recharger, suivant }: { x: any; recharger: () => void; suivant: () => void }) {
  // v1.25 : l'ING ou le PM écrit la grille à tout moment, avant ou après la date limite ; elle n'est jamais figée
  const modifiable = ['ING', 'PM'].includes(x.mon_role) && !['ATTRIBUEE', 'ANNULEE'].includes(x.rfq.statut);
  const [lignes, setLignes] = useState(() => x.criteres.map((c: any) => ({ critere_id: c.critere_id, libelle: c.libelle, poids: String(Math.round(c.poids * 1000) / 10), eliminatoire: c.eliminatoire, mode_notation: c.mode_notation })));
  useEffect(() => setLignes(x.criteres.map((c: any) => ({ critere_id: c.critere_id, libelle: c.libelle, poids: String(Math.round(c.poids * 1000) / 10), eliminatoire: c.eliminatoire, mode_notation: c.mode_notation }))), [x.criteres]);
  const { occupe, executer } = useAction();
  const total = lignes.reduce((s: number, l: any) => s + (Number(String(l.poids).replace(',', '.')) || 0), 0);
  const ok = Math.abs(total - 100) < 1e-6;
  const maj = (i: number, champ: string, v: unknown) => setLignes(lignes.map((l: any, j: number) => (j === i ? { ...l, [champ]: v } : l)));
  return (
    <>
      <Panel titre={`${pluriel(lignes.length, 'critère(s)')}`} droite={<><b style={{ fontSize: 14 }}>Total : {Math.round(total * 10) / 10} %</b> <Badge c={ok ? 'green' : 'red'}>{ok ? 'OK' : 'Doit faire 100 %'}</Badge></>}>
        <Table entetes={['#', 'Critère', 'Poids', 'Éliminatoire', 'Mode de notation', '']} lignes={lignes} vide="Aucun critère : sans poids, pas de calcul (aucune offre acceptée)."
          rendu={(l: any) => {
            const i = lignes.indexOf(l);
            return [
              i + 1,
              <input className="cell wide" aria-label="Libellé" disabled={!modifiable} value={l.libelle} onChange={(e) => maj(i, 'libelle', e.target.value)} />,
              <><input className="cell" aria-label="Poids en %" disabled={!modifiable} value={l.poids} onChange={(e) => maj(i, 'poids', e.target.value)} /> %</>,
              <input type="checkbox" aria-label="Éliminatoire" disabled={!modifiable} checked={l.eliminatoire} onChange={(e) => maj(i, 'eliminatoire', e.target.checked)} />,
              <select className="cell" style={{ width: 'auto' }} aria-label="Mode de notation" disabled={!modifiable} value={l.mode_notation} onChange={(e) => maj(i, 'mode_notation', e.target.value)}>
                <option value="MANUELLE">Noté à la main par l’ING</option><option value="PRIX_RELATIF">Prix relatif (formule à valider par Orvaine)</option>
              </select>,
              modifiable ? <Btn k="small" onClick={() => setLignes(lignes.filter((_: any, j: number) => j !== i))}>Retirer</Btn> : '',
            ];
          }} />
      </Panel>
      {lignes.some((l: any) => l.mode_notation === 'PRIX_RELATIF') && <Notice>Mode « prix relatif » : la formule (5 × prix le plus bas ÷ prix de l’offre) n’est pas encore validée par Orvaine. La note reste saisie par l’ingénieur.</Notice>}
      <Notice>Cette page fixe les critères et leurs poids. <b>Les notes de 0 à 5 se saisissent offre par offre, après la date limite, dans la consultation, étape « Analyse » → Noter les offres.</b>{' '}
        {['PUBLIEE', 'ATTRIBUEE'].includes(x.rfq.statut) && <Link to={`/rfq/${x.rfq.rfq_id}/notation`}>Aller à la notation</Link>}</Notice>
      <Notice>La grille reste interne : le fournisseur ne voit jamais les critères ni les poids. Un critère déjà noté ne se retire pas ; on change son poids ou son libellé.</Notice>
      <div className="flex" style={{ justifyContent: 'space-between' }}>
        {modifiable ? <Btn onClick={() => setLignes([...lignes, { libelle: '', poids: '0', eliminatoire: false, mode_notation: 'MANUELLE' }])}>+ Ajouter un critère</Btn> : <span />}
        <div className="flex">
          {modifiable && <Btn k="primary" occupe={occupe} disabled={!lignes.length || lignes.some((l: any) => !l.libelle.trim())}
            onClick={() => void executer(() => api('PUT', `/interne/rfq/${x.rfq.rfq_id}/criteres`, corpsVerifie<'/api/interne/rfq/{id}/criteres', 'put'>({ criteres: lignes.map((l: any) => ({ ...l, critere_id: l.critere_id ?? undefined, poids: Number(String(l.poids).replace(',', '.')) / 100 })) })), (r: any) => r.complete ? 'Grille enregistrée (100 %)' : `Grille enregistrée : total ${Math.round(r.somme_poids * 1000) / 10} %, à compléter avant la première note`).then((r) => r && recharger())}>Enregistrer la grille</Btn>}
          <Btn onClick={suivant}>Étape suivante : invitations</Btn>
        </div>
      </div>
    </>
  );
}

// 16 · Invitations et publication
export function PublicationRfq() {
  const { id } = useParams();
  const [invitation, setInvitation] = useState(false);
  const [dateLimite, setDateLimite] = useState('');
  const [annonce, setAnnonce] = useState('');
  const [confirmer, setConfirmer] = useState(false);
  const { occupe, executer } = useAction();
  return (
    <CadreRfq id={id!} etape={3} titre={() => 'Invitations et publication'}>
      {(x, recharger) => {
        const c = x.controles;
        const brouillon = x.rfq.statut === 'BROUILLON';
        const controles: [boolean, string, string][] = [
          [c.envoyees_obligatoires > 0 && c.envoyees_fournies === c.envoyees_obligatoires, 'Dossier complet et au bon format', `${c.envoyees_fournies} / ${c.envoyees_obligatoires}`],
          [c.composants > 0 && c.composants_datasheet_validee === c.composants, 'Datasheet approuvée pour chaque composant', `${c.composants_datasheet_validee} / ${c.composants}`],
          [c.pieces_dossier > 0 && c.pieces_saines === c.pieces_dossier, 'Fichiers du dossier déclarés sains', `${c.pieces_saines} / ${c.pieces_dossier}`],
          [c.demandees > 0, 'Au moins une pièce demandée', String(c.demandees)],
        ];
        const pret = controles.every(([v]) => v);
        // E-99 : la grille peut se construire après réception des offres ; elle doit être complète à la première note
        const grilleComplete = Math.abs(c.somme_poids - 1) < 1e-9;
        const publier = () => void executer(() => api('POST', `/interne/rfq/${x.rfq.rfq_id}/publication`, corpsVerifie<'/api/interne/rfq/{id}/publication', 'post'>({ date_limite: new Date(dateLimite).toISOString(), message_annonce: annonce || undefined })), 'RFQ publiée : package « en consultation », dossier figé')
          .then((r) => { setConfirmer(false); if (r) recharger(); });
        return (
          <div className="detailgrid">
            <div>
              <Panel titre={`Fournisseurs invités (panel ${nomme(x.rfq.package_nom, x.rfq.code_package)})`} droite={!['ATTRIBUEE', 'ANNULEE'].includes(x.rfq.statut) && <Btn onClick={() => setInvitation(true)}>+ Inviter un contact</Btn>}>
                <Table entetes={['Fournisseur', 'Contact invité', 'Compte', 'Statut']} lignes={x.invitations} vide={x.panel.length ? 'Aucune invitation.' : 'Panel vide : le PM ajoute d’abord les fournisseurs au panel du package.'}
                  rendu={(i: any) => [i.fournisseur, i.email_invite, 'Compte fournisseur créé', <BadgeTable t={STATUT_INVITATION} v={i.statut} />]} />
                <div className="pad-sm tag">Aucune notification n’est envoyée automatiquement : service de messagerie non configuré. Transmettez au contact l’adresse du portail fournisseur ; il y trouvera l’invitation après connexion.</div>
              </Panel>
              {brouillon ? (
                <div className="panel pad grid2">
                  <Champ label="Date limite de dépôt (heure de Bruxelles)"><input type="datetime-local" value={dateLimite} onChange={(e) => setDateLimite(e.target.value)} /></Champ>
                  <Champ label="Message d’annonce (canal général, facultatif)"><textarea rows={2} value={annonce} onChange={(e) => setAnnonce(e.target.value)} placeholder="Merci de joindre la datasheet remplie et l’ITP annoté." /></Champ>
                </div>
              ) : <Notice k="ok">Publiée le {dateHeure(x.rfq.publiee_le)} · date limite {echeance(x.rfq.date_limite)}.</Notice>}
            </div>
            <div>
              <Panel titre="Contrôles avant publication">
                {controles.map(([v, t, r]) => <Check key={t} k={v ? 'y' : 'n'} t={t} r={r} />)}
                <Check k={grilleComplete ? 'y' : 'w'} t="Critères et poids (non bloquant : à compléter avant la première note)" r={`${pluriel(x.criteres.length, 'critère(s)')} · ${Math.round(c.somme_poids * 1000) / 10} %`} />
                <div className="pad">
                  {brouillon && <Btn k="primary" disabled={!dateLimite || x.mon_role === 'SAV'} onClick={() => setConfirmer(true)}>Publier la RFQ</Btn>}
                  <p className="tag" style={{ marginTop: 10 }}>À la publication : package « en consultation », dossier figé. S’il manque un élément, Phoenix le liste et ne publie pas.{!pret && brouillon && ' Des contrôles ne sont pas encore satisfaits.'}</p>
                </div>
              </Panel>
            </div>
            {invitation && <Inviter rfq={x} surFermer={() => setInvitation(false)} surInvite={() => { setInvitation(false); recharger(); }} />}
            {confirmer && <Confirmer titre="Publier la RFQ" libelle="Publier" occupe={occupe} surFermer={() => setConfirmer(false)} surOk={publier}
              texte={<>Publication de {x.rfq.numero_rfq} avec une date limite au {new Date(dateLimite).toLocaleString('fr-BE')}. Après publication, le dossier, la liste des pièces et les exigences sont figés.</>} />}
          </div>
        );
      }}
    </CadreRfq>
  );
}

function Inviter({ rfq, surFermer, surInvite }: { rfq: any; surFermer: () => void; surInvite: () => void }) {
  const [f, setF] = useState({ fournisseur_id: '', email: '', prenom: '', nom: '' });
  // v1.22 · Contact désactivé : l'ING ou le PM prévient l'ADM, qui seul réactive (avec un motif)
  const [desactive, setDesactive] = useState(false);
  const { occupe, executer } = useAction();
  const prevenir = () => void executer(() => api<{ administrateurs_prevenus: number }>('POST', `/interne/rfq/${rfq.rfq.rfq_id}/demandes-reactivation`, corpsVerifie<'/api/interne/rfq/{id}/demandes-reactivation', 'post'>({ fournisseur_id: Number(f.fournisseur_id), email: f.email })),
    (r) => r.administrateurs_prevenus ? 'Administrateur prévenu : il réactivera le compte, puis vous pourrez inviter ce contact' : 'Administrateur déjà prévenu').then((r) => r && surFermer());
  return (
    <Dialogue titre="Inviter un contact" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/rfq/${rfq.rfq.rfq_id}/invitations`, corpsVerifie<'/api/interne/rfq/{id}/invitations', 'post'>({ ...f, fournisseur_id: Number(f.fournisseur_id), prenom: f.prenom || undefined }))
      .catch((e) => { if (e instanceof ErreurApi && e.code === 'COMPTE_DESACTIVE') setDesactive(true); throw e; }), 'Invitation enregistrée (compte fournisseur créé si nécessaire)').then((r) => r && surInvite())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Inviter</button></>}>
      <Champ label="Fournisseur (panel du package)">
        <select required value={f.fournisseur_id} onChange={(e) => setF({ ...f, fournisseur_id: e.target.value })}>
          <option value="">— Choisir —</option>{rfq.panel.map((p: any) => <option key={p.fournisseur_id} value={p.fournisseur_id}>{p.nom}</option>)}
        </select>
      </Champ>
      <Champ label="Adresse e-mail du contact"><input required type="email" value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setDesactive(false); }} /></Champ>
      {desactive && (
        <Notice>Ce contact a un compte désactivé. Seul l’administrateur peut le réactiver.{' '}
          <Btn k="small" occupe={occupe} onClick={prevenir}>Prévenir l’administrateur</Btn>
        </Notice>
      )}
      <div className="grid2">
        <Champ label="Prénom"><input value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} /></Champ>
        <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
      </div>
      <p className="tag" style={{ margin: 0 }}>Le compte fournisseur est créé sans l’ADM (double facteur imposé par l’annuaire fournisseurs). Le contact ne voit que les consultations où il est invité.</p>
    </Dialogue>
  );
}
