import { useEffect, useState } from 'react';
import { IconArrowLeft, IconCheck, IconMessages } from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, exporter, formulaire } from '../api';
import { ApercuLocal } from '../apercu';
import { ExportConfirme } from '../export-confirme';
import { PdfSurligne } from '../pdf-surligne';
import { t as traduire, langue } from '../langue';
import { Circuit, type EtapeCircuit } from '../visuels';
import { type ChampDe, corpsVerifie } from '../contrat';
import { Coque } from '../coque';
import { CHAMP_EXTRAIT, CONFORMITE, date, dateHeure, ecartSeuil, euros, exigence, GRAVITE, montant, nb, nomme, STATUT_DECISION, STATUT_ECART, STATUT_OFFRE, STATUT_VALEUR, TRAVAIL, pluriel } from '../libelles';
import { formaterMontant, lireMontant } from '../montants';
import { PanneauDiscussion, useDiscussion } from '../panneau-discussion';
import { useSession } from '../session';
import { Badge, BadgeFichier, BadgeTable, Btn, FicheAnalyse, Champ, ChampMontant, ChampNombre, Charge, Check, Confirmer, Dialogue, Notice, Panel, St, Table, Telecharger, Titre, Tl, useAction, useDonnees } from '../ui';
import { DetailCriteres, GrilleComparaison } from './grille';
import { DemandeIA, ExplicationIA, NoteProposee, notesTerminees, PropositionDansLaSaisie } from './ia-rfq';
import { EtapesRfq, etapeAtteinte } from './rfq';
import { TableLignesPrix } from '../lignes-prix';

const manquesTexte = (m?: string[] | null) => (m?.length ? m.map((x) => x.replace('pièce : ', 'pièce ').replace('information : ', 'information ')).join(', ') : '');
function Completude({ o }: { o: any }) {
  if (o.complete == null) return <span className="muted">—</span>;
  if (o.complete) return <Badge c="green">Complète</Badge>;
  const pieces = o.manques.filter((m: string) => m.startsWith('pièce')).length;
  const infos = o.manques.filter((m: string) => m.startsWith('information')).length;
  const ecarts = o.manques.filter((m: string) => m.startsWith('écart')).length;
  return <Badge c={ecarts ? 'red' : 'amber'}>{[pieces && `${pluriel(pieces, 'pièce(s)')}`, infos && `${pluriel(infos, 'information(s)')}`, ecarts && `${pluriel(ecarts, 'écart(s) non levé(s)')}`].filter(Boolean).join(' · ')}</Badge>;
}

// N32 : chaque page d'offres peut ouvrir le panneau de discussion de sa RFQ (état dans l'adresse)
function Cadre({ rfqId, fil, etape, children, surDiscussion }: { rfqId: string | number; fil: string; etape?: number; children: React.ReactNode; surDiscussion?: () => void }) {
  return (
    <Coque fil={<><Link to="/rfq">Consultations</Link> / <Link to={`/rfq/${rfqId}/offres`}>RFQ</Link> / {fil}</>}>
      {children}
      {rfqId !== '' && <PanneauDiscussion rfqId={rfqId} surChangement={surDiscussion} />}
    </Coque>
  );
}

