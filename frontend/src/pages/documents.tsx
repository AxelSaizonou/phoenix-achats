import { useEffect, useState } from 'react';
import { IconArrowLeft, IconPencil } from '@tabler/icons-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, formulaire } from '../api';
import { ApercuLocal } from '../apercu';
import { EditeurEnLigne } from '../editeur-en-ligne';
import { Circuit } from '../visuels';
import { t as traduire } from '../langue';
import { corpsVerifie } from '../contrat';
import { Coque } from '../coque';
import { CLASSIFICATION, date, dateHeure, ETAPE, nomme, STATUT_COMMENTAIRE, STATUT_DOC, pluriel } from '../libelles';
import { projetMemorise } from '../acces';
import { useSession } from '../session';
import { Badge, BadgeFichier, BadgeTable, Btn, FicheAnalyse, Champ, Charge, Dialogue, Notice, Onglets, Panel, St, Table, Telecharger, Titre, useAction, useDonnees } from '../ui';


function SelecteurProjet({ valeur, surChoix }: { valeur: string; surChoix: (v: string) => void }) {
  const { session } = useSession();
  const projets = session?.affectations ?? [];
  useEffect(() => { if (!valeur && projets.length) surChoix(String(projets[0].projet_id)); }, [valeur, projets, surChoix]);
  if (!projets.length) return <Notice>Vous n’êtes affecté à aucun projet.</Notice>;
  return (
    <div className="picker">
      <label className="picker-champ"><span>Projet</span><select value={valeur} onChange={(e) => { surChoix(e.target.value); try { localStorage.setItem('phoenix.projet', e.target.value); } catch { /* */ } }}>
        {projets.map((p) => <option key={p.projet_id} value={p.projet_id}>{p.code_projet} · {p.nom}</option>)}
      </select></label>
    </div>
  );
}

// 11 · Bibliothèque documentaire
export function Documents() {
  const [params, setParams] = useSearchParams();
  const { roleSur, session } = useSession();
  const projet = params.get('projet') ?? projetMemorise(session?.affectations ?? []);
  const navigate = useNavigate();
  const role = projet ? roleSur(Number(projet)) : null;
  return (
    <Coque fil="Documents">
      <Titre titre={role === 'SAV' ? 'Documents validés' : 'Documents'} sous="Références, révisions, validation en 3 étapes et contrôle antivirus de chaque fichier."
        actions={(role === 'ING' || role === 'PM') && <Btn onClick={() => navigate(`/documents/finaux?projet=${projet}`)}>Documents finaux à vérifier</Btn>} />
      <SelecteurProjet valeur={projet} surChoix={(v) => setParams({ projet: v })} />
      {projet && <Panel><ListeDocuments projetId={Number(projet)} role={role} /></Panel>}
    </Coque>
  );
}

export function ListeDocuments({ projetId, packageId, role }: { projetId: number; packageId?: number; role: string | null }) {
  const [famille, setFamille] = useState('');
  const [pkg, setPkg] = useState(packageId ? String(packageId) : '');
  const refs = useDonnees<any>('/interne/referentiels');
  const projet = useDonnees<any>(packageId ? null : `/interne/projets/${projetId}`);
  const d = useDonnees<any[]>(`/interne/projets/${projetId}/documents?${new URLSearchParams({ ...(pkg ? { package: pkg } : {}), ...(famille ? { famille } : {}) })}`);
  const [depot, setDepot] = useState(false);
  const navigate = useNavigate();
  const peutDeposer = role === 'ING' || role === 'PM';
  return (
    <>
      <div className="panelhead">
        <h2>{d.data ? `${pluriel(d.data.length, 'document(s)')}` : 'Documents'}</h2>
        <div className="flex">
          {!packageId && (
            <select className="cell" style={{ width: 'auto' }} value={pkg} onChange={(e) => setPkg(e.target.value)} aria-label="Package">
              <option value="">Package : tous</option>{projet.data?.packages.map((p: any) => <option key={p.package_id} value={p.package_id}>{nomme(p.nom, p.code_package)}</option>)}
            </select>
          )}
          <select className="cell" style={{ width: 'auto' }} value={famille} onChange={(e) => setFamille(e.target.value)} aria-label="Famille">
            <option value="">Famille : toutes</option>{refs.data?.famille_document.map((f: any) => <option key={f.code} value={f.code}>{f.code} · {f.libelle}</option>)}
          </select>
          {peutDeposer && <Btn k="primary" onClick={() => setDepot(true)}>+ Déposer un document</Btn>}
        </div>
      </div>
      <Charge d={d}>
        {(lignes) => (
          <Table entetes={['Document', 'Famille', 'Rév. en vigueur', 'Validation', 'Fichier', 'Composants', '']} lignes={lignes} cle={(x) => x.document_id} vide="Aucun document."
            surClic={(x) => navigate(`/documents/${x.document_id}`)}
            rendu={(x) => [
              <St t={x.titre} s={x.reference} />, `${x.famille} · ${x.famille_libelle}`, x.indice_revision ? `${x.indice_revision} (${x.statut_doc})` : '—',
              x.origine === 'FOURNISSEUR' ? <BadgeTable t={STATUT_DOC} v={x.statut_validation} /> : x.revision_refusee ? <Badge c="red">Modification demandée</Badge> : <Badge c={x.etapes_approuvees === 3 ? 'green' : 'amber'}>{x.etapes_approuvees === 3 ? 'Approuvé 3/3' : `${['Auteur', 'Vérification', 'Approbation'][x.etapes_approuvees] ?? ''} ${x.etapes_approuvees}/3`}</Badge>,
              <BadgeFichier statut={x.statut_antivirus} motif={x.motif_rejet} />, x.nb_composants || '—',
              x.revision_id ? <Telecharger chemin={`/interne/revisions/${x.revision_id}/fichier`} statut={x.statut_antivirus} /> : '',
            ]} />
        )}
      </Charge>
      <Notice>Un fichier « en analyse » ou « rejeté » n’est ni téléchargeable, ni envoyé aux fournisseurs.</Notice>
      {depot && <DeposerDocument projetId={projetId} packageId={pkg ? Number(pkg) : undefined} surFermer={() => setDepot(false)} surCree={(id) => navigate(`/documents/${id}`)} />}
    </>
  );
}

function DeposerDocument({ projetId, packageId, surFermer, surCree }: { projetId: number; packageId?: number; surFermer: () => void; surCree: (id: number) => void }) {
  const refs = useDonnees<any>('/interne/referentiels');
  const projet = useDonnees<any>(`/interne/projets/${projetId}`);
  const [f, setF] = useState({ ancienne: '', titre: '', famille: 'DS', classification: 'CONFIDENTIAL', origine: 'INTERNE', package_id: packageId ? String(packageId) : '', indice_revision: '0', statut_doc: 'IFE', commentaire: '' });
  const [composants, setComposants] = useState<number[]>([]);
  const liste = useDonnees<any[]>(f.package_id ? `/interne/packages/${f.package_id}/composants` : null);
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  const soumettre = async () => {
    const r: any = await executer(() => api('POST', `/interne/projets/${projetId}/documents`, formulaire({ ...f, ancienne: undefined, reference: f.ancienne.trim() || undefined, composant_ids: composants.join(',') }, fichier)), (d: any) => `Document ${d.reference} déposé : fichier en analyse antivirus`);
    if (r) surCree(r.document_id);
  };
  return (
    <Dialogue titre="Déposer un document" surFermer={surFermer} onSubmit={soumettre} actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !fichier}>{occupe && <span className="spin" />}Déposer</button></>}>
      <div className="grid2">
        <Champ label="Référence" aide="Attribuée par Phoenix au dépôt (E-125) : projet-package-numéro-famille."><input readOnly value={`${projet.data?.projet.code_projet ?? 'projet'}-${projet.data?.packages.find((p: any) => String(p.package_id) === f.package_id)?.code_package ?? 'GEN'}-###-${f.famille}`} aria-readonly="true" className="mono" /></Champ>
        <Champ label="Famille">
          <select value={f.famille} onChange={(e) => setF({ ...f, famille: e.target.value })}>{refs.data?.famille_document.filter((x: any) => x.actif).map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.libelle}</option>)}</select>
        </Champ>
      </div>
      <Champ label="Ancienne référence (facultatif)" aide="Celle du client ou d’un ancien système : gardée comme référence externe."><input value={f.ancienne} onChange={(e) => setF({ ...f, ancienne: e.target.value })} /></Champ>
      <Champ label="Titre"><input required value={f.titre} onChange={(e) => setF({ ...f, titre: e.target.value })} /></Champ>
      <div className="grid3">
        <Champ label="Package">
          <select value={f.package_id} onChange={(e) => { setF({ ...f, package_id: e.target.value }); setComposants([]); }}>
            <option value="">Projet (commun)</option>{projet.data?.packages.map((p: any) => <option key={p.package_id} value={p.package_id}>{nomme(p.nom, p.code_package)}</option>)}
          </select>
        </Champ>
        <Champ label="Classification"><select value={f.classification} onChange={(e) => setF({ ...f, classification: e.target.value })}>{Object.entries(CLASSIFICATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Champ>
        <Champ label="Origine"><select value={f.origine} onChange={(e) => setF({ ...f, origine: e.target.value })}><option value="INTERNE">Orvaine</option><option value="CLIENT">Client</option><option value="EPC">EPC</option></select></Champ>
      </div>
      <div className="grid2">
        <Champ label="Indice de révision"><input required value={f.indice_revision} onChange={(e) => setF({ ...f, indice_revision: e.target.value })} /></Champ>
        <Champ label="Statut documentaire"><select value={f.statut_doc} onChange={(e) => setF({ ...f, statut_doc: e.target.value })}>{refs.data?.statut_documentaire.filter((x: any) => x.actif && x.code !== 'SUP').map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.libelle}</option>)}</select></Champ>
      </div>
      {liste.data && liste.data.length > 0 && (
        <Champ label="Composants décrits par ce document">
          <div className="chips">{liste.data.map((k) => (
            <label key={k.composant_id} className="chip checkline"><input type="checkbox" checked={composants.includes(k.composant_id)} onChange={(e) => setComposants(e.target.checked ? [...composants, k.composant_id] : composants.filter((x) => x !== k.composant_id))} />{k.tag ?? k.reference}</label>
          ))}</div>
        </Champ>
      )}
      <Champ label="Fichier (PDF, XLSX, XLS, DOCX, DWG · 50 Mo au plus)"><input className="fichier-input" type="file" required accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
      <ApercuLocal fichier={fichier} />
      <p className="tag" style={{ margin: 0 }}>Le fichier est vérifié par l’antivirus avant de pouvoir être ouvert.</p>
    </Dialogue>
  );
}