// Base v1.33 · ticket #109 (P1-1) : une ligne par composant, une colonne par fournisseur (dernière version de chaque offre).
// Montants calculés par la base ; le prix normalisé du PM reste la base de la décision (E-145).
function PrixParComposant({ rfqId }: { rfqId: string }) {
  const d = useDonnees<any>(`/interne/rfq/${rfqId}/prix-lignes`);
  const x = d.data;
  if (!x || !x.offres.some((o: any) => o.total != null)) return null;
  const cols = x.offres;
  const cellule = (offre: number, composant: number | null) => x.montants.find((m: any) => m.offre_id === offre && (m.composant_id == null ? composant == null : Number(m.composant_id) === composant));
  const rangees = [
    ...x.composants.map((k: any) => ({ cle: `k${k.composant_id}`, repere: k.tag ?? k.reference, libelle: k.designation, composant: Number(k.composant_id) })),
    { cle: 'frais', repere: traduire('Frais du package'), libelle: traduire('Transport, essais, documentation…'), composant: null },
  ];
  const meilleur = (composant: number | null) => {
    const vals = cols.filter((o: any) => o.devise === 'EUR').map((o: any) => cellule(o.offre_id, composant)).filter(Boolean).map((m: any) => Number(m.montant));
    return vals.length > 1 ? Math.min(...vals) : null;
  };
  return (
    <Panel titre="Prix détaillé par composant" droite={<span className="tag">Dernière version de chaque offre · le prix normalisé du PM reste la décision</span>}>
      <div style={{ overflow: 'auto' }}>
        <table className="lignes-prix">
          <thead><tr><th>{traduire('Repère Orvaine')}</th><th>{traduire('Désignation')}</th>{cols.map((o: any) => <th key={o.offre_id} className="n">{o.fournisseur}<small style={{ display: 'block' }}>{o.numero != null ? `V${o.numero}${o.est_finale ? ' · finale' : ''}` : ''}</small></th>)}</tr></thead>
          <tbody>
            {rangees.map((r) => {
              const min = meilleur(r.composant);
              return (
                <tr key={r.cle}>
                  <td>{r.repere}</td><td>{r.libelle}</td>
                  {cols.map((o: any) => {
                    const m = cellule(o.offre_id, r.composant);
                    return <td key={o.offre_id} className="n" title={m?.libelles ?? undefined}>{m ? <>{min != null && Number(m.montant) === min ? <b>{montant(Number(m.montant), o.devise)}</b> : montant(Number(m.montant), o.devise)}</> : <span className="muted">{o.total == null ? traduire('non chiffré') : '—'}</span>}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={2}>{traduire('Total calculé par Phoenix')}</td>{cols.map((o: any) => <td key={o.offre_id} className="n"><b>{o.total == null ? '—' : montant(Number(o.total), o.devise)}</b></td>)}</tr></tfoot>
        </table>
      </div>
      <p className="tag pad-sm" style={{ margin: 0 }}>{traduire('En gras : le montant le plus bas de la ligne, entre offres en euros. Un « — » signale un composant que l’offre ne chiffre pas à part : il peut être inclus dans une autre ligne.')}</p>
    </Panel>
  );
}

// 18 · Offres reçues
export function OffresRecues() {
  const { id } = useParams();
  const d = useDonnees(`/interne/rfq/${id}/offres`);
  const navigate = useNavigate();
  const discussion = useDiscussion();
  return (
    <Cadre rfqId={id!} fil="Offres reçues">
      <Charge d={d}>
        {(x: any) => (
          <>
            <Titre titre={`Offres reçues · ${nomme(x.rfq.package_nom, x.rfq.numero_rfq)}`} sous={`${pluriel(x.rfq.nb_invites, 'fournisseur(s) invité(s)')} · ${pluriel(x.offres.length, 'offre(s)')} · ${x.rfq.date_limite_passee ? 'date limite passée' : `date limite ${dateHeure(x.rfq.date_limite)}`}`}
              actions={<><Btn onClick={() => discussion.ouvrir({ canal: 'GENERAL', offre_id: null })}><IconMessages size={14} stroke={1.6} aria-hidden />Discussion</Btn><Btn k="primary" onClick={() => navigate(`/rfq/${id}/notation`)}>Noter les offres</Btn><Btn onClick={() => navigate(`/rfq/${id}/comparaison`)}>Voir la comparaison</Btn></>} />
            <EtapesRfq rfqId={x.rfq.rfq_id} courante={etapeAtteinte(x.rfq, x.rfq.date_limite_passee ? 5 : 4)} />
            <Panel titre="Offres">
              <Table entetes={['Fournisseur', 'Version', 'Statut de l’offre', 'Complétude', 'Valeurs à valider', 'Prix normalisé', 'Notes', '']} lignes={x.offres} cle={(o: any) => o.offre_id}
                vide="Aucune offre reçue pour l’instant." surClic={(o: any) => navigate(`/offres/${o.offre_id}`)}
                rendu={(o: any) => [
                  <St t={o.fournisseur} s={o.deposee_le ? `déposée le ${date(o.deposee_le)}` : ''} />, o.numero != null ? <>{`V${o.numero}${o.est_finale ? ' (finale)' : ''}`}{o.indice_rfq != null && <small style={{ display: 'block' }}>répond à l’indice {o.indice_rfq} de la RFQ</small>}</> : '—',
                  <BadgeTable t={STATUT_OFFRE} v={o.statut} />, <Completude o={o} />,
                  o.statut_antivirus !== 'SAIN' ? <BadgeFichier statut={o.statut_antivirus} /> : o.valeurs_extraites ? `${o.valeurs_a_valider} / ${o.valeurs_extraites}` : <BadgeTable t={TRAVAIL} v={o.extraction ?? 'EN_ATTENTE'} />,
                  euros(o.prix_normalise), `${o.nb_notes} / ${x.rfq.nb_criteres}`, <Btn k="small">Ouvrir</Btn>,
                ]} />
            </Panel>
            <PrixParComposant rfqId={id!} />
            <Notice>Les valeurs d’en-tête sont lues dans le PDF par le service d’extraction (Python, et l’IA contrôlée par Python si elle est activée), puis validées ou corrigées par l’ING. Une offre incomplète est signalée, jamais refusée.</Notice>
          </>
        )}
      </Charge>
    </Cadre>
  );
}

// 19 · Vérification d'une offre : valeurs extraites et prix normalisé
export function Offre() {
  const { id } = useParams();
  const d = useDonnees(`/interne/offres/${id}`);
  const navigate = useNavigate();
  const discussion = useDiscussion();
  const { occupe, executer } = useAction();
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [prix, setPrix] = useState({ montant: '', justification: '' });
  // 22/11 · Onglet « PDF de l'offre » à côté des valeurs préremplies : un clic sur la page source ouvre le PDF à cette page.
  // Le PDF n'est lu qu'à la première ouverture de l'onglet, puis gardé (une seule lecture, un seul TELECHARGEMENT au journal).
  const [vue, setVue] = useState<'valeurs' | 'pdf'>('valeurs');
  const [pagePdf, setPagePdf] = useState<number | undefined>();
  const [pdfCharge, setPdfCharge] = useState(false);
  // 22/11 (2) : les passages lus par le service Python sont encadrés en jaune dans le PDF ; la valeur cliquée est mise en avant
  const [champPdf, setChampPdf] = useState<string | undefined>();
  const voirPdf = (page?: number, champ?: string) => { setPagePdf(page); setChampPdf(champ); setPdfCharge(true); setVue('pdf'); };
  useEffect(() => {
    if (!d.data) return;
    setValeurs(Object.fromEntries(d.data.valeurs.map((v: any) => [v.champ, v.valeur_validee ?? v.valeur_brute ?? ''])));
    // Base v1.33 · ticket #109 : sans prix normalisé, le formulaire part du total des lignes du fournisseur (en euros) ;
    // le PM le corrige et l'enregistre, c'est lui qui décide (E-145)
    const tl = d.data.versions[0]?.total_lignes;
    const depart = !d.data.prix && tl?.devise === 'EUR';
    setPrix({
      montant: formaterMontant(d.data.prix?.montant_eur ?? (depart ? tl.total : null)),
      justification: d.data.prix?.justification ?? (depart ? traduire('Total des {n} lignes de prix du fournisseur (version {v}) ; à compléter : transport, droits, options obligatoires manquantes.', { n: tl.nb_lignes, v: d.data.versions[0].numero }) : ''),
    });
  }, [d.data]);
  return (
    <Cadre rfqId={d.data?.offre.rfq_id ?? ''} fil={d.data ? `${d.data.offre.fournisseur}` : '…'} surDiscussion={d.recharger}>
      <Charge d={d}>
        {(x: any) => {
          const o = x.offre;
          const v = x.versions[0];
          const ing = x.mon_role === 'ING' || x.mon_role === 'PM'; // v1.25 : le PM a tous les droits de l'ING
          const pm = x.mon_role === 'PM'; // v1.23 · E-145 : le PM saisit le prix normalisé, l'ING le lit
          const fige = ['ATTRIBUEE', 'ANNULEE'].includes(o.statut_rfq);
          const aValider = x.valeurs.filter((z: any) => z.statut !== 'VALIDEE' && z.statut !== 'CORRIGEE');
          const enregistrer = () => {
            const lignes = x.valeurs.map((z: any) => {
              const saisi = (valeurs[z.champ] ?? '').trim();
              const lu = z.valeur_brute ?? '';
              return saisi && saisi !== lu ? { champ: z.champ, statut: 'CORRIGEE', valeur_validee: saisi } : lu ? { champ: z.champ, statut: 'VALIDEE' } : null;
            }).filter(Boolean);
            void executer(() => api('PUT', `/interne/versions/${x.derniere_version_id}/valeurs-extraites`, corpsVerifie<'/api/interne/versions/{id}/valeurs-extraites', 'put'>({ valeurs: lignes })), `${pluriel(lignes.length, 'valeur(s) enregistrée(s)')}`).then((r) => r && d.recharger());
          };
          const statut = (s: ChampDe<'/api/interne/offres/{id}/statut', 'post', 'statut'>, msg: string) => void executer(() => api('POST', `/interne/offres/${o.offre_id}/statut`, corpsVerifie<'/api/interne/offres/{id}/statut', 'post'>({ statut: s })), msg).then((r) => r && d.recharger());
          return (
            <>
              <button className="back" onClick={() => navigate(`/rfq/${o.rfq_id}/offres`)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Offres reçues</button>
              <Titre titre={`${o.fournisseur} · version ${v?.numero ?? '—'}`} sous={v ? `${v.nom_origine} · déposée le ${dateHeure(v.deposee_le)}` : 'Aucune version'}
                actions={<>
                  {o.statut === 'EN_CLARIFICATION'
                    ? <button type="button" className="statut-cliquable" title="Ouvrir la discussion avec le fournisseur" onClick={() => discussion.ouvrir({ canal: 'PRIVE', offre_id: o.offre_id })}><BadgeTable t={STATUT_OFFRE} v={o.statut} /></button>
                    : <BadgeTable t={STATUT_OFFRE} v={o.statut} />}
                  {!fige && o.statut === 'DEPOSEE' && ing && <Btn onClick={() => discussion.ouvrir({ canal: 'PRIVE', offre_id: o.offre_id }, true)}>Demander une clarification</Btn>}
                  {!fige && o.statut === 'EN_CLARIFICATION' && <Btn onClick={() => statut('DEPOSEE', 'Clarification close')}>Clore la clarification</Btn>}
                  {!fige && o.statut === 'PRESELECTIONNEE' && <Btn k="primary" onClick={() => statut('EN_NEGOCIATION', 'Négociation ouverte : version finale attendue')}>Ouvrir la négociation</Btn>}
                  {!fige && o.statut === 'FINALE_SOUMISE' && <Btn onClick={() => statut('EN_NEGOCIATION', 'Version finale à reprendre')}>Demander une reprise de la version finale</Btn>}
                  <Btn onClick={() => navigate(`/offres/${o.offre_id}/conformite`)}>Conformité et écarts</Btn>
                </>} />
              <div className="grid2">
                <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
                  <Panel titre="Versions et pièces">
                    <Table entetes={['Version', 'Fichier', 'Pièces', '']} lignes={x.versions} cle={(z: any) => z.version_id}
                      rendu={(z: any) => [<St t={`V${z.numero}${z.est_finale ? ' · finale' : ''}`} s={`${date(z.deposee_le)}${z.indice_rfq != null ? ` · indice ${z.indice_rfq}` : ''}`} />, <><BadgeFichier statut={z.statut_antivirus} motif={z.motif_rejet} /> <FicheAnalyse f={z} /><br /><small>{z.nom_origine}</small></>,
                        <div style={{ display: 'grid', gap: 4 }}>{z.pieces.map((p: any) => <div key={p.fichier_id} className="flex"><span className="tag">{p.type_piece}</span><Telecharger chemin={`/interne/pieces-offre/${p.fichier_id}/fichier`} statut={p.statut_antivirus} icone /></div>)}{!z.pieces.length && <span className="muted">—</span>}</div>,
                        <Telecharger chemin={`/interne/versions/${z.version_id}/fichier`} statut={z.statut_antivirus} libelle="PDF" nom={z.nom_origine} />]} />
                    {v?.manques?.length > 0 && <div className="pad-sm"><Notice>Incomplète (signalée, jamais bloquée) : {manquesTexte(v.manques)}.</Notice></div>}
                  </Panel>
                  {v?.lignes?.length > 0 && (
                    <Panel titre={traduire('Prix détaillé · version {n}', { n: v.numero })} droite={<span className="tag">Saisi par le fournisseur · montants calculés par Phoenix</span>}>
                      <TableLignesPrix lignes={v.lignes} total={v.total_lignes?.total} />
                    </Panel>
                  )}
                  <Panel titre="Prix normalisé" droite={<span className="tag">Saisi par le PM · lu par l’ING · même base pour toutes les offres</span>}>
                    <div className="pad" style={{ display: 'grid', gap: 12 }}>
                      <Champ label="Montant normalisé (EUR)"><ChampMontant disabled={!pm || fige} valeur={prix.montant} surChange={(v) => setPrix({ ...prix, montant: v })} /></Champ>
                      <Champ label="Justification (obligatoire) : base de comparaison, transport, droits, options manquantes"><textarea disabled={!pm || fige} rows={3} value={prix.justification} onChange={(e) => setPrix({ ...prix, justification: e.target.value })} /></Champ>
                      {x.prix && <p className="tag" style={{ margin: 0 }}>Saisi par {x.prix.saisi_par_nom} le {dateHeure(x.prix.saisi_le)}.</p>}
                      {!x.prix && v?.total_lignes && (v.total_lignes.devise === 'EUR'
                        ? <p className="tag" style={{ margin: 0 }}>{traduire('Prérempli avec le total des lignes du fournisseur : rien n’est enregistré tant que le PM ne valide pas.')}</p>
                        : <Notice>{traduire('Total des lignes du fournisseur en {devise} ({total}) : à convertir en euros par le PM.', { devise: v.total_lignes.devise, total: montant(Number(v.total_lignes.total), v.total_lignes.devise) })}</Notice>)}
                      {pm && !fige && <div className="flex" style={{ justifyContent: 'flex-end' }}><Btn k="primary" occupe={occupe} disabled={!prix.montant || !prix.justification.trim()}
                        onClick={() => void executer(() => api('PUT', `/interne/versions/${x.derniere_version_id}/prix-normalise`, corpsVerifie<'/api/interne/versions/{id}/prix-normalise', 'put'>({ montant_eur: Number(prix.montant.replace(/\s/g, '').replace(',', '.')), justification: prix.justification })), 'Prix normalisé enregistré').then((r) => r && d.recharger())}>Enregistrer le prix normalisé</Btn></div>}
                    </div>
                  </Panel>
                </div>
                <div>
                  <Panel titre="Informations d’en-tête (7)" droite={<Badge c={aValider.length ? 'amber' : 'green'}>{aValider.length ? `${aValider.length} à valider` : 'Validées'}</Badge>}>
                    {v?.statut_antivirus === 'SAIN' && (
                      <div className="tabs" role="tablist" aria-label="Valeurs préremplies et document source">
                        <button type="button" role="tab" aria-selected={vue === 'valeurs'} className={vue === 'valeurs' ? 'active' : ''} onClick={() => setVue('valeurs')}>{traduire('Valeurs préremplies')}</button>
                        <button type="button" role="tab" aria-selected={vue === 'pdf'} className={vue === 'pdf' ? 'active' : ''} onClick={() => voirPdf(pagePdf)}>{traduire('PDF de l’offre')}{pagePdf ? ` · page ${pagePdf}` : ''}</button>
                      </div>
                    )}
                    {pdfCharge && v?.statut_antivirus === 'SAIN' && (
                      <div className="pad-sm" hidden={vue !== 'pdf'}>
                        <PdfSurligne chemin={`/interne/versions/${v.version_id}/fichier`} page={pagePdf} actif={champPdf}
                          marques={x.valeurs.filter((z: any) => z.trouve && z.valeur_brute && z.page_source).map((z: any) => ({ champ: z.champ, libelle: CHAMP_EXTRAIT[z.champ] ?? z.champ, valeur: z.valeur_brute, page: z.page_source }))}
                          surChoix={(champ) => { const z = x.valeurs.find((y: any) => y.champ === champ); setChampPdf(champ); setPagePdf(z?.page_source); }} />
                      </div>
                    )}
                    <div hidden={vue === 'pdf' && v?.statut_antivirus === 'SAIN'}>
                    {x.extraction && <div className="pad-sm">{traduire('Extraction automatique')} : <BadgeTable t={TRAVAIL} v={x.extraction.statut} />{x.extraction.message && <span className="tag"> · {x.extraction.message}</span>}</div>}
                    {!x.extraction && v?.statut_antivirus === 'SAIN' && <div className="pad-sm tag">Extraction en attente du service de traitement.</div>}
                    {v && v.statut_antivirus !== 'SAIN' && <div className="pad-sm"><BadgeFichier statut={v.statut_antivirus} motif={v.motif_rejet} /> <span className="tag">L’extraction démarre après l’analyse antivirus.</span></div>}
                    <Table entetes={['Champ', 'Lu dans le PDF', 'Page', 'Valeur retenue', 'Statut']} lignes={x.valeurs} cle={(z: any) => z.champ}
                      rendu={(z: any) => [CHAMP_EXTRAIT[z.champ], z.valeur_id == null ? <span className="muted">—</span> : z.trouve ? <LuDansLePdf z={z} /> : <Badge c="red">Non trouvé</Badge>,
                        z.page_source && v?.statut_antivirus === 'SAIN'
                          ? <button type="button" className="lien-page" title={`Voir la page ${z.page_source} du PDF`} aria-label={`${CHAMP_EXTRAIT[z.champ]} : voir la page ${z.page_source} du PDF`} onClick={() => voirPdf(z.page_source, z.champ)}>p. {z.page_source}</button>
                          : z.page_source ?? '—',
                        <input className="cell wide" aria-label={CHAMP_EXTRAIT[z.champ]} disabled={!ing || fige} value={valeurs[z.champ] ?? ''} onChange={(e) => setValeurs({ ...valeurs, [z.champ]: e.target.value })} />,
                        z.valeur_id == null ? <Badge>Non extrait</Badge> : <BadgeTable t={STATUT_VALEUR} v={z.statut} />]} />
                    {x.analyse_ia && <LectureIA a={x.analyse_ia} />}
                    {ing && !fige && x.derniere_version_id && <div className="pad flex" style={{ justifyContent: 'flex-end' }}><Btn k="primary" occupe={occupe} onClick={enregistrer}>Valider les valeurs</Btn></div>}
                    {!ing && <div className="pad-sm tag">La validation des valeurs extraites est faite par l’ingénieur ou le PM du projet.</div>}
                    </div>
                  </Panel>
                </div>
              </div>
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}

// v1.34 · Valeur lue : source IA signalée, avec le contrôle de Python (E-124) ; l'ING valide toujours
function LuDansLePdf({ z }: { z: any }) {
  if (z.source !== 'IA') return <>{z.valeur_brute}</>;
  const accord = z.controle === 'CONCORDANTE';
  return (
    <span title={z.citation ? `${traduire('Phrase lue par l’IA')} : « ${z.citation} »` : undefined}>
      {z.valeur_brute}{' '}
      <Badge c={accord ? 'green' : 'amber'}>{accord ? 'IA = Python' : 'IA, à vérifier'}</Badge>
      {!accord && <small className="muted" style={{ display: 'block' }}>{z.valeur_python ? `Python : ${z.valeur_python}` : traduire('Python n’a rien trouvé')}</small>}
    </span>
  );
}

// v1.34 · Résumé et écarts proposés par l'IA : une aide à la relecture, ni note ni classement (TR-26), jamais la grille
function LectureIA({ a }: { a: any }) {
  return (
    <div className="pad-sm">
      <div className="flex"><strong>{traduire('Lecture de l’IA')}</strong> <Badge c="blue">{a.hebergement === 'UE' ? 'Azure UE' : 'Modèle local'}</Badge> <span className="tag">{a.modele}</span></div>
      <p lang="fr">{a.resume}</p>
      {langue === 'en' && <div className="tag">{traduire('Résumé rédigé en français par l’IA.')}</div>}
      {a.ecarts.length > 0 && (
        <ul>
          {a.ecarts.map((e: any) => (
            <li key={e.numero}><Badge c={e.gravite === 'BLOQUANT' ? 'red' : e.gravite === 'MAJEUR' ? 'amber' : 'gray'}>{GRAVITE_IA[e.gravite] ?? e.gravite}</Badge> {e.description}{e.page_offre ? ` (p. ${e.page_offre})` : ''}</li>
          ))}
        </ul>
      )}
      <div className="tag">{traduire('Proposé par l’IA, à vérifier : rien n’est ajouté aux écarts ni à la notation sans décision de l’ingénieur.')}</div>
    </div>
  );
}
const GRAVITE_IA: Record<string, string> = { BLOQUANT: 'Bloquant', MAJEUR: 'Majeur', MINEUR: 'Mineur' };

// 20 · Conformité aux exigences et écarts
export function Conformite() {
  const { id } = useParams();
  const d = useDonnees(`/interne/offres/${id}`);
  const navigate = useNavigate();
  const [ecart, setEcart] = useState(false);
  const [cloture, setCloture] = useState<any>(null);
  const [saisie, setSaisie] = useState<any>(null);
  const { occupe, executer } = useAction();
  return (
    <Cadre rfqId={d.data?.offre.rfq_id ?? ''} fil={`${d.data?.offre.fournisseur ?? '…'} · conformité`}>
      <Charge d={d}>
        {(x: any) => {
          const o = x.offre;
          const ing = x.mon_role === 'ING' || x.mon_role === 'PM'; // v1.25 : le PM a tous les droits de l'ING
          const fige = ['ATTRIBUEE', 'ANNULEE'].includes(o.statut_rfq);
          const nonLeves = x.ecarts.filter((e: any) => !['LEVE', 'ACCEPTE'].includes(e.statut)).length;
          return (
            <>
              <button className="back" onClick={() => navigate(`/offres/${o.offre_id}`)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Offre {o.fournisseur}</button>
              <Titre titre={`Conformité · ${o.fournisseur}`} sous="Valeurs offertes (saisies par l’ingénieur ou importées) comparées aux exigences"
                actions={nonLeves ? <Badge c="red">{pluriel(nonLeves, 'écart(s) non levé(s)')}</Badge> : <Badge c="green">Aucun écart ouvert</Badge>} />
              <Panel titre="Exigences ↔ valeurs offertes">
                <Table entetes={['Composant', 'Caractéristique', 'Exigé', 'Offert', traduire('Écart au seuil'), 'Source', 'Conformité', '']} lignes={x.conformite} vide="Aucune exigence sur ce package."
                  rendu={(c: any) => [<St t={c.tag ?? c.reference} s={c.designation} />, <>{c.caracteristique_libelle} {c.critique && <Badge c="red">non négociable</Badge>}</>, exigence({ operateur: c.operateur, valeur_texte: c.exige_texte, valeur_min: c.valeur_min, valeur_max: c.valeur_max, unite: c.unite_exigee, tolerance_pct: c.tolerance_pct }),
                    c.offert_texte ?? (c.offert_num != null ? `${nb(c.offert_num)} ${c.unite_offerte ?? c.unite_exigee ?? ''}` : '—'), <span className="num">{ecartSeuil(c.ecart_pct) || '—'}</span>, c.source ?? '—', <BadgeTable t={CONFORMITE} v={c.conformite} />,
                    ing && !fige ? (c.valeur_id == null
                      ? <Btn k="small" onClick={() => setSaisie(c)}>Saisir</Btn>
                      : c.statut_validation === 'A_VALIDER' ? <Btn k="small primary" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/valeurs-offertes/${c.valeur_id}/validation`, corpsVerifie<'/api/interne/valeurs-offertes/{id}/validation', 'post'>({ statut: 'VALIDEE' })), 'Valeur validée').then((r) => r && d.recharger())}>Valider</Btn> : <BadgeTable t={STATUT_VALEUR} v={c.statut_validation} />) : ''] } />
                <div className="pad-sm tag">Une datasheet remplie en Excel (.xlsx) est lue automatiquement après l’antivirus : les valeurs trouvées arrivent « à valider », avec leur cellule ; les autres se saisissent ici.</div>
                {x.conformite.some((c: any) => c.conformite === 'TOLERANCE') && <div className="pad-sm tag">{traduire('Dans la tolérance : écart accepté autour du seuil, à confirmer par l’ingénieur ; jamais compté conforme.')}</div>}
              </Panel>
              <Panel titre="Écarts à la RFQ" droite={ing && !fige && <Btn onClick={() => setEcart(true)}>+ Enregistrer un écart</Btn>}>
                <Table entetes={['Clause', 'Description', 'Gravité', 'Statut', '']} lignes={x.ecarts} vide="Aucun écart enregistré." cle={(e: any) => e.ecart_id}
                  rendu={(e: any) => [<St t={e.clause} s={`V${e.numero}`} />, e.description, <BadgeTable t={GRAVITE} v={e.gravite} />, <><BadgeTable t={STATUT_ECART} v={e.statut} />{e.commentaire && <small style={{ display: 'block' }}>{e.commentaire}</small>}</>,
                    ing && !fige ? <div className="flex">
                      {e.statut === 'OUVERT' && <Btn k="primary small" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/ecarts/${e.ecart_id}/envoi`), 'Écart envoyé dans le canal privé du fournisseur').then((r) => r && d.recharger())}>Envoyer au fournisseur</Btn>}
                      {['OUVERT', 'ENVOYE', 'REFUSE'].includes(e.statut) && <Btn k="small" onClick={() => setCloture(e)}>{e.statut === 'REFUSE' ? 'Accepter' : 'Lever / accepter / refuser'}</Btn>}
                    </div> : ''] } />
              </Panel>
              <Notice>Un écart s’envoie toujours dans le canal privé du fournisseur. Pour le clore (levé, accepté, refusé), un commentaire est obligatoire.</Notice>
              {ecart && <NouvelEcart versionId={x.derniere_version_id} exigences={x.conformite} surFermer={() => setEcart(false)} surCree={() => { setEcart(false); d.recharger(); }} />}
              {cloture && <ClotureEcart e={cloture} surFermer={() => setCloture(null)} surFait={() => { setCloture(null); d.recharger(); }} />}
              {saisie && <SaisieValeur c={saisie} versionId={x.derniere_version_id} surFermer={() => setSaisie(null)} surFait={() => { setSaisie(null); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}

function SaisieValeur({ c, versionId, surFermer, surFait }: { c: any; versionId: number; surFermer: () => void; surFait: () => void }) {
  const texte = c.exige_texte != null;
  const [valeur, setValeur] = useState('');
  const [source, setSource] = useState('');
  const [trouve, setTrouve] = useState(true);
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Valeur offerte · ${c.tag ?? c.reference} · ${c.caracteristique_libelle}`} surFermer={surFermer}
      onSubmit={() => void executer(() => api('PUT', `/interne/versions/${versionId}/valeurs-offertes`, corpsVerifie<'/api/interne/versions/{id}/valeurs-offertes', 'put'>({ exigence_id: c.exigence_id, trouve, source: source || undefined, ...(trouve ? (texte ? { valeur_texte: valeur } : { valeur_num: lireMontant(valeur) ?? undefined, unite: c.unite_exigee ?? undefined }) : {}) })), 'Valeur offerte enregistrée (à valider)').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || (trouve && (texte ? !valeur : lireMontant(valeur) === null))}>Enregistrer</button></>}>
      <label className="checkline"><input type="checkbox" checked={!trouve} onChange={(e) => setTrouve(!e.target.checked)} /> Non trouvée dans l’offre</label>
      {trouve && <Champ label={`Valeur offerte${c.unite_exigee ? ` (${c.unite_exigee})` : ''}`}>{texte ? <input required value={valeur} onChange={(e) => setValeur(e.target.value)} /> : <ChampNombre required valeur={valeur} surChange={setValeur} />}</Champ>}
      <Champ label="Source (cellule de la datasheet, page du PDF)"><input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Datasheet remplie, cellule D21" /></Champ>
    </Dialogue>
  );
}

function NouvelEcart({ versionId, exigences, surFermer, surCree }: { versionId: number; exigences: any[]; surFermer: () => void; surCree: () => void }) {
  const [f, setF] = useState<{ exigence_id: string; clause: string; description: string; gravite: ChampDe<'/api/interne/versions/{id}/ecarts', 'post', 'gravite'> }>({ exigence_id: '', clause: '', description: '', gravite: 'MAJEUR' });
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Enregistrer un écart" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/versions/${versionId}/ecarts`, corpsVerifie<'/api/interne/versions/{id}/ecarts', 'post'>({ ...f, exigence_id: f.exigence_id ? Number(f.exigence_id) : undefined })), 'Écart enregistré').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Enregistrer</button></>}>
      <Champ label="Exigence concernée (facultatif)">
        <select value={f.exigence_id} onChange={(e) => setF({ ...f, exigence_id: e.target.value })}>
          <option value="">—</option>{exigences.map((c) => <option key={c.exigence_id} value={c.exigence_id}>{c.tag ?? c.reference} · {c.caracteristique_libelle}{c.critique ? ' (non négociable)' : ''}</option>)}
        </select>
      </Champ>
      <Champ label="Clause"><input required value={f.clause} onChange={(e) => setF({ ...f, clause: e.target.value })} placeholder="RFQ art. 3 — IP protection" /></Champ>
      <Champ label="Description"><textarea required rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Champ>
      <Champ label="Gravité"><select value={f.gravite} onChange={(e) => setF({ ...f, gravite: e.target.value as ChampDe<'/api/interne/versions/{id}/ecarts', 'post', 'gravite'> })}><option value="BLOQUANT">Bloquant</option><option value="MAJEUR">Majeur</option><option value="MINEUR">Mineur</option></select></Champ>
    </Dialogue>
  );
}

function ClotureEcart({ e, surFermer, surFait }: { e: any; surFermer: () => void; surFait: () => void }) {
  const choix: ChampDe<'/api/interne/ecarts/{id}/cloture', 'post', 'statut'>[] = e.statut === 'REFUSE' ? ['ACCEPTE'] : e.statut === 'OUVERT' ? ['LEVE', 'ACCEPTE'] : ['LEVE', 'ACCEPTE', 'REFUSE'];
  const [statut, setStatut] = useState(choix[0]);
  const [commentaire, setCommentaire] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Clore l’écart · ${e.clause}`} surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/ecarts/${e.ecart_id}/cloture`, corpsVerifie<'/api/interne/ecarts/{id}/cloture', 'post'>({ statut, commentaire })), 'Écart mis à jour').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !commentaire.trim()}>Enregistrer</button></>}>
      <Champ label="Décision"><select value={statut} onChange={(x) => setStatut(x.target.value as typeof statut)}>{choix.map((c) => <option key={c} value={c}>{STATUT_ECART[c][0]}</option>)}</select></Champ>
      <Champ label="Commentaire (obligatoire)"><textarea required rows={3} value={commentaire} onChange={(x) => setCommentaire(x.target.value)} /></Champ>
    </Dialogue>
  );
}

// 21 · Notation des offres (ingénieur)
export function Notation() {
  const { id } = useParams();
  const d = useDonnees(`/interne/rfq/${id}/notation`);
  const [cellule, setCellule] = useState<{ o: any; c: any; absente: boolean } | null>(null);
  return (
    <Cadre rfqId={id!} fil="Notation">
      <Charge d={d}>
        {(x: any) => {
          const ing = x.mon_role === 'ING' || x.mon_role === 'PM'; // v1.25 : le PM a tous les droits de l'ING
          const fige = ['ATTRIBUEE', 'ANNULEE'].includes(x.rfq.statut);
          return (
            <>
              <Titre titre={`Notation · ${x.rfq.numero_rfq}`} sous="Une note de 0 à 5 par critère et par offre, avec sa justification, saisie par l’ingénieur ou le PM du projet."
                actions={<>{ing && !fige && <DemandeIA rfqId={x.rfq.rfq_id} demande="notes" demandes={x.ia?.demandes} libelle="Proposer des notes (IA)" surFait={d.recharger} suivi={`/interne/rfq/${id}/notation`} />}
                  <Badge c={x.rfq.poids_verrouilles_le ? 'green' : 'amber'}>{x.rfq.poids_verrouilles_le ? 'Notation commencée' : 'Pas encore de note'}</Badge></>} />
              <EtapesRfq rfqId={x.rfq.rfq_id} courante={etapeAtteinte(x.rfq, 5)} />
              {ing && !fige && <Notice><b>Pour noter : cliquez sur une case « Noter » du tableau</b> (une ligne par critère, une colonne par offre), saisissez la note de 0 à 5 et sa justification. Une note déjà saisie se corrige en cliquant dessus.</Notice>}
              {!ing && <Notice>Les notes sont saisies par l’ingénieur ou le PM du projet.</Notice>}
              <Panel titre="Notes par critère (dernière version de chaque offre)">
                <Table entetes={['Critère', 'Poids', ...x.offres.map((o: any) => `${o.fournisseur} · V${o.numero}`)]} lignes={[...x.criteres, { conformite: true }, { total: true }]} vide="Aucun critère : le PM fixe la grille."
                  rendu={(c: any) => c.conformite
                    ? [<St t="Conformité aux exigences" s="information, hors score" />, '—', ...x.offres.map((o: any) => o.conformite?.total
                        ? <div className="flex"><Link to={`/offres/${o.offre_id}/conformite`}>{o.conformite.conformes} / {o.conformite.total} conformes</Link>{o.conformite.tolerance > 0 && <Badge c="amber">{traduire('{n} dans la tolérance', { n: o.conformite.tolerance })}</Badge>}{o.conformite.non_negociables_ouverts > 0 && <Badge c="red">{o.conformite.non_negociables_ouverts} non négociable(s) à lever</Badge>}</div>
                        : <span className="muted">Aucune exigence</span>)]
                    : c.total
                    ? [<b>Score pondéré / 5</b>, '100 %', ...x.offres.map((o: any) => o.notation_complete ? <b>{nb(o.score_sur_5)}</b> : <b className="tag">incomplet ({o.nb_notes} / {o.nb_criteres})</b>)]
                    : [c.libelle, `${nb(c.poids * 100, 1)} %`, ...x.offres.map((o: any) => {
                        const n = o.notes[c.critere_id];
                        const s = o.suggestions_ia?.[c.critere_id]; // v1.36 · E-172 : proposée par l'IA, jamais comptée
                        // 01/12 (issue #139) : offre lue par l'IA, rien sur ce critère = information absente de l'offre
                        const absente = !s && notesTerminees(x.ia?.demandes) && Object.keys(o.suggestions_ia ?? {}).length > 0;
                        return <>{ing && !fige ? <button className={`btn small${n ? '' : ' primary'}`} title={n?.justification ?? 'Saisir la note de 0 à 5'} aria-label={`${n ? 'Modifier la note' : 'Noter'} : ${c.libelle}, ${o.fournisseur}`} onClick={() => setCellule({ o, c, absente })}>{n ? `${nb(n.note)} / 5` : 'Noter'}</button> : <span title={n?.justification}>{n ? nb(n.note) : '–'}</span>}<NoteProposee s={s} absente={absente} /></>;
                      })]} />
              </Panel>
              <Notice>Le score est recalculé sur la dernière version de chaque offre. La conformité aux exigences éclaire la note, elle n’entre pas dans le score. Le critère « prix relatif » se note à la main tant qu’Orvaine n’a pas validé sa formule.</Notice>
              {cellule && <SaisieNote o={cellule.o} c={cellule.c} absente={cellule.absente} surFermer={() => setCellule(null)} surFait={() => { setCellule(null); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}

function SaisieNote({ o, c, absente, surFermer, surFait }: { o: any; c: any; absente: boolean; surFermer: () => void; surFait: () => void }) {
  const n = o.notes[c.critere_id];
  const [note, setNote] = useState(n ? String(n.note) : '');
  const [justification, setJustification] = useState(n?.justification ?? '');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`${o.fournisseur} · ${c.libelle}`} surFermer={surFermer} onSubmit={() => void executer(() => api('PUT', `/interne/versions/${o.version_id}/notes/${c.critere_id}`, corpsVerifie<'/api/interne/versions/{id}/notes/{critere}', 'put'>({ note: Number(note.replace(',', '.')), justification })), 'Note enregistrée').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Enregistrer</button></>}>
      <PropositionDansLaSaisie s={o.suggestions_ia?.[c.critere_id]} absente={absente} />
      <Champ label="Note de 0 à 5" aide="0 = inacceptable, 5 = excellent ; décimales admises (ex. 3,5)."><input required autoFocus inputMode="decimal" value={note} onChange={(e) => setNote(e.target.value)} /></Champ>
      <Champ label="Justification (obligatoire)"><textarea required rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} /></Champ>
    </Dialogue>
  );
}

// 22 · Comparaison et proposition de présélection
export function Comparaison() {
  const { id } = useParams();
  const d = useDonnees(`/interne/rfq/${id}/comparaison`);
  const [proposition, setProposition] = useState<any>(null);
  const navigate = useNavigate();
  return (
    <Cadre rfqId={id!} fil="Comparaison">
      <Charge d={d}>
        {(x: any) => {
          const presel = x.decisions.find((z: any) => z.type_decision === 'PRESELECTION' && ['PROPOSEE', 'VALIDEE'].includes(z.statut));
          const ing = x.mon_role === 'ING' || x.mon_role === 'PM'; // v1.25 : le PM a tous les droits de l'ING
          return (
            <>
              <Titre titre={`Comparaison · ${x.rfq.numero_rfq}`} sous={`Classement pondéré sur ${pluriel(x.criteres.length, 'critère(s)')} · aide à la décision, aucun choix automatique`}
                actions={<><ExportConfirme libelle="Exporter (Excel)" exporter={() => exporter(`/interne/rfq/${id}/comparaison.csv`, `comparaison_${x.rfq.numero_rfq}.csv`)} contenu="L’export sort la comparaison de toutes les offres, avec les prix de chaque fournisseur." />
                  <Btn k="primary" onClick={() => navigate(`/rfq/${id}/decision`)}>Circuit de décision</Btn></>} />
              <EtapesRfq rfqId={x.rfq.rfq_id} courante={etapeAtteinte(x.rfq, presel ? 6 : 5)} />
              {presel && <Notice k="ok">Présélection {presel.statut === 'VALIDEE' ? 'validée' : 'proposée'} : {presel.fournisseur}. <Link to={`/rfq/${id}/decision`}>Voir le circuit</Link></Notice>}
              <Panel titre="Classement" droite={<Badge c={x.rfq.poids_verrouilles_le ? 'green' : 'amber'}>{x.rfq.poids_verrouilles_le ? 'Notation commencée' : 'Pas encore de note'}</Badge>}>
                {!x.offres.length ? <div className="etat vide">Aucune offre.</div> : (
                  <GrilleComparaison criteres={x.criteres} offres={x.offres} budget={{ min: x.rfq.budget_min_eur == null ? null : Number(x.rfq.budget_min_eur), max: x.rfq.budget_max_eur == null ? null : Number(x.rfq.budget_max_eur) }}
                    peutProposer={(o: any) => ing && !presel && ['DEPOSEE', 'EN_CLARIFICATION'].includes(o.statut)} surProposer={setProposition} completude={(o: any) => <Completude o={o} />} />
                )}
              </Panel>
              {x.offres.length > 0 && <ExplicationIA rfqId={x.rfq.rfq_id} ia={x.ia} peutDemander={ing && !['ATTRIBUEE', 'ANNULEE'].includes(x.rfq.statut)} surFait={d.recharger} suivi={`/interne/rfq/${id}/comparaison`} />}
              {x.offres.length > 0 && <Panel titre="Critère par critère" droite={<span className="tag">Toutes les informations des offres</span>}><DetailCriteres criteres={x.criteres} offres={x.offres} /></Panel>}
              {proposition && <ProposerDecision rfqId={x.rfq.rfq_id} o={proposition} type="PRESELECTION" surFermer={() => setProposition(null)} surFait={() => { setProposition(null); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}

function ProposerDecision({ rfqId, o, type, surFermer, surFait }: { rfqId: number; o: any; type: 'PRESELECTION' | 'ATTRIBUTION'; surFermer: () => void; surFait: () => void }) {
  const [justification, setJustification] = useState('');
  const [derogation, setDerogation] = useState('');
  const { occupe, executer } = useAction();
  const incomplete = o.complete === false;
  return (
    <Dialogue titre={`Proposer ${type === 'PRESELECTION' ? 'la présélection' : 'l’attribution'} · ${o.fournisseur}`} surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/rfq/${rfqId}/decisions`, corpsVerifie<'/api/interne/rfq/{id}/decisions', 'post'>({ offre_id: o.offre_id, type_decision: type, justification, derogation_incompletude: derogation || undefined })), 'Proposition soumise au PM').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !justification.trim() || (incomplete && !derogation.trim())}>Soumettre au PM</button></>}>
      {incomplete && <Notice k="err">Cette offre est <b>incomplète</b> : {manquesTexte(o.manques)}. Pour la retenir, une dérogation écrite est obligatoire.</Notice>}
      <Champ label="Justification de la décision"><textarea required rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} /></Champ>
      {incomplete && <Champ label="Dérogation : pourquoi retenir une offre incomplète ?"><textarea required rows={3} value={derogation} onChange={(e) => setDerogation(e.target.value)} /></Champ>}
      <p className="tag" style={{ margin: 0 }}>L’ING propose, le PM valide : deux personnes distinctes. Les autres fournisseurs ne sont pas informés à ce stade.</p>
    </Dialogue>
  );
}

// 23 · Négociation, version finale et attribution
export function Decision() {
  const { id } = useParams();
  const d = useDonnees(`/interne/rfq/${id}/decisions`);
  const navigate = useNavigate();
  const { session } = useSession();
  const [commentaire, setCommentaire] = useState('');
  const [attribution, setAttribution] = useState<any>(null);
  const [confirmer, setConfirmer] = useState<{ decision: any; action: ChampDe<'/api/interne/decisions/{id}/action', 'post', 'action'> } | null>(null);
  const { occupe, executer } = useAction();
  return (
    <Cadre rfqId={id!} fil="Décision">
      <Charge d={d}>
        {(x: any) => {
          const ing = x.mon_role === 'ING' || x.mon_role === 'PM'; // v1.25 : le PM a tous les droits de l'ING
          const pm = x.mon_role === 'PM';
          const presel = [...x.decisions].reverse().find((z: any) => z.type_decision === 'PRESELECTION' && z.statut !== 'ABANDONNEE');
          const att = [...x.decisions].reverse().find((z: any) => z.type_decision === 'ATTRIBUTION' && z.statut !== 'ABANDONNEE');
          const offre = x.offres.find((o: any) => o.offre_id === (att ?? presel)?.offre_id);
          const agir = (decision: any, action: ChampDe<'/api/interne/decisions/{id}/action', 'post', 'action'>, msg: string) =>
            void executer(() => api('POST', `/interne/decisions/${decision.decision_id}/action`, corpsVerifie<'/api/interne/decisions/{id}/action', 'post'>({ action, commentaire: commentaire || undefined })), msg).then((r) => { setConfirmer(null); if (r) { setCommentaire(''); d.recharger(); } });
          const etapes: [string, string, string, string][] = [];
          if (presel) {
            etapes.push(['done', `Présélection proposée par ${presel.proposee_par_nom} (ING)`, `${dateHeure(presel.proposee_le)} · « ${presel.justification} »${presel.derogation_incompletude ? ` · dérogation : « ${presel.derogation_incompletude} »` : ''}`, '']);
            etapes.push([presel.statut === 'VALIDEE' ? 'done' : presel.statut === 'PROPOSEE' ? 'now' : '', presel.statut === 'VALIDEE' ? `Présélection validée par ${presel.validee_pm_par_nom} (PM)` : `Validation de la présélection par le PM`, presel.statut === 'VALIDEE' ? `${dateHeure(presel.validee_pm_le)} · offre « présélectionnée »` : STATUT_DECISION[presel.statut][0] + (presel.commentaire_pm ? ` · « ${presel.commentaire_pm} »` : ''), '']);
            if (presel.statut === 'VALIDEE') {
              etapes.push([['EN_NEGOCIATION', 'FINALE_SOUMISE', 'ATTRIBUEE', 'COMMANDEE'].includes(offre?.statut) ? 'done' : 'now', 'Négociation dans le canal privé', `${pluriel(x.messages_negociation, 'message(s)')} depuis la présélection`, '']);
              etapes.push([['FINALE_SOUMISE', 'ATTRIBUEE', 'COMMANDEE'].includes(offre?.statut) ? 'done' : '', `Version finale déposée par ${presel.fournisseur}`, offre?.est_finale ? `V${offre.numero} · statut « version finale reçue »` : 'En attente', '']);
            }
          }
          if (att) {
            etapes.push(['done', `Attribution proposée par ${att.proposee_par_nom} (ING)`, `${dateHeure(att.proposee_le)} · « ${att.justification} »${att.derogation_incompletude ? ` · dérogation : « ${att.derogation_incompletude} »` : ''}`, '']);
            etapes.push([att.validee_ing_le ? 'done' : 'now', att.validee_ing_le ? `Version finale validée par ${att.validee_ing_par_nom} (ING)` : 'Validation de la version finale par l’ING', att.validee_ing_le ? dateHeure(att.validee_ing_le) : '', '']);
            etapes.push([att.statut === 'VALIDEE' ? 'done' : att.statut === 'VALIDEE_ING' ? 'now' : '', att.statut === 'VALIDEE' ? `Attribution validée par ${att.validee_pm_par_nom} (PM)` : 'Validation de l’attribution par le PM', att.statut === 'VALIDEE' ? dateHeure(att.validee_pm_le) : 'Une autre personne que l’ING qui propose (D-04)', '']);
          }
          const decisionPm = presel?.statut === 'PROPOSEE' ? presel : att?.statut === 'VALIDEE_ING' ? att : null;
          // 22/11 (captures d'Axel) : le même circuit, dessiné ; chaque état est lu dans les décisions renvoyées par la base
          const finale = ['FINALE_SOUMISE', 'ATTRIBUEE', 'COMMANDEE'].includes(offre?.statut);
          const revue = (z: any) => z?.statut === 'REVISION_DEMANDEE';
          const circuit: EtapeCircuit[] = [
            { titre: 'Présélection proposée', role: 'ING', etat: presel ? 'fait' : 'encours', qui: presel?.proposee_par_nom, quand: presel && date(presel.proposee_le) },
            { titre: 'Présélection validée', role: 'PM', etat: presel?.statut === 'VALIDEE' ? 'fait' : revue(presel) ? 'refuse' : presel ? 'encours' : 'avenir', qui: presel?.validee_pm_par_nom, quand: presel?.validee_pm_le && date(presel.validee_pm_le), note: revue(presel) ? 'Révision demandée' : undefined },
            { titre: 'Négociation et version finale', role: 'Fournisseur', etat: finale ? 'fait' : presel?.statut === 'VALIDEE' ? 'encours' : 'avenir', qui: presel?.fournisseur },
            { titre: 'Attribution proposée, version finale validée', role: 'ING', etat: att?.validee_ing_le ? 'fait' : att || finale ? 'encours' : 'avenir', qui: att?.validee_ing_par_nom ?? att?.proposee_par_nom, quand: att?.validee_ing_le && date(att.validee_ing_le) },
            { titre: 'Attribution validée', role: 'PM', etat: att?.statut === 'VALIDEE' ? 'fait' : revue(att) ? 'refuse' : att?.statut === 'VALIDEE_ING' ? 'encours' : 'avenir', qui: att?.validee_pm_par_nom, quand: att?.validee_pm_le && date(att.validee_pm_le), note: revue(att) ? 'Révision demandée' : undefined },
            { titre: 'Commande enregistrée', role: 'PM', etat: x.commande ? 'fait' : att?.statut === 'VALIDEE' ? 'encours' : 'avenir', qui: x.commande?.enregistree_par_nom, quand: x.commande && date(x.commande.enregistree_le) },
          ];
          return (
            <>
              <Titre titre={`Décision · ${x.rfq.numero_rfq}`} sous={offre ? `${offre.fournisseur} · de la présélection à l’attribution` : 'Aucune présélection proposée'} actions={offre && <BadgeTable t={STATUT_OFFRE} v={offre.statut} />} />
              <EtapesRfq rfqId={x.rfq.rfq_id} courante={x.commande ? 8 : att?.statut === 'VALIDEE' ? 7 : 6} />
              <Panel titre="Circuit d’approbation"><Circuit titre="L’ING propose, le PM valide : deux personnes distinctes à chaque étape (D-04)" etapes={circuit} /></Panel>
              <div className="detailgrid">
                <div>
                  <Panel titre="Circuit de décision">
                    {etapes.length ? <div className="timeline">{etapes.map(([k, t, s], i) => <Tl key={i} k={k as any} t={t} s={s} ic={k === 'done' ? <IconCheck size={13} stroke={2} aria-hidden /> : String(i + 1)} />)}</div>
                      : <div className="etat vide">L’ingénieur propose la présélection depuis la <Link to={`/rfq/${id}/comparaison`}>comparaison</Link>.</div>}
                  </Panel>
                  <Panel titre="Historique des décisions">
                    <Table entetes={['Type', 'Fournisseur', 'Statut', 'Proposée par', 'Le']} lignes={x.decisions} vide="Aucune décision." rendu={(z: any) => [z.type_decision === 'PRESELECTION' ? 'Présélection' : 'Attribution', z.fournisseur, <BadgeTable t={STATUT_DECISION} v={z.statut} />, z.proposee_par_nom, dateHeure(z.proposee_le)]} />
                  </Panel>
                </div>
                <div>
                  {offre && (
                    <Panel titre={decisionPm ? (decisionPm.type_decision === 'PRESELECTION' ? 'Valider la présélection' : 'Valider l’attribution') : 'Offre retenue'}>
                      <div className="pad" style={{ display: 'grid', gap: 12 }}>
                        <div className="values" style={{ gridTemplateColumns: '1fr 1fr' }}>
                          <div><label>Fournisseur</label><b>{offre.fournisseur}</b></div>
                          <div><label>Score</label><b>{offre.notation_complete ? `${nb(offre.score_sur_5)} / 5` : 'incomplet'}</b></div>
                          <div><label>Prix normalisé</label><b>{euros(offre.prix_normalise)}</b></div>
                          <div><label>Budget</label><b>{offre.prix_normalise == null || x.rfq.budget_max_eur == null ? '—' : offre.prix_normalise > x.rfq.budget_max_eur ? <Badge c="red">Au-dessus</Badge> : <Badge c="green">Dans la fourchette</Badge>}</b></div>
                        </div>
                        {decisionPm && pm && (
                          <>
                            {decisionPm.proposee_par === session?.compte.id || decisionPm.validee_ing_par === session?.compte.id
                              ? <Notice k="err">Vous avez proposé ou validé côté ING : la validation du PM doit venir d’une autre personne (D-04).</Notice> : null}
                            <Champ label="Commentaire (obligatoire pour demander une révision)"><textarea rows={3} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} /></Champ>
                            <div className="flex">
                              <Btn occupe={occupe} disabled={!commentaire.trim()} onClick={() => agir(decisionPm, 'REVISION', 'Révision demandée à l’ingénieur')}>Demander une révision</Btn>
                              <Btn k="primary" occupe={occupe} onClick={() => setConfirmer({ decision: decisionPm, action: 'VALIDATION_PM' })}>{decisionPm.type_decision === 'PRESELECTION' ? 'Valider la présélection' : 'Valider l’attribution'}</Btn>
                            </div>
                          </>
                        )}
                        {ing && att?.statut === 'PROPOSEE' && <Btn k="primary" occupe={occupe} onClick={() => agir(att, 'VALIDATION_ING', 'Version finale validée par l’ING : en attente du PM')}>Valider la version finale (ING)</Btn>}
                        {ing && [presel, att].find((z) => z?.statut === 'REVISION_DEMANDEE') && (() => { const z = [presel, att].find((y) => y?.statut === 'REVISION_DEMANDEE'); return <><Notice>Révision demandée par le PM : « {z.commentaire_pm} »</Notice><Btn onClick={() => agir(z, 'NOUVELLE_PROPOSITION', 'Proposition renvoyée au PM')}>Renvoyer la proposition</Btn></>; })()}
                        {ing && presel?.statut === 'VALIDEE' && offre.statut === 'FINALE_SOUMISE' && !att && <Btn k="primary" onClick={() => setAttribution(offre)}>Proposer l’attribution</Btn>}
                        {ing && presel?.statut === 'VALIDEE' && offre.statut === 'PRESELECTIONNEE' && <Btn onClick={() => navigate(`/offres/${offre.offre_id}`)}>Ouvrir la négociation (offre)</Btn>}
                        {presel && ['PROPOSEE', 'VALIDEE'].includes(presel.statut) && !att && (ing || pm) && <Btn k="danger" onClick={() => setConfirmer({ decision: presel, action: 'ABANDON' })}>Abandonner la présélection</Btn>}
                        {att?.statut === 'VALIDEE' && (x.commande ? <Btn k="primary" onClick={() => navigate(`/rfq/${id}/commande`)}>Voir la commande</Btn> : pm && <Btn k="primary" onClick={() => navigate(`/rfq/${id}/commande`)}>Enregistrer la commande</Btn>)}
                      </div>
                    </Panel>
                  )}
                  <Notice>À la validation de l’attribution : offre « attribuée », autres offres « non retenues » (les fournisseurs sont informés), RFQ et package « attribués ». Le dossier est figé.</Notice>
                </div>
              </div>
              {attribution && <ProposerDecision rfqId={x.rfq.rfq_id} o={attribution} type="ATTRIBUTION" surFermer={() => setAttribution(null)} surFait={() => { setAttribution(null); d.recharger(); }} />}
              {confirmer && <Confirmer titre={confirmer.action === 'ABANDON' ? 'Abandonner la présélection' : 'Confirmer la validation'} danger={confirmer.action === 'ABANDON'} occupe={occupe} surFermer={() => setConfirmer(null)}
                texte={confirmer.action === 'ABANDON' ? 'L’offre revient au statut « déposée » ; les canaux privés de tous les fournisseurs se rouvrent.' : confirmer.decision.type_decision === 'ATTRIBUTION' ? 'L’attribution fige le dossier et informe les autres fournisseurs qu’ils ne sont pas retenus. Action définitive.' : 'L’offre devient « présélectionnée » ; seuls son canal privé reste ouvert.'}
                surOk={() => agir(confirmer.decision, confirmer.action, confirmer.action === 'ABANDON' ? 'Présélection abandonnée' : 'Décision validée')} />}
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}

// 24 · Enregistrement de la commande (PM)
export function Commande() {
  const { id } = useParams();
  const d = useDonnees(`/interne/rfq/${id}/decisions`);
  const refs = useDonnees<any>('/interne/referentiels');
  const [f, setF] = useState({ numero_commande: '', montant: '', devise: 'EUR', date_commande: new Date().toISOString().slice(0, 10) });
  const [fichier, setFichier] = useState<File | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const { occupe, executer } = useAction();
  return (
    <Cadre rfqId={id!} fil="Commande">
      <Charge d={d}>
        {(x: any) => {
          const offre = x.offres.find((o: any) => ['ATTRIBUEE', 'COMMANDEE'].includes(o.statut));
          const pm = x.mon_role === 'PM';
          const enregistrer = () => void executer(() => api('POST', `/interne/offres/${offre.offre_id}/commande`, formulaire({ ...f, montant: f.montant.replace(/\s/g, '').replace(',', '.') }, fichier)), 'Commande enregistrée : offre et package « commandés »')
            .then((r) => { setConfirmer(false); if (r) d.recharger(); });
          return (
            <>
              <Titre titre={x.commande ? `Commande ${x.commande.numero_commande}` : 'Enregistrer la commande'} sous={`${x.rfq.numero_rfq} · ${offre ? `offre attribuée à ${offre.fournisseur}` : 'aucune offre attribuée'}`} actions={offre && <BadgeTable t={STATUT_OFFRE} v={offre.statut} />} />
              <EtapesRfq rfqId={x.rfq.rfq_id} courante={x.commande ? 8 : 7} />
              {!offre && <Notice k="err">Commande impossible sans attribution validée.</Notice>}
              {x.commande && (
                <div className="detailgrid">
                  <Panel titre="Bon de commande">
                    <div className="pad values">
                      <div><label>Numéro</label><b>{x.commande.numero_commande}</b></div>
                      <div><label>Montant</label><b>{montant(x.commande.montant, x.commande.devise)}</b></div>
                      <div><label>Date</label><b>{date(x.commande.date_commande)}</b></div>
                      <div><label>Fichier</label><Telecharger chemin={`/interne/commandes/${x.commande.commande_id}/fichier`} statut={x.commande.statut_antivirus} /></div>
                    </div>
                  </Panel>
                  <Panel titre="Après l’enregistrement">
                    <Check k="y" t={`Offre de ${offre?.fournisseur} « commandée »`} /><Check k="y" t="Package « commandé »" /><Check k="y" t="Commande visible par le fournisseur" />
                    <Check k="w" t="Commande définitive : plus aucune modification" /><Check k="y" t="Visible par le SAV, sans le montant" />
                  </Panel>
                </div>
              )}
              {offre && !x.commande && (pm ? (
                <div className="detailgrid">
                  <Panel titre="Bon de commande">
                    <form className="pad" style={{ display: 'grid', gap: 14 }} onSubmit={(e) => { e.preventDefault(); setConfirmer(true); }}>
                      <div className="grid3">
                        <Champ label="Numéro de commande"><input required value={f.numero_commande} onChange={(e) => setF({ ...f, numero_commande: e.target.value })} placeholder="PO-MOT-01-001" /></Champ>
                        <Champ label="Montant"><ChampMontant required valeur={f.montant} surChange={(v) => setF({ ...f, montant: v })} /></Champ>
                        <Champ label="Devise"><select value={f.devise} onChange={(e) => setF({ ...f, devise: e.target.value })}>{refs.data?.devise.filter((z: any) => z.actif).map((z: any) => <option key={z.code} value={z.code}>{z.code}</option>) ?? <option>EUR</option>}</select></Champ>
                      </div>
                      <div className="grid2">
                        <Champ label="Date de commande"><input type="date" required value={f.date_commande} onChange={(e) => setF({ ...f, date_commande: e.target.value })} /></Champ>
                        <Champ label="Bon de commande signé (PDF)"><input className="fichier-input" type="file" required accept=".pdf" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
                      </div>
                      <ApercuLocal fichier={fichier} />
                      <p className="tag" style={{ margin: 0 }}>Le fichier est rangé sous <span className="mono">&lt;projet&gt;/{x.rfq.code_package.toLowerCase()}/commande/{(f.numero_commande || 'numéro').toLowerCase()}/</span>.</p>
                      <div className="flex" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!fichier || occupe}>Enregistrer la commande</button></div>
                    </form>
                  </Panel>
                  <Panel titre="Après l’enregistrement">
                    <Check k="y" t={`Offre de ${offre.fournisseur} « commandée »`} /><Check k="y" t="Package « commandé »" /><Check k="y" t="Commande visible par le fournisseur" />
                    <Check k="w" t="Commande définitive : plus aucune modification" /><Check k="y" t="Visible par le SAV, sans le montant" />
                  </Panel>
                </div>
              ) : <Notice>L’enregistrement de la commande est fait par le PM (rôle acheteur).</Notice>)}
              {confirmer && <Confirmer titre="Enregistrer la commande" libelle="Enregistrer" occupe={occupe} surFermer={() => setConfirmer(false)} surOk={enregistrer}
                texte={`Commande ${f.numero_commande} de ${f.montant} ${f.devise} à ${offre?.fournisseur}. Une commande enregistrée n’est plus modifiable.`} />}
            </>
          );
        }}
      </Charge>
    </Cadre>
  );
}