// 12 · Révision d'un document et validation en 3 étapes
export function FicheDocument() {
  const { id } = useParams();
  const d = useDonnees(`/interne/documents/${id}`);
  const coms = useDonnees<any[]>(`/interne/documents/${id}/commentaires`);
  const { session } = useSession();
  const navigate = useNavigate();
  const [revision, setRevision] = useState(false);
  const [figer, setFiger] = useState(false);
  const [abandon, setAbandon] = useState(false);
  const [editeur, setEditeur] = useState(false);
  // « Cette révision corrige » : commentaires déclarés corrigés (ou validés) par chaque révision
  const corrige = (rev: number) => (coms.data ?? []).filter((c: any) => c.revision_correction_id === rev);
  const [commentaire, setCommentaire] = useState('');
  const [lien, setLien] = useState('');
  const { occupe, executer } = useAction();
  // v1.30 · Arrivée depuis une alerte de commentaire (…#commentaires) : la page descend jusqu'aux commentaires une fois chargés
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#commentaires' && d.data && coms.data) document.getElementById('commentaires')?.scrollIntoView({ block: 'start' });
  }, [hash, id, !!d.data, !!coms.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Coque fil={<><Link to="/documents">Documents</Link> / {d.data ? nomme(d.data.document.titre, d.data.document.reference, 40) : '…'}</>}>
      <button className="back" onClick={() => navigate(-1)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Documents</button>
      <Charge d={d}>
        {(x: any) => {
          const doc = x.document;
          const rv = x.revisions.find((r: any) => r.en_vigueur) ?? x.revisions[0];
          const role = x.mon_role;
          const nonClos = (coms.data ?? []).filter((c: any) => !ferme(c.statut)).length;
          const faites = rv?.validations ?? [];
          const refusee = faites.some((v: any) => v.decision === 'REFUSE');
          const prochaine = (['AUTEUR', 'VERIFICATION', 'APPROBATION'] as const).find((e) => !faites.some((v: any) => v.etape === e));
          const dejaSigne = faites.some((v: any) => v.utilisateur_id === session?.compte.id);
          // v1.37 · N58 (remarques T3 et T4 d’Orvaine) : l'auteur est un ING ou le PM ; la vérification revient au responsable
          // technique du projet (un autre ING s'il est lui-même l'auteur) ; l'approbation revient au PM. La base décide, l'écran suit.
          const rtId = doc.responsable_technique_id == null ? null : Number(doc.responsable_technique_id);
          const rtAuteur = rtId != null && faites.some((v: any) => v.etape === 'AUTEUR' && Number(v.utilisateur_id) === rtId);
          const aMoi = prochaine === 'AUTEUR' ? role === 'ING' || role === 'PM'
            : prochaine === 'VERIFICATION' ? role === 'ING' && rtId != null && (rtId === session?.compte.id || rtAuteur)
            : role === 'PM';
          const peutSigner = rv && !refusee && prochaine && !dejaSigne && doc.origine !== 'FOURNISSEUR' && aMoi;
          const attenteRt = rv && !refusee && !rv.approuvee && prochaine === 'VERIFICATION' && rtId == null && doc.origine !== 'FOURNISSEUR';
          // E-182 : modifier Word et Excel dans Phoenix. La base décide (périmètre, droits, éditeur, une session par
          // document) ; l'écran ne propose l'action qu'à l'ING ou au PM, sur un Word ou Excel interne sain.
          const se = x.session_edition;
          const ingPm = role === 'ING' || role === 'PM';
          const modifiableEnLigne = !se && rv && ingPm && doc.origine !== 'FOURNISSEUR' && doc.statut_projet !== 'ARCHIVE'
            && rv.en_vigueur && rv.statut_antivirus === 'SAIN' && MIME_EDITABLES.includes(rv.type_mime);
          const ouvrirEdition = () => void executer(() => api('POST', `/interne/documents/${doc.document_id}/sessions-edition`), 'Modification en ligne ouverte : figez-la en nouvelle révision quand le fichier est prêt').then((r: any) => { if (r) { d.recharger(); if (!r.fichier_joint_au_figement) setEditeur(true); } });
          const valider = (decision: 'APPROUVE' | 'REFUSE') => prochaine && void executer(() => api('POST', `/interne/revisions/${rv.revision_id}/validations`, corpsVerifie<'/api/interne/revisions/{id}/validations', 'post'>({ etape: prochaine, decision, commentaire: commentaire || undefined })), decision === 'APPROUVE' ? `Étape ${ETAPE[prochaine!].toLowerCase()} enregistrée` : 'Modification demandée : une nouvelle révision est attendue').then((r) => { if (r) { setCommentaire(''); d.recharger(); } });
          return (
            <>
              <Titre titre={nomme(doc.titre, doc.reference)} sous={`Famille ${doc.famille} · ${doc.code_package ? `package ${nomme(doc.package_nom, doc.code_package)}` : 'commun au projet'} · classification ${CLASSIFICATION[doc.classification]} · ${pluriel(x.composants.length, 'composant(s) lié(s)')}${doc.fournisseur ? ` · déposé par ${doc.fournisseur}` : ''}`}
                actions={<>{rv && <Telecharger chemin={`/interne/revisions/${rv.revision_id}/fichier`} statut={rv.statut_antivirus} nom={rv.nom_origine} mime={rv.type_mime} />}{modifiableEnLigne && <Btn occupe={occupe} onClick={ouvrirEdition}><IconPencil size={16} stroke={1.6} aria-hidden />Modifier en ligne</Btn>}{role !== 'SAV' && doc.statut_projet !== 'ARCHIVE' && !se && <Btn onClick={() => setRevision(true)}>+ Nouvelle révision</Btn>}</>} />
              {se && (
                <div className="notice edition-en-cours" role="status">
                  <div className="flex" style={{ justifyContent: 'space-between' }}>
                    <span>
                      <b>{traduire('En cours de modification par {nom}', { nom: se.ouverte_par_nom })}</b>
                      {' · '}{traduire('depuis le {quand}', { quand: dateHeure(se.ouverte_le) })} · {EDITEUR[se.editeur] ?? se.editeur} · {traduire('à partir de la révision {indice}', { indice: se.indice_source })}
                    </span>
                    {ingPm && (
                      <span className="flex">
                        <Btn k="danger" onClick={() => setAbandon(true)}>Abandonner</Btn>
                        {!simulee(se) && <Btn onClick={() => setEditeur(true)}><IconPencil size={16} stroke={1.6} aria-hidden />Ouvrir l’éditeur</Btn>}
                        <Btn k="primary" onClick={() => setFiger(true)}>Figer en nouvelle révision</Btn>
                      </span>
                    )}
                  </div>
                  <small className="tag" style={{ display: 'block', marginTop: 4 }}>
                    {simulee(se) ? 'Mode simulation : l’éditeur en ligne n’est pas encore branché. Téléchargez la révision en vigueur, modifiez-la, puis joignez-la en figeant.' : 'Plusieurs personnes peuvent ouvrir l’éditeur en même temps : elles modifient le même document. Tant que la session est ouverte, aucune autre révision n’est déposée et la classification ne change pas.'}
                  </small>
                </div>
              )}
              <div className="detailgrid">
                <div>
                  {rv && (
                    <Panel titre={`Révision ${rv.indice_revision}${rv.en_vigueur ? ' · en vigueur' : ''}`} droite={<Badge c="blue">{rv.statut_doc} · {rv.statut_doc_libelle}</Badge>}>
                      <div className="pad values">
                        <div><label>Fichier</label><b>{rv.nom_origine}</b></div>
                        {/* 20/11 : empreinte et adresse de stockage rangées dans la fiche d'analyse ; ici, le compteur des commentaires */}
                        <div><label>Commentaires</label>{coms.data ? <><b><a href="#commentaires">{nonClos} non clos</a></b><small className="tag" style={{ display: 'block', marginTop: 4 }}>{coms.data.length} au total</small></> : <b>…</b>}</div>
                        <div><label>Antivirus</label><BadgeFichier statut={rv.statut_antivirus} motif={rv.motif_rejet} /> <FicheAnalyse f={rv} /><small className="tag" style={{ display: 'block', marginTop: 4 }}>{rv.moteur_antivirus ?? ''}</small></div>
                        <div><label>Déposée par</label><b>{rv.deposee_par_nom}</b></div>
                        <div><label>Déposée le</label><b>{date(rv.deposee_le)}</b></div>
                        {corrige(rv.revision_id).length > 0 && <div><label>Cette révision corrige</label><b>{corrige(rv.revision_id).map((c: any) => `#${c.commentaire_id} (${ancre(c)})`).join(', ')}</b></div>}
                      </div>
                    </Panel>
                  )}
                  <div id="commentaires"><Commentaires doc={doc} revisions={x.revisions} role={role} liste={coms} rechargerDocument={d.recharger} /></div>
                  {doc.origine === 'FOURNISSEUR' ? (
                    <Panel titre="Document final du fournisseur" droite={<BadgeTable t={STATUT_DOC} v={doc.statut_validation} />}>
                      <div className="pad">{doc.statut_validation === 'A_VERIFIER' ? <p>À vérifier par l’ingénieur : <Link to="/documents/finaux">documents finaux</Link>.</p> : <p>{doc.statut_validation === 'VALIDE' ? 'Validé' : `Refusé : ${doc.motif_refus}`} par {doc.valide_par_nom} le {date(doc.valide_le)}.</p>}</div>
                    </Panel>
                  ) : rv && (
                    <Panel titre="Validation (cartouche Orvaine)" droite={<Badge c={rv.approuvee ? 'green' : refusee ? 'red' : 'amber'}>{faites.filter((v: any) => v.decision === 'APPROUVE').length} / 3</Badge>}>
                      {/* 22/11 (captures d'Axel) : circuit dessiné ; l'ordre et la règle des trois personnes sont dans la base */}
                      <Circuit titre="Trois personnes distinctes, dans cet ordre" libelleRefus="Modification demandée" etapes={(['AUTEUR', 'VERIFICATION', 'APPROBATION'] as const).map((e) => {
                        const v = faites.find((z: any) => z.etape === e);
                        return {
                          titre: ETAPE[e], role: e === 'AUTEUR' ? 'ING ou PM' : e === 'VERIFICATION' ? (doc.responsable_technique_nom ? traduire('Responsable technique : {nom}', { nom: doc.responsable_technique_nom }) : 'Responsable technique (à désigner)') : 'PM',
                          etat: v?.decision === 'REFUSE' ? 'refuse' : v ? 'fait' : e === prochaine && !refusee ? 'encours' : 'avenir',
                          qui: v?.par, quand: v ? dateHeure(v.le) : undefined, note: v?.commentaire ? `« ${v.commentaire} »` : undefined,
                        };
                      })} />
                      {refusee && <div className="pad-sm"><Notice k="err">Modification demandée : déposer une nouvelle révision.</Notice></div>}
                      {attenteRt && <div className="pad-sm"><Notice>Aucun responsable technique désigné sur ce projet : le PM le désigne dans l’équipe du projet (Gérer l’équipe), puis il vérifie cette révision.</Notice></div>}
                      {peutSigner && (
                        <div className="pad" style={{ borderTop: '1px solid var(--line)', display: 'grid', gap: 12 }}>
                          <Champ label="Commentaire (obligatoire pour demander une modification)" aide="Une demande de modification arrête cette révision : l’auteur dépose une nouvelle révision. Elle est comptée dans l’indicateur de qualité du projet."><textarea rows={3} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} /></Champ>
                          <div className="flex" style={{ justifyContent: 'flex-end' }}>
                            <Btn k="danger" occupe={occupe} disabled={!commentaire.trim()} onClick={() => valider('REFUSE')}>Demander une modification</Btn>
                            <Btn k="primary" occupe={occupe} onClick={() => valider('APPROUVE')}>{prochaine === 'AUTEUR' ? 'Signer comme auteur' : prochaine === 'VERIFICATION' ? 'Valider la vérification' : `Approuver la révision ${rv.indice_revision}`}</Btn>
                          </div>
                        </div>
                      )}
                      {!peutSigner && !rv.approuvee && !refusee && dejaSigne && <div className="pad-sm tag">Vous avez déjà signé une étape : les trois étapes sont faites par trois personnes distinctes.</div>}
                    </Panel>
                  )}
                </div>
                <div>
                  <Panel titre="Historique des révisions">
                    <Table entetes={['Rév.', 'Statut', 'Corrige', 'Date', '']} lignes={x.revisions} cle={(r: any) => r.revision_id}
                      rendu={(r: any) => [r.indice_revision, r.en_vigueur ? <Badge c="green">En vigueur</Badge> : <Badge>Remplacée</Badge>,
                        corrige(r.revision_id).map((c: any) => `#${c.commentaire_id}`).join(', ') || '—', date(r.deposee_le), <Telecharger chemin={`/interne/revisions/${r.revision_id}/fichier`} statut={r.statut_antivirus} nom={r.nom_origine} mime={r.type_mime} />]} />
                  </Panel>
                  <Panel titre="Composants liés"><Table entetes={['Référence', 'Tag client', 'Désignation']} lignes={x.composants} vide="Aucun." surClic={(k: any) => navigate(`/composants/${k.composant_id}`)} rendu={(k: any) => [k.reference, k.tag ?? '—', k.designation]} /></Panel>
                  <Panel titre="Autres références">
                    <Table entetes={['Référence', 'Type']} lignes={x.references} vide="Aucune." rendu={(r: any) => [r.valeur, r.type_reference.toLowerCase()]} />
                    {role !== 'SAV' && (
                      <form className="pad-sm flex" onSubmit={(e) => { e.preventDefault(); void executer(() => api('POST', `/interne/documents/${doc.document_id}/references`, corpsVerifie<'/api/interne/documents/{id}/references', 'post'>({ valeur: lien, type_reference: 'HISTORIQUE' })), 'Référence ajoutée').then((r) => { if (r) { setLien(''); d.recharger(); } }); }}>
                        <input className="cell wide" style={{ flex: 1 }} aria-label="Nouvelle référence historique" placeholder="Ancienne référence ou nom de fichier" value={lien} onChange={(e) => setLien(e.target.value)} />
                        <button className="btn small" type="submit" disabled={!lien.trim() || occupe}>Ajouter</button>
                      </form>
                    )}
                  </Panel>
                </div>
              </div>
              {revision && <NouvelleRevision documentId={doc.document_id} surFermer={() => setRevision(false)} surCree={() => { setRevision(false); d.recharger(); coms.recharger(); }} />}
              {editeur && se && <EditeurEnLigne sessionId={se.session_id} titre={nomme(doc.titre, doc.reference)} surFermer={() => setEditeur(false)} surFiger={ingPm ? () => { setEditeur(false); setFiger(true); } : undefined} />}
              {figer && se && <FigerSession se={se} mime={rv?.type_mime} surFermer={() => setFiger(false)} surFait={() => { setFiger(false); d.recharger(); }} />}
              {abandon && se && <AbandonSession se={se} moi={session?.compte.id} surFermer={() => setAbandon(false)} surFait={() => { setAbandon(false); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}

// Base v1.28 · R-08 étape 2 · E-155 : commentaires sur le document, liés aux révisions. La base décide des droits et des
// transitions ; l'écran ne montre que les actions qui ont un sens pour le compte, la base refuse le reste avec son motif.
const ferme = (s: string) => s === 'VALIDE' || s === 'CLOS_SANS_SUITE';
// Base v1.31 · N49 option A, E-158 : un commentaire est interne (Orvaine seulement) ou ouvert à un fournisseur, qui le lit
// avec ses réponses dans son portail ; jamais ses concurrents. La visibilité est fixée à l'ouverture, par la base.
const Visibilite = ({ c }: { c: any }) => c.visibilite === 'FOURNISSEUR'
  ? <Badge c="blue">Avec {c.fournisseur_nom ?? 'le fournisseur'}</Badge>
  : <Badge>Orvaine seulement</Badge>;
// N61 : une révision dont la note dit « Corrige le(s) commentaire(s) n° … » est proposée pour déclarer la correction
const cite = (r: any, id: number) => {
  const m = /Corrige (?:le commentaire|les commentaires) n° ([\d, ]+)/.exec(r.commentaire ?? '');
  return !!m && m[1].split(',').map((x) => Number(x.trim())).includes(Number(id));
};
const ancre = (c: any) => [`rév. ${c.indice_commente}`, c.page ? `p. ${c.page}` : '', c.section ?? ''].filter(Boolean).join(' · ');

function Commentaires({ doc, revisions, role, liste, rechargerDocument }: { doc: any; revisions: any[]; role: string; liste: { data: any[] | null; recharger: () => void }; rechargerDocument: () => void }) {
  const { session } = useSession();
  const moi = session?.compte.id;
  const [filtre, setFiltre] = useState<'ouverts' | 'tous'>('ouverts');
  const [qui, setQui] = useState<'tous' | 'INTERNE' | 'FOURNISSEUR'>('tous');
  const vigueur = revisions.find((r: any) => r.en_vigueur) ?? revisions[0];
  const vide = { revision_id: '', page: '', section: '', texte: '', fournisseur_id: '' };
  const [nouveau, setNouveau] = useState(vide);
  const { occupe, executer } = useAction();
  const tous = liste.data ?? [];
  const ouverts = tous.filter((c) => !ferme(c.statut));
  const vus = (filtre === 'ouverts' ? ouverts : tous).filter((c) => qui === 'tous' || c.visibilite === qui);
  const avecFournisseur = tous.some((c) => c.visibilite === 'FOURNISSEUR');
  const ecrit = (role === 'ING' || role === 'PM' || role === 'SAV') && doc.statut_projet !== 'ARCHIVE' && doc.statut_projet !== 'ANNULE';
  const pilote = (role === 'ING' || role === 'PM') && ecrit;
  const revisionChoisie = Number(nouveau.revision_id || vigueur?.revision_id) || null;
  // Fournisseurs qui voient la révision choisie (dossier publié de leur consultation, document de leur commande) : la base
  // les propose ; un fil avec un fournisseur est tenu par l'ING et le PM, le SAV garde les commentaires internes
  const fournisseurs = useDonnees<any[]>(pilote && revisionChoisie ? `/interne/revisions/${revisionChoisie}/fournisseurs` : null);
  const pourFournisseur = !!nouveau.fournisseur_id;
  const ouvrir = () => void executer(() => api('POST', `/interne/documents/${doc.document_id}/commentaires`, {
    revision_id: Number(nouveau.revision_id || vigueur?.revision_id), texte: nouveau.texte,
    ...(nouveau.page ? { page: Number(nouveau.page) } : {}), ...(nouveau.section.trim() ? { section: nouveau.section.trim() } : {}),
    ...(pourFournisseur ? { visibilite: 'FOURNISSEUR', fournisseur_id: Number(nouveau.fournisseur_id) } : {}),
  }), pourFournisseur ? 'Commentaire ouvert : le fournisseur le lit dans son portail' : 'Commentaire ouvert').then((r) => { if (r) { setNouveau(vide); setFiltre('ouverts'); liste.recharger(); } });
  return (
    <Panel titre="Commentaires" droite={<Badge c={ouverts.length ? 'amber' : 'green'}>{ouverts.length} non clos</Badge>}>
      <div className="flex" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Onglets items={[['ouverts', `Non clos (${ouverts.length})`], ['tous', `Tous (${tous.length})`]]} actif={filtre} surChoix={setFiltre} />
        {avecFournisseur && (
          <select className="cell" style={{ width: 'auto' }} aria-label="Visibilité des commentaires montrés" value={qui} onChange={(e) => setQui(e.target.value as typeof qui)}>
            <option value="tous">Tous les commentaires</option>
            <option value="INTERNE">Orvaine seulement</option>
            <option value="FOURNISSEUR">Avec un fournisseur</option>
          </select>
        )}
      </div>
      {vus.length === 0 && <div className="pad-sm tag">{filtre === 'ouverts' ? 'Aucun commentaire en cours sur ce document.' : 'Aucun commentaire.'}</div>}
      {vus.map((c) => <Commentaire key={c.commentaire_id} c={c} doc={doc} ouverts={ouverts} revisions={revisions} moi={moi} ecrit={ecrit} pilote={pilote} recharger={() => { liste.recharger(); rechargerDocument(); }} />)}
      {ecrit && revisions.length > 0 && (
        <form className="pad commentaire-nouveau" onSubmit={(e) => { e.preventDefault(); ouvrir(); }}>
          <h3>Nouveau commentaire</h3>
          <div className="grid3">
            <Champ label="Révision commentée">
              <select value={nouveau.revision_id || String(vigueur?.revision_id ?? '')} onChange={(e) => setNouveau({ ...nouveau, revision_id: e.target.value, fournisseur_id: '' })}>
                {revisions.map((r: any) => <option key={r.revision_id} value={r.revision_id}>{r.indice_revision}{r.en_vigueur ? ' (en vigueur)' : ''}</option>)}
              </select>
            </Champ>
            <Champ label="Page (facultatif)"><input type="number" min={1} inputMode="numeric" value={nouveau.page} onChange={(e) => setNouveau({ ...nouveau, page: e.target.value })} /></Champ>
            <Champ label="Section (facultatif)" aide="Tableau, paragraphe, feuille ou cellule."><input maxLength={200} value={nouveau.section} onChange={(e) => setNouveau({ ...nouveau, section: e.target.value })} /></Champ>
          </div>
          {pilote && (fournisseurs.data?.length ?? 0) > 0 && (
            <Champ label="Visible par" aide="Choisi à l’ouverture, il ne change plus. Un fournisseur ne lit jamais les commentaires internes, ni ceux d’un concurrent.">
              <select value={nouveau.fournisseur_id} onChange={(e) => setNouveau({ ...nouveau, fournisseur_id: e.target.value })}>
                <option value="">Orvaine seulement</option>
                {fournisseurs.data!.map((f: any) => <option key={f.fournisseur_id} value={f.fournisseur_id}>Orvaine et {f.nom}</option>)}
              </select>
            </Champ>
          )}
          {pourFournisseur && <Notice>Ce commentaire et ses réponses seront lus par le fournisseur dans son portail. N’y écrivez rien d’interne (prix, notes, autres fournisseurs).</Notice>}
          <Champ label="Commentaire"><textarea rows={3} required maxLength={4000} value={nouveau.texte} onChange={(e) => setNouveau({ ...nouveau, texte: e.target.value })} /></Champ>
          <div className="flex" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={occupe || !nouveau.texte.trim()}>{occupe && <span className="spin" />}{pourFournisseur ? 'Ouvrir et envoyer au fournisseur' : 'Ouvrir le commentaire'}</button></div>
        </form>
      )}
    </Panel>
  );
}

function Commentaire({ c, doc, ouverts, revisions, moi, ecrit, pilote, recharger }: { c: any; doc: any; ouverts: any[]; revisions: any[]; moi?: number; ecrit: boolean; pilote: boolean; recharger: () => void }) {
  const [reponse, setReponse] = useState('');
  const [correction, setCorrection] = useState(() => String(revisions.find((r: any) => r.revision_id > c.revision_id && cite(r, c.commentaire_id))?.revision_id ?? ''));
  const [motif, setMotif] = useState<{ action: 'cloture' | 'reouverture'; texte: string } | null>(null);
  const [depot, setDepot] = useState(false);
  const { occupe, executer } = useAction();
  // Décision d'Axel du 27/11 : la révision corrigée se dépose depuis le commentaire (pas sur un document du fournisseur,
  // dont il dépose lui-même les révisions)
  const deposable = doc.origine !== 'FOURNISSEUR';
  // Une correction vient d'une révision déposée après la révision commentée (la base le vérifie aussi)
  const posterieures = revisions.filter((r: any) => r.revision_id > c.revision_id);
  const agir = (chemin: string, corps: unknown, message: string) => void executer(() => api('POST', `/interne/commentaires/${c.commentaire_id}/${chemin}`, corps), message)
    .then((r) => { if (r) { setReponse(''); setCorrection(''); setMotif(null); recharger(); } });
  const auteurCorrection = c.corrige_par === moi;
  const fournisseur = c.visibilite === 'FOURNISSEUR';
  // Fil avec un fournisseur : tenu par l'ING et le PM (la base refuse la réponse du SAV)
  const repond = ecrit && (!fournisseur || pilote);
  return (
    <div className="commentaire">
      <div className="flex commentaire-tete">
        <BadgeTable t={STATUT_COMMENTAIRE} v={c.statut} />
        <span className="mono tag">#{c.commentaire_id} · {ancre(c)}</span>
        <Visibilite c={c} />
        {c.a_verifier && <Badge c="amber">À vérifier sur la révision {c.indice_en_vigueur}</Badge>}
        <span className="tag commentaire-auteur">{c.ouvert_par_nom} · {dateHeure(c.ouvert_le)}</span>
      </div>
      <p className="commentaire-texte">{c.texte}</p>
      {(c.corrige_par || c.clos_par) && (
        <div className="commentaire-trace tag">
          {c.corrige_par && <div>Corrigé par {c.corrige_par_nom} le {dateHeure(c.corrige_le)}, révision {c.indice_correction}</div>}
          {c.valide_par && <div>Correction validée par {c.valide_par_nom} le {dateHeure(c.valide_le)} : commentaire clos</div>}
          {c.clos_par && <div>Clos sans suite par {c.clos_par_nom} le {dateHeure(c.clos_le)} : {c.motif_cloture}</div>}
        </div>
      )}
      {c.reponses.length > 0 && (
        <ul className="commentaire-fil">
          {c.reponses.map((r: any) => <li key={r.reponse_id}><b>{r.auteur}</b>{r.auteur_fournisseur && <> <Badge c="blue">Fournisseur</Badge></>} <span className="tag">· {dateHeure(r.envoye_le)}</span><br />{r.texte}</li>)}
        </ul>
      )}
      {ecrit && !ferme(c.statut) && (
        <div className="commentaire-actions">
          {repond && (
            <form className="flex" onSubmit={(e) => { e.preventDefault(); agir('reponses', { texte: reponse }, fournisseur ? 'Réponse envoyée au fournisseur' : 'Réponse ajoutée'); }}>
              <input className="cell wide" style={{ flex: 1 }} aria-label={`Répondre au commentaire ${c.commentaire_id}`} placeholder={fournisseur ? 'Répondre (lu par le fournisseur)' : 'Répondre (clarification, précision)'} maxLength={4000} value={reponse} onChange={(e) => setReponse(e.target.value)} />
              <button className="btn small" type="submit" disabled={occupe || !reponse.trim()}>Répondre</button>
            </form>
          )}
          {pilote && (c.statut === 'OUVERT' || c.statut === 'REPONDU') && (
            <div className="flex">
              {posterieures.length > 0 ? (
                <>
                  <select className="cell" style={{ width: 'auto' }} aria-label="Révision qui corrige" value={correction} onChange={(e) => setCorrection(e.target.value)}>
                    <option value="">Corrigé par la révision…</option>
                    {posterieures.map((r: any) => <option key={r.revision_id} value={r.revision_id}>{r.indice_revision}{cite(r, c.commentaire_id) ? ' (sa note cite ce commentaire)' : ''}</option>)}
                  </select>
                  <Btn k="small" occupe={occupe} disabled={!correction} onClick={() => agir('correction', { revision_id: Number(correction) }, 'Commentaire déclaré corrigé : à valider par une autre personne')}>Déclarer corrigé</Btn>
                </>
              ) : !deposable && <span className="tag">Le fournisseur dépose la révision corrigée depuis son portail ; déclarez ensuite la correction.</span>}
              {deposable && <Btn k="small primary" onClick={() => setDepot(true)}>Déposer la révision corrigée</Btn>}
              <Btn k="small" onClick={() => setMotif({ action: 'cloture', texte: '' })}>Clore sans suite</Btn>
            </div>
          )}
          {pilote && c.statut === 'CORRIGE' && (
            <div className="flex">
              <Btn k="small primary" occupe={occupe} disabled={auteurCorrection} title={auteurCorrection ? 'Quatre yeux : une autre personne valide la correction' : undefined}
                onClick={() => agir('validation', undefined, 'Correction validée : commentaire clos')}>Valider la correction</Btn>
              <Btn k="small danger" onClick={() => setMotif({ action: 'reouverture', texte: '' })}>Refuser la correction</Btn>
              {auteurCorrection && <span className="tag">Vous avez déclaré la correction : une autre personne la valide.</span>}
            </div>
          )}
          {motif && (
            <form className="flex" onSubmit={(e) => { e.preventDefault(); agir(motif.action, { motif: motif.texte }, motif.action === 'cloture' ? 'Commentaire clos sans suite' : 'Correction refusée : commentaire rouvert'); }}>
              <input className="cell wide" style={{ flex: 1 }} autoFocus aria-label="Motif" maxLength={500} placeholder={motif.action === 'cloture' ? 'Motif de la clôture sans suite (5 caractères au moins, jamais montré au fournisseur)' : fournisseur ? 'Pourquoi la correction ne convient pas (écrit dans le fil, lu par le fournisseur)' : 'Pourquoi la correction ne convient pas'} value={motif.texte} onChange={(e) => setMotif({ ...motif, texte: e.target.value })} />
              <Btn k="small" onClick={() => setMotif(null)}>Annuler</Btn>
              <button className={`btn small ${motif.action === 'reouverture' ? 'danger' : ''}`} type="submit" disabled={occupe || motif.texte.trim().length < 5}>{motif.action === 'cloture' ? 'Clore' : 'Refuser'}</button>
            </form>
          )}
        </div>
      )}
      {depot && <RevisionCorrigee c={c} autres={ouverts.filter((o: any) => o.commentaire_id !== c.commentaire_id && (o.statut === 'OUVERT' || o.statut === 'REPONDU'))}
        surFermer={() => setDepot(false)} surFait={() => { setDepot(false); recharger(); }} />}
    </div>
  );
}

// Décision d'Axel du 27/11 : une seule action dépose la révision corrigée et déclare corrigés ce commentaire et les autres
// cochés ; la note de la révision les cite ; une autre personne valide ensuite chaque correction (quatre yeux, par la base).
function RevisionCorrigee({ c, autres, surFermer, surFait }: { c: any; autres: any[]; surFermer: () => void; surFait: () => void }) {
  const refs = useDonnees<any>('/interne/referentiels');
  const [f, setF] = useState({ indice_revision: '', statut_doc: 'IFE', commentaire: '' });
  const [coches, setCoches] = useState<number[]>([]);
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  const ids = [c.commentaire_id, ...coches];
  const note = `Corrige ${ids.length > 1 ? 'les commentaires' : 'le commentaire'} n° ${ids.join(', ')}${f.commentaire.trim() ? ` : ${f.commentaire.trim()}` : ''}`;
  const envoyer = () => void executer(() => api('POST', `/interne/commentaires/${c.commentaire_id}/revision-corrigee`,
    formulaire({ ...f, autres_commentaires: coches.join(',') }, fichier)), ids.length > 1 ? `Révision déposée : ${ids.length} commentaires déclarés corrigés, à valider par une autre personne` : 'Révision déposée : commentaire déclaré corrigé, à valider par une autre personne')
    .then((r) => r && surFait());
  return (
    <Dialogue titre={`Révision corrigée · commentaire n° ${c.commentaire_id}`} surFermer={surFermer} onSubmit={envoyer}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !fichier || !f.indice_revision.trim()}>{occupe && <span className="spin" />}Déposer et déclarer corrigé</button></>}>
      <p className="tag" style={{ marginTop: 0 }}>Le fichier modifié hors de Phoenix devient la révision en vigueur ; le commentaire passe à « corrigé », puis une autre personne valide la correction.</p>
      <div className="grid2">
        <Champ label="Indice de révision"><input required value={f.indice_revision} onChange={(e) => setF({ ...f, indice_revision: e.target.value })} /></Champ>
        <Champ label="Statut documentaire"><select value={f.statut_doc} onChange={(e) => setF({ ...f, statut_doc: e.target.value })}>{refs.data?.statut_documentaire.filter((x: any) => x.actif && x.code !== 'SUP').map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.libelle}</option>)}</select></Champ>
      </div>
      {autres.length > 0 && (
        <Champ label="Autres commentaires corrigés par cette révision (facultatif)">
          <div style={{ display: 'grid', gap: 4 }}>
            {autres.map((o: any) => (
              <label key={o.commentaire_id} className="chip checkline">
                <input type="checkbox" checked={coches.includes(o.commentaire_id)} onChange={(e) => setCoches(e.target.checked ? [...coches, o.commentaire_id] : coches.filter((x) => x !== o.commentaire_id))} />
                n° {o.commentaire_id} · {o.texte.length > 70 ? `${o.texte.slice(0, 69)}…` : o.texte}
              </label>
            ))}
          </div>
        </Champ>
      )}
      <Champ label="Complément à la note (facultatif)"><input maxLength={800} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ>
      <p className="tag" style={{ margin: 0 }}>Note de la révision : « {note} »</p>
      <Champ label="Fichier"><input className="fichier-input" type="file" required accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
      <ApercuLocal fichier={fichier} />
    </Dialogue>
  );
}

// E-182 : édition en ligne. Éditeur choisi par la base selon la classification ; en simulation (étape 2), pas d'éditeur
// branché : le fichier modifié est joint en figeant et suit le dépôt habituel (empreinte, quarantaine, antivirus).
const MIME_EDITABLES = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const EDITEUR: Record<string, string> = { INTEGRE: 'Éditeur intégré de Phoenix (OnlyOffice)' };
const simulee = (se: any) => String(se.reference_externe ?? '').startsWith('simulation:');

function FigerSession({ se, mime, surFermer, surFait }: { se: any; mime?: string; surFermer: () => void; surFait: () => void }) {
  const refs = useDonnees<any>('/interne/referentiels');
  const [f, setF] = useState({ indice_revision: '', statut_doc: 'IFE', commentaire: '' });
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  const joindre = simulee(se);
  const envoyer = () => void executer(() => api('POST', `/interne/sessions-edition/${se.session_id}/figer`, formulaire(f, joindre ? fichier : null)),
    'Session figée : la nouvelle révision est en vigueur et repart pour la validation en 3 étapes').then((r) => r && surFait());
  return (
    <Dialogue titre="Figer en nouvelle révision" surFermer={surFermer} onSubmit={envoyer}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !f.indice_revision.trim() || (joindre && !fichier)}>{occupe && <span className="spin" />}Figer</button></>}>
      <p className="tag" style={{ marginTop: 0 }}>La version modifiée devient la révision en vigueur ; la révision {se.indice_source} est conservée. {joindre ? 'Phoenix fait foi.' : 'Phoenix reprend le dernier état du document dans l’éditeur, puis ferme la session de l’éditeur : Phoenix fait foi.'}</p>
      <div className="grid2">
        <Champ label="Indice de révision"><input required value={f.indice_revision} onChange={(e) => setF({ ...f, indice_revision: e.target.value })} /></Champ>
        <Champ label="Statut documentaire"><select value={f.statut_doc} onChange={(e) => setF({ ...f, statut_doc: e.target.value })}>{refs.data?.statut_documentaire.filter((x: any) => x.actif && x.code !== 'SUP').map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.libelle}</option>)}</select></Champ>
      </div>
      <Champ label="Complément à la note (facultatif)" aide={`Note de la révision : « Modifiée en ligne (session n° ${se.session_id})${f.commentaire.trim() ? ` : ${f.commentaire.trim()}` : ''} »`}><input maxLength={800} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ>
      {joindre && (
        <Champ label="Fichier modifié" aide="Mode simulation : même format que la révision de départ, contenu modifié.">
          <input className="fichier-input" type="file" required accept={mime === MIME_EDITABLES[1] ? '.xlsx' : '.docx'} onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
        </Champ>
      )}
    </Dialogue>
  );
}

function AbandonSession({ se, moi, surFermer, surFait }: { se: any; moi?: number; surFermer: () => void; surFait: () => void }) {
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  const autre = Number(se.ouverte_par) !== Number(moi);
  const envoyer = () => void executer(() => api('POST', `/interne/sessions-edition/${se.session_id}/abandon`, corpsVerifie<'/api/interne/sessions-edition/{id}/abandon', 'post'>({ motif: motif.trim() || undefined })),
    'Session abandonnée : rien n’a été déposé').then((r) => r && surFait());
  return (
    <Dialogue titre="Abandonner la modification en ligne" surFermer={surFermer} onSubmit={envoyer}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn danger" type="submit" disabled={occupe || (autre && motif.trim().length < 5)}>{occupe && <span className="spin" />}Abandonner</button></>}>
      <p className="tag" style={{ marginTop: 0 }}>Les modifications de la session sont perdues ; la révision {se.indice_source} reste en vigueur.</p>
      <Champ label={autre ? 'Motif (obligatoire : la session a été ouverte par une autre personne)' : 'Motif (facultatif)'}>
        <textarea rows={3} maxLength={500} required={autre} value={motif} onChange={(e) => setMotif(e.target.value)} />
      </Champ>
    </Dialogue>
  );
}

function NouvelleRevision({ documentId, surFermer, surCree }: { documentId: number; surFermer: () => void; surCree: () => void }) {
  const refs = useDonnees<any>('/interne/referentiels');
  const [f, setF] = useState({ indice_revision: '', statut_doc: 'IFE', commentaire: '' });
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Nouvelle révision" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/documents/${documentId}/revisions`, formulaire(f, fichier)), 'Révision déposée : elle devient la révision en vigueur').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !fichier}>{occupe && <span className="spin" />}Déposer</button></>}>
      <div className="grid2">
        <Champ label="Indice de révision"><input required value={f.indice_revision} onChange={(e) => setF({ ...f, indice_revision: e.target.value })} /></Champ>
        <Champ label="Statut documentaire"><select value={f.statut_doc} onChange={(e) => setF({ ...f, statut_doc: e.target.value })}>{refs.data?.statut_documentaire.filter((x: any) => x.actif && x.code !== 'SUP').map((x: any) => <option key={x.code} value={x.code}>{x.code} · {x.libelle}</option>)}</select></Champ>
      </div>
      <Champ label="Commentaire"><textarea rows={2} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ>
      <Champ label="Fichier"><input className="fichier-input" type="file" required accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
      <ApercuLocal fichier={fichier} />
      <p className="tag" style={{ margin: 0 }}>Les révisions précédentes sont conservées ; la nouvelle repart pour une validation en 3 étapes.</p>
    </Dialogue>
  );
}

// 26 · Documents finaux à vérifier (ingénieur)
export function DocumentsFinaux() {
  const [params, setParams] = useSearchParams();
  const { roleSur, session } = useSession();
  const projet = params.get('projet') ?? projetMemorise(session?.affectations ?? []);
  const d = useDonnees<any[]>(projet ? `/interne/projets/${projet}/documents?origine=FOURNISSEUR` : null);
  const [refus, setRefus] = useState<any>(null);
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  const ing = ['ING', 'PM'].includes(roleSur(Number(projet)) ?? ''); // v1.25 : le PM valide aussi
  const verifier = (doc: any, decision: 'VALIDE' | 'REFUSE') =>
    void executer(() => api('POST', `/interne/documents/${doc.document_id}/verification`, corpsVerifie<'/api/interne/documents/{id}/verification', 'post'>({ decision, motif: decision === 'REFUSE' ? motif : undefined })), decision === 'VALIDE' ? 'Document validé : visible du SAV' : 'Document refusé : motif envoyé dans le canal privé du fournisseur')
      .then((r) => { if (r) { setRefus(null); setMotif(''); d.recharger(); } });
  const aVerifier = d.data?.filter((x) => x.statut_validation === 'A_VERIFIER').length ?? 0;
  return (
    <Coque fil={<><Link to="/documents">Documents</Link> / Documents finaux</>}>
      <Titre titre="Documents finaux" sous="Déposés par le fournisseur après la commande. Invisibles du SAV tant qu’ils ne sont pas validés." />
      <SelecteurProjet valeur={projet} surChoix={(v) => setParams({ projet: v })} />
      <Panel titre="Documents des fournisseurs" droite={<Badge c={aVerifier ? 'amber' : 'green'}>{aVerifier} à vérifier</Badge>}>
        <Charge d={d}>
          {(lignes) => (
            <Table entetes={['Document', 'Famille', 'Fichier', 'Fournisseur', 'Statut', '']} lignes={lignes} cle={(x) => x.document_id} vide="Aucun document final déposé."
              rendu={(x) => [
                <Link to={`/documents/${x.document_id}`}><St t={x.titre} s={x.reference} /></Link>, x.famille, <BadgeFichier statut={x.statut_antivirus} motif={x.motif_rejet} />, x.fournisseur ?? '—', <BadgeTable t={STATUT_DOC} v={x.statut_validation} />,
                x.statut_validation === 'A_VERIFIER' && ing ? (
                  <div className="flex">
                    <Telecharger chemin={`/interne/revisions/${x.revision_id}/fichier`} statut={x.statut_antivirus} libelle="Ouvrir" />
                    <Btn k="danger small" onClick={() => setRefus(x)}>Refuser</Btn>
                    <Btn k="primary small" occupe={occupe} disabled={x.statut_antivirus !== 'SAIN'} title={x.statut_antivirus !== 'SAIN' ? 'Fichier non encore déclaré sain' : undefined} onClick={() => verifier(x, 'VALIDE')}>Valider</Btn>
                  </div>
                ) : '',
              ]} />
          )}
        </Charge>
      </Panel>
      <Notice>Un refus exige un motif, transmis au fournisseur dans son canal privé. Pour le SAV, un document validé apparaît sur la fiche de chaque composant lié.</Notice>
      {refus && (
        <Dialogue titre={`Refuser ${nomme(refus.titre, refus.reference)}`} surFermer={() => setRefus(null)} onSubmit={() => verifier(refus, 'REFUSE')} actions={<><Btn onClick={() => setRefus(null)}>Annuler</Btn><button type="submit" className="btn danger" disabled={occupe || !motif.trim()}>Refuser</button></>}>
          <Champ label="Motif (envoyé au fournisseur)"><textarea required rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
        </Dialogue>
      )}
    </Coque>
  );
}
