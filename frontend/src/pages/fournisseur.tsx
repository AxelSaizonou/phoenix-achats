import { useEffect, useState } from 'react';
import { IconArrowLeft, IconClock, IconExternalLink, IconX } from '@tabler/icons-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, formulaire } from '../api';
import { Coque } from '../coque';
import { date, dateHeure, echeance, montant, nomme, PHASE_PIECE, STATUT_COMMENTAIRE, STATUT_DOC, STATUT_INVITATION, STATUT_OFFRE, statutRfq, pluriel } from '../libelles';
import { usePanneau } from '../panneau-discussion';
import { useSession } from '../session';
import { Badge, BadgeFichier, BadgeTable, Btn, Champ, Charge, Check, Confirmer, Dialogue, Notice, Panel, St, Stats, Table, Telecharger, Titre, useAction, useDonnees } from '../ui';
import { champCitations, Fil } from './messagerie';
import { NonLus, useMarquerLu } from '../non-lus';
import { taille, tempsRestant } from '../delai';
import { clientDonnees } from '../donnees';
import { ApercuLocal } from '../apercu';
import { ActionsRapides } from '../visuels';
import { t as traduire } from '../langue';
import { SaisieLignesPrix, TableLignesPrix } from '../lignes-prix';

const libelleOffre = (c: any) => {
  if (!c.offre_id) return c.statut_invitation === 'ACTIVEE' ? <Badge>À préparer</Badge> : <BadgeTable t={STATUT_INVITATION} v={c.statut_invitation} suffixe="à activer" />;
  return <BadgeTable t={STATUT_OFFRE} v={c.statut_offre} />;
};

// 28 · Mes consultations
export function FournisseurConsultations() {
  const { session } = useSession();
  const d = useDonnees<any>('/fournisseur/consultations');
  const navigate = useNavigate();
  return (
    <Coque fil="Mes consultations">
      <Charge d={d}>
        {(x: any) => {
          const c = x.consultations;
          const prochaine = c.filter((z: any) => !z.date_limite_passee && z.statut_rfq === 'PUBLIEE').sort((a: any, b: any) => a.date_limite.localeCompare(b.date_limite))[0];
          return (
            <>
              <Titre titre="Vos consultations" sous={traduire('Bienvenue {prenom}. Les consultations auxquelles {organisation} est invité.', { prenom: `${session?.compte.prenom ?? ''} ${session?.compte.nom ?? ''}`.trim(), organisation: x.organisation })} />
              {(() => {
                // 22/11 (captures d'Axel) : pastilles « Voici vos actions » ; chacune ouvre la première consultation concernée
                const aActiver = c.filter((z: any) => z.statut_invitation !== 'ACTIVEE');
                const aPreparer = c.filter((z: any) => z.statut_invitation === 'ACTIVEE' && !z.offre_id && z.statut_rfq === 'PUBLIEE' && !z.date_limite_passee);
                const manques = c.filter((z: any) => Number(z.nb_pieces_manquantes) > 0);
                const nonLus = c.reduce((s: number, z: any) => s + Number(z.non_lus_prive ?? 0) + Number(z.non_lus_general ?? 0), 0);
                return <ActionsRapides actions={[
                  { libelle: 'Invitations à activer', n: aActiver.length, lien: aActiver[0] ? `/fournisseur/activation/${aActiver[0].invitation_id}` : '/fournisseur' },
                  { libelle: 'Offres à préparer', n: aPreparer.length, lien: aPreparer[0] ? `/fournisseur/consultations/${aPreparer[0].rfq_id}` : '/fournisseur' },
                  { libelle: 'Pièces obligatoires manquantes', n: manques.reduce((s: number, z: any) => s + Number(z.nb_pieces_manquantes), 0), lien: manques[0] ? `/fournisseur/consultations/${manques[0].rfq_id}` : '/fournisseur' },
                  { libelle: 'Messages non lus', n: nonLus, lien: '/fournisseur/echanges' },
                ]} />;
              })()}
              <Stats items={[
                ['Consultations', c.length, traduire('{n} invitation(s) active(s)', { n: c.filter((z: any) => z.statut_invitation === 'ACTIVEE').length })],
                ['Offres déposées', c.filter((z: any) => z.offre_id).length, 'Toutes les versions sont conservées'],
                ['Prochaine échéance', prochaine ? date(prochaine.date_limite) : '—', prochaine ? 'heure de Bruxelles' : 'Aucune'],
              ]} />
              <Panel titre="Consultations">
                <Table entetes={['Consultation', 'Dossier', 'Échéance', 'Votre offre', '']} lignes={c} cle={(z: any) => z.invitation_id} vide={<>Aucune consultation publiée ne vous est adressée pour l’instant.<br />Une consultation apparaît ici quand Orvaine publie une RFQ sur laquelle votre compte est invité ; vous l’activez alors depuis cette page.</>}
                  rendu={(z: any) => [<St t={z.package_nom} s={`${z.numero_rfq} · ${z.acheteur}`} />, `${pluriel(z.nb_pieces, 'pièce(s)')}`, <>{echeance(z.date_limite)}<br /><BadgeTable t={{ x: statutRfq(z.statut_rfq, z.date_limite_passee) }} v="x" />{z.statut_rfq === 'PUBLIEE' && !z.date_limite_passee && <small className={tempsRestant(z.date_limite).urgent ? 'ko' : 'tag'} style={{ display: 'block' }}>{tempsRestant(z.date_limite).texte}</small>}</>,
                    <>{libelleOffre(z)}{Number(z.nb_pieces_manquantes) > 0 && <small className="ko" style={{ display: 'block' }}>{pluriel(z.nb_pieces_manquantes, 'pièce(s) obligatoire(s) manquante(s)')}</small>}</>,
                    z.statut_invitation === 'ACTIVEE' ? <span className="flex"><NonLus n={Number(z.non_lus_prive ?? 0) + Number(z.non_lus_general ?? 0)} /><Btn k="primary" onClick={() => navigate(`/fournisseur/consultations/${z.rfq_id}`)}>Ouvrir</Btn></span> : <Btn k="primary" onClick={() => navigate(`/fournisseur/activation/${z.invitation_id}`)}>Activer l’accès</Btn>]} />
              </Panel>
              <Notice>Vous voyez uniquement vos consultations et vos offres : ni les offres concurrentes, ni la grille, ni les échanges internes d’Orvaine.</Notice>
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}

// 29 · Dossier et dépôt d'offre
// N32 (18/11) : le fil privé avec Orvaine s'ouvre dans un panneau latéral (?discussion=PRIVE dans l'adresse)
function PanneauFournisseur({ rfqId, surFermer }: { rfqId: number; surFermer: () => void }) {
  const d = useDonnees<any>(`/fournisseur/consultations/${rfqId}/messages?canal=PRIVE`);
  const { session } = useSession();
  const titreRef = usePanneau(true, surFermer);
  // v1.30 · Le fil privé affiché est marqué lu ; la liste des consultations est relue pour effacer la pastille
  useMarquerLu(`/fournisseur/consultations/${rfqId}/messages/lecture`, { canal: 'PRIVE' }, Number(d.data?.non_lus ?? 0),
    d.data ? d.data.messages.length : null, () => void clientDonnees.invalidateQueries({ queryKey: ['/fournisseur/consultations'] }));
  return (
    <div className="panneau" role="dialog" aria-modal="false" aria-labelledby="panneau-titre">
      <div className="panneau-tete">
        <h2 id="panneau-titre" ref={titreRef} tabIndex={-1}>Privé · Orvaine</h2>
        <div className="flex">
          <Link className="btn small" to={`/fournisseur/echanges?rfq=${rfqId}`}><IconExternalLink size={14} stroke={1.6} aria-hidden />Ouvrir dans les échanges</Link>
          <button type="button" className="btn small icone" aria-label="Fermer le panneau" onClick={surFermer}><IconX size={16} stroke={1.8} aria-hidden /></button>
        </div>
      </div>
      <div className="panneau-corps">
        <Charge d={d}>
          {(x: any) => <Fil messages={x.messages} moiId={session?.compte.id} ecriture={x.ecriture} info={x.info} telechargement={(f) => `/fournisseur/pieces-jointes/${f}/fichier`}
            citables={x.ecriture ? `/fournisseur/consultations/${rfqId}/citables` : null} telechargementCitation={(r) => `/fournisseur/dossier/${r}/fichier`}
            envoyer={async (contenu, fichier, citations) => { const r = await api('POST', `/fournisseur/consultations/${rfqId}/messages`, formulaire({ contenu, citations: champCitations(citations) }, fichier)); d.recharger(); return r; }} />}
        </Charge>
      </div>
    </div>
  );
}

export function FournisseurConsultation() {
  const { id } = useParams();
  const d = useDonnees<any>(`/fournisseur/consultations/${id}`);
  const refs = useDonnees<any>('/fournisseur/referentiels');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const discussion = params.get('discussion') === 'PRIVE';
  const ouvrirDiscussion = (o: boolean) => setParams((p) => { const n = new URLSearchParams(p); if (o) n.set('discussion', 'PRIVE'); else n.delete('discussion'); return n; });
  const [depot, setDepot] = useState<{ type: 'version' | 'piece'; piece?: string; finale?: boolean } | null>(null);
  const [accuse, setAccuse] = useState<Accuse | null>(null);
  const [chiffrer, setChiffrer] = useState(false);
  const [commentaires, setCommentaires] = useState<any>(null);
  return (
    <Coque fil={<><Link to="/fournisseur">Mes consultations</Link> / {d.data ? nomme(d.data.rfq.package_nom, d.data.rfq.numero_rfq, 40) : '…'}</>}>
      <button className="back" onClick={() => navigate('/fournisseur')}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Mes consultations</button>
      <Charge d={d}>
        {(x: any) => {
          const r = x.rfq;
          const derniere = x.versions[0];
          const statut = x.offre?.statut;
          const ouvert = r.statut === 'PUBLIEE' && (!r.date_limite_passee || ['EN_CLARIFICATION', 'EN_NEGOCIATION'].includes(statut));
          const versionPossible = ouvert && !['ATTRIBUEE', 'COMMANDEE', 'NON_RETENUE', 'FINALE_SOUMISE'].includes(statut);
          // E-100 : seules les pièces de phase « offre » rendent l'offre incomplète ; les autres sont demandées plus tard
          const manquantes = x.demandees.filter((p: any) => p.type_piece !== 'OFFRE' && p.obligatoire && (p.phase ?? 'OFFRE') === 'OFFRE' && !derniere?.pieces.some((z: any) => z.type_piece === p.type_piece));
          return (
            <>
              <Titre titre={`${r.numero_rfq} · ${r.package_nom}`} sous={`Orvaine Industrie · date limite ${echeance(r.date_limite)} (heure de Bruxelles)`} actions={<>{statut && <BadgeTable t={STATUT_OFFRE} v={statut} />}<Badge c={ouvert ? 'green' : 'gray'}>{ouvert ? 'Dépôt ouvert' : 'Dépôt fermé'}</Badge></>} />
              {r.statut === 'PUBLIEE' && <CompteARebours limite={r.date_limite} />}
              {derniere && manquantes.length > 0 && ouvert && !['ATTRIBUEE', 'COMMANDEE', 'NON_RETENUE'].includes(statut) && (
                <Notice k="err">
                  <b>{pluriel(manquantes.length, 'pièce(s) obligatoire(s) manquante(s)')} dans votre version {derniere.numero}.</b> Votre offre reste recevable, mais elle sera signalée incomplète à Orvaine.
                  <div className="flex" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                    {manquantes.map((p: any) => <Btn key={p.type_piece} k="small" onClick={() => setDepot({ type: 'piece', piece: p.type_piece })}>Déposer : {p.libelle}</Btn>)}
                  </div>
                </Notice>
              )}
              {statut === 'EN_CLARIFICATION' && <Notice>Orvaine demande une clarification : sa question est dans votre fil privé ; vous pouvez y répondre et déposer une révision, même après la date limite. <Btn k="small primary" onClick={() => ouvrirDiscussion(true)}>Répondre</Btn></Notice>}
              {statut === 'EN_NEGOCIATION' && <Notice k="ok">Votre offre est présélectionnée et en négociation : déposez votre <b>version finale</b> quand elle est prête.</Notice>}
              {statut === 'NON_RETENUE' && <Notice>Votre offre n’a pas été retenue pour cette consultation. Merci pour votre participation.</Notice>}
              {['ATTRIBUEE', 'COMMANDEE'].includes(statut) && <Notice k="ok">Votre offre est retenue. {statut === 'COMMANDEE' && <Link to="/fournisseur/documents">Voir la commande et déposer les documents finaux</Link>}</Notice>}
              <div className="grid2">
                {x.revisions?.length > 0 && (
                  <Notice><b>RFQ révisée, indice {x.rfq.indice_revision}.</b> {x.revisions[x.revisions.length - 1].motif}. Date limite : {dateHeure(x.rfq.date_limite)}. Vos versions déjà déposées restent valables ; elles indiquent l’indice auquel elles répondent.</Notice>
                )}
                <Panel titre={`Dossier de consultation${x.rfq.indice_revision ? ` · indice ${x.rfq.indice_revision}` : ''}`}>
                  <Table entetes={['Pièce', 'Document', '']} lignes={x.dossier} vide="Dossier vide."
                    rendu={(p: any) => [p.libelle, `${nomme(p.titre, p.reference)} rév. ${p.indice_revision} · ${p.nom_origine}`,
                      <div className="flex"><Telecharger chemin={`/fournisseur/dossier/${p.revision_id}/fichier`} statut={p.statut_antivirus} nom={p.nom_origine} /><BoutonCommentaires n={p.nb_commentaires} surClic={() => setCommentaires(p)} /></div>]} />
                </Panel>
                <Panel titre={derniere ? `Votre offre · version ${derniere.numero}${derniere.est_finale ? ' (finale)' : ''}` : 'Votre offre'} droite={derniere && (manquantes.length ? <Badge c="amber">{pluriel(manquantes.length, 'pièce(s) manquante(s)')}</Badge> : <Badge c="green">Pièces complètes</Badge>)}>
                  {derniere ? <Check k="y" t="Offre technique et commerciale (obligatoire)" r={<>{derniere.nom_origine} · <BadgeFichier statut={derniere.statut_antivirus} motif={derniere.motif_rejet} /></>} />
                    : <Check k="n" t="Offre technique et commerciale (obligatoire)" r={versionPossible && <Btn k="primary small" onClick={() => setDepot({ type: 'version' })}>Déposer</Btn>} />}
                  {x.demandees.filter((p: any) => p.type_piece !== 'OFFRE').map((p: any) => {
                    const deposees = derniere?.pieces.filter((z: any) => z.type_piece === p.type_piece) ?? [];
                    const plusTard = (p.phase ?? 'OFFRE') !== 'OFFRE';
                    return <Check key={p.type_piece} k={deposees.length ? 'y' : p.obligatoire && !plusTard ? 'n' : 'w'} t={`${p.libelle} (${p.obligatoire ? 'obligatoire' : 'facultative'}${plusTard ? ` · ${PHASE_PIECE[p.phase].toLowerCase()}` : ''})`}
                      r={deposees.length ? <>{deposees.map((z: any) => <span key={z.fichier_id}>{z.nom} · <BadgeFichier statut={z.statut_antivirus} motif={z.motif_rejet} /> </span>)}</> : derniere && ouvert && !['ATTRIBUEE', 'COMMANDEE', 'NON_RETENUE'].includes(statut) ? <Btn k={p.obligatoire ? 'primary small' : 'small'} onClick={() => setDepot({ type: 'piece', piece: p.type_piece })}>Déposer</Btn> : null} />;
                  })}
                  {derniere && (() => {
                    // Base v1.33 · ticket #109 : prix détaillé par ligne, déposé une fois par version
                    const lignes = derniere.lignes ?? [];
                    const possible = !lignes.length && ouvert && !['ATTRIBUEE', 'COMMANDEE', 'NON_RETENUE'].includes(statut);
                    return <Check k={lignes.length ? 'y' : 'w'} t="Prix détaillé par ligne (facultatif)"
                      r={lignes.length ? <>{traduire('{n} ligne(s)', { n: lignes.length })} · {montant(Number(derniere.total_lignes), lignes[0].devise)}</> : possible ? <Btn k="small" onClick={() => setChiffrer(true)}>Chiffrer</Btn> : null} />;
                  })()}
                  <div className="pad">
                    <p className="tag">Vous pouvez déposer une offre incomplète ; elle sera signalée à Orvaine. Une nouvelle version remplace la précédente pour l’analyse, toutes restent conservées. Après la date limite, une révision n’est possible que sur demande d’Orvaine.</p>
                    <div className="flex">
                      {derniere && versionPossible && statut !== 'EN_NEGOCIATION' && <Btn onClick={() => setDepot({ type: 'version' })}>Déposer une nouvelle version</Btn>}
                      {statut === 'EN_NEGOCIATION' && ouvert && <Btn k="primary" onClick={() => setDepot({ type: 'version', finale: true })}>Déposer la version finale</Btn>}
                      {statut === 'EN_NEGOCIATION' && ouvert && <Btn onClick={() => setDepot({ type: 'version' })}>Déposer une révision</Btn>}
                      <Btn onClick={() => navigate(`/fournisseur/echanges?rfq=${r.rfq_id}`)}>Échanges</Btn>
                    </div>
                  </div>
                </Panel>
              </div>
              {derniere?.lignes?.length > 0 && (
                <Panel titre={traduire('Prix détaillé · version {n}', { n: derniere.numero })} droite={<span className="tag">Montants et total calculés par Phoenix · jamais visibles des autres fournisseurs</span>}>
                  <TableLignesPrix lignes={derniere.lignes} total={derniere.total_lignes} />
                </Panel>
              )}
              {x.versions.length > 0 && (
                <Panel titre="Historique de vos versions">
                  <Table entetes={['Version', 'Déposée le', 'Fichier', '']} lignes={x.versions} cle={(v: any) => v.version_id}
                    rendu={(v: any) => [`V${v.numero}${v.est_finale ? ' · finale' : ''}${v.indice_rfq != null ? ` · indice ${v.indice_rfq}` : ''}`, dateHeure(v.deposee_le), <>{v.nom_origine} <BadgeFichier statut={v.statut_antivirus} motif={v.motif_rejet} /></>,
                      <span className="flex"><Btn k="small" onClick={() => setAccuse({ quoi: `Version ${v.numero}${v.est_finale ? ' (finale)' : ''} de l’offre`, numero_rfq: r.numero_rfq, nom_origine: v.nom_origine, taille_octets: v.taille_octets, empreinte_sha256: v.empreinte_sha256, depose_le: v.deposee_le, statut_antivirus: v.statut_antivirus })}>Accusé de dépôt</Btn><Telecharger chemin={`/fournisseur/versions/${v.version_id}/fichier`} statut={v.statut_antivirus} /></span>]} />
                </Panel>
              )}
              {depot && <DepotOffre rfqId={r.rfq_id} versionId={derniere?.version_id} depot={depot} types={refs.data?.type_piece ?? []} surFermer={() => setDepot(null)} surFait={(a) => { setDepot(null); setAccuse(a); d.recharger(); }} />}
              {accuse && <AccuseDepot a={accuse} surFermer={() => setAccuse(null)} />}
              {chiffrer && derniere && <SaisieLignesPrix versionId={derniere.version_id} numero={derniere.numero} composants={x.composants ?? []} devises={x.devises ?? []}
                surFermer={() => setChiffrer(false)} surFait={() => { setChiffrer(false); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
      {discussion && d.data && <PanneauFournisseur rfqId={d.data.rfq.rfq_id} surFermer={() => ouvrirDiscussion(false)} />}
      {commentaires && <CommentairesDocument doc={commentaires} surFermer={() => { setCommentaires(null); d.recharger(); }} />}
    </Coque>
  );
}

/** Lot C · Compte à rebours jusqu'à la date limite, relu chaque minute ; en rouge dans les 48 dernières heures. */
function CompteARebours({ limite }: { limite: string }) {
  const [, setTic] = useState(0);
  useEffect(() => { const t = window.setInterval(() => setTic((n) => n + 1), 30_000); return () => window.clearInterval(t); }, []);
  const t = tempsRestant(limite);
  return (
    <div className={`compte-a-rebours${t.urgent ? ' urgent' : ''}${t.passe ? ' passe' : ''}`} role="timer" aria-live="off">
      <IconClock size={16} stroke={1.6} aria-hidden /><b>{t.texte}</b><span>avant la date limite du {dateHeure(limite)} (heure de Bruxelles)</span>
    </div>
  );
}

interface Accuse { quoi: string; numero_rfq: string; nom_origine: string; taille_octets: number | string; empreinte_sha256: string; depose_le: string; statut_antivirus: string }
/** Lot C · Accusé de dépôt : ce que la base a enregistré (fichier, taille, empreinte SHA-256, date et heure), imprimable. */
function AccuseDepot({ a, surFermer }: { a: Accuse; surFermer: () => void }) {
  return (
    <Dialogue titre="Accusé de dépôt" surFermer={surFermer}
      actions={<><Btn onClick={() => window.print()}>Imprimer</Btn><Btn k="primary" onClick={surFermer}>Fermer</Btn></>}>
      <div className="accuse-depot">
        <Notice k="ok">Dépôt enregistré par Phoenix pour Orvaine Industrie. Gardez cet accusé : l’empreinte prouve le contenu exact du fichier reçu.</Notice>
        <dl>
          <dt>Consultation</dt><dd>{a.numero_rfq}</dd>
          <dt>Dépôt</dt><dd>{a.quoi}</dd>
          <dt>Fichier</dt><dd>{a.nom_origine} · {taille(a.taille_octets)}</dd>
          <dt>Reçu le</dt><dd>{dateHeure(a.depose_le)} (heure de Bruxelles)</dd>
          <dt>Empreinte SHA-256</dt><dd><code style={{ wordBreak: 'break-all' }}>{a.empreinte_sha256}</code></dd>
          <dt>Antivirus</dt><dd><BadgeFichier statut={a.statut_antivirus} /></dd>
        </dl>
      </div>
    </Dialogue>
  );
}

function DepotOffre({ rfqId, versionId, depot, types, surFermer, surFait }: { rfqId: number; versionId?: number; depot: { type: 'version' | 'piece'; piece?: string; finale?: boolean }; types: any[]; surFermer: () => void; surFait: (a: Accuse | null) => void }) {
  const [fichier, setFichier] = useState<File | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const { occupe, executer } = useAction();
  const libelle = depot.type === 'piece' ? types.find((t) => t.code === depot.piece)?.libelle ?? depot.piece : depot.finale ? 'Version finale de l’offre' : 'Offre (PDF principal)';
  const envoyer = () => void executer(
    () => depot.type === 'piece'
      ? api('POST', `/fournisseur/versions/${versionId}/pieces`, formulaire({ type_piece: depot.piece }, fichier))
      : api('POST', `/fournisseur/consultations/${rfqId}/versions`, formulaire({ est_finale: depot.finale ? 'true' : undefined }, fichier)),
    'Fichier déposé : en analyse antivirus, puis transmis à Orvaine',
  ).then((r: any) => {
    setConfirmer(false);
    if (!r) return;
    const quoi = depot.type === 'piece' ? `${libelle} (version ${r.numero} de l’offre)` : `Version ${r.numero}${r.est_finale ? ' (finale)' : ''} de l’offre`;
    surFait(r.accuse ? { quoi, ...r.accuse } : null);
  });
  if (confirmer) return <Confirmer titre="Déposer la version finale" libelle="Déposer la version finale" occupe={occupe} surFermer={() => setConfirmer(false)} surOk={envoyer} texte="La version finale clôt la négociation : plus aucune nouvelle version ne sera acceptée, sauf si Orvaine demande une reprise." />;
  return (
    <Dialogue titre={`Déposer · ${libelle}`} surFermer={surFermer} onSubmit={() => (depot.finale ? setConfirmer(true) : envoyer())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !fichier}>{occupe && <span className="spin" />}Déposer</button></>}>
      <Champ label={depot.type === 'version' ? 'Offre (PDF uniquement · 50 Mo au plus)' : 'Fichier (PDF, XLSX, XLS, DOCX, DWG · 50 Mo au plus)'}><input className="fichier-input" type="file" required accept={depot.type === 'version' ? '.pdf' : '.pdf,.xlsx,.xls,.docx,.dwg'} onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
      <ApercuLocal fichier={fichier} />
      <p className="tag" style={{ margin: 0 }}>Le fichier est d’abord vérifié par l’antivirus ; Orvaine ne l’ouvre qu’ensuite. Une fois déposé, il ne peut plus être modifié.</p>
    </Dialogue>
  );
}

// Échanges : canal général (lecture) et canal privé
export function FournisseurEchanges() {
  const [params, setParams] = useSearchParams();
  const liste = useDonnees<any>('/fournisseur/consultations');
  const actives = liste.data?.consultations.filter((c: any) => c.statut_invitation === 'ACTIVEE') ?? [];
  const rfq = params.get('rfq') ?? '';
  useEffect(() => { if (!rfq && actives.length) setParams({ rfq: String(actives[0].rfq_id) }); }, [rfq, actives.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [canal, setCanal] = useState<'PRIVE' | 'GENERAL'>('PRIVE');
  const d = useDonnees<any>(rfq ? `/fournisseur/consultations/${rfq}/messages?canal=${canal}` : null);
  const { session } = useSession();
  const choisie = actives.find((c: any) => String(c.rfq_id) === rfq);
  // v1.30 · Le fil affiché est marqué lu ; la liste des consultations (pastilles) est relue ensuite
  useMarquerLu(rfq ? `/fournisseur/consultations/${rfq}/messages/lecture` : null, { canal }, Number(d.data?.non_lus ?? 0),
    d.data ? d.data.messages.length : null, liste.recharger);
  return (
    <Coque fil="Échanges">
      <Titre titre="Échanges" sous="Votre canal privé avec Orvaine, et le canal général de la consultation (lecture seule)." />
      <div className="picker">
        <label className="picker-champ"><span>Consultation</span><select value={rfq} onChange={(e) => setParams({ rfq: e.target.value })}>
          {!actives.length && <option value="">Aucune consultation active</option>}
          {actives.map((c: any) => { const n = Number(c.non_lus_prive ?? 0) + Number(c.non_lus_general ?? 0); return <option key={c.rfq_id} value={c.rfq_id}>{c.numero_rfq} · {c.package_nom}{n ? ` · ${n} non lu${n > 1 ? 's' : ''}` : ''}</option>; })}
        </select></label>
      </div>
      {rfq && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: 20 }}>
          <Panel titre="Fils">
            <button className={`fil ${canal === 'PRIVE' ? 'choisi' : ''}`} onClick={() => setCanal('PRIVE')}><strong className="flex" style={{ justifyContent: 'space-between' }}>Privé · Orvaine<NonLus n={canal === 'PRIVE' ? 0 : choisie?.non_lus_prive} /></strong><small>Vous et Orvaine uniquement</small></button>
            <button className={`fil ${canal === 'GENERAL' ? 'choisi' : ''}`} onClick={() => setCanal('GENERAL')}><strong className="flex" style={{ justifyContent: 'space-between' }}>Général<NonLus n={canal === 'GENERAL' ? 0 : choisie?.non_lus_general} /></strong><small>Tous les invités · lecture seule</small></button>
          </Panel>
          <Panel titre={canal === 'PRIVE' ? 'Privé · Orvaine' : 'Général'}>
            <Charge d={d}>
              {(x: any) => <Fil messages={x.messages} moiId={session?.compte.id} ecriture={x.ecriture} info={x.info} telechargement={(f) => `/fournisseur/pieces-jointes/${f}/fichier`}
                citables={x.ecriture ? `/fournisseur/consultations/${rfq}/citables` : null} telechargementCitation={(r) => `/fournisseur/dossier/${r}/fichier`}
                envoyer={async (contenu, fichier, citations) => { const r = await api('POST', `/fournisseur/consultations/${rfq}/messages`, formulaire({ contenu, citations: champCitations(citations) }, fichier)); d.recharger(); return r; }} />}
            </Charge>
          </Panel>
        </div>
      )}
    </Coque>
  );
}

// 30 · Commande et documents finaux
export function FournisseurDocuments() {
  const d = useDonnees<any[]>('/fournisseur/commandes');
  const refs = useDonnees<any>('/fournisseur/referentiels');
  const [depot, setDepot] = useState<{ commande: number; document?: any } | null>(null);
  const [commentaires, setCommentaires] = useState<any>(null);
  return (
    <Coque fil="Mes documents">
      <Charge d={d}>
        {(cmds) => !cmds.length ? (
          <><Titre titre="Commandes et documents finaux" sous="Après une commande, vous déposez ici vos documents finaux (manuels, certificats, plans)." /><div className="panel etat">Aucune commande pour l’instant.</div></>
        ) : (
          <>
            {cmds.map((c) => (
              <div key={c.commande_id}>
                <Titre titre={`Commande ${c.numero_commande}`} sous={`${c.numero_rfq} · ${c.package_nom}`} actions={<><Badge c="green">Votre offre est commandée</Badge><Telecharger chemin={`/fournisseur/commandes/${c.commande_id}/fichier`} libelle="Bon de commande" /></>} />
                <div className="grid3">{[['Commande', c.numero_commande], ['Date', date(c.date_commande)], ['Montant', montant(c.montant, c.devise)]].map(([l, v]) => <div className="stat" key={l}><label>{l}</label><div className="num" style={{ fontSize: 20 }}>{v}</div></div>)}</div>
                <div style={{ height: 22 }} />
                <Panel titre="Documents finaux" droite={<Btn k="primary" onClick={() => setDepot({ commande: c.commande_id })}>+ Déposer un document</Btn>}>
                  <Table entetes={['Document', 'Famille', 'Votre dépôt', 'Statut chez Orvaine', '']} lignes={c.documents} cle={(x: any) => x.document_id} vide="Aucun document déposé."
                    rendu={(x: any) => [<St t={x.titre} s={x.reference} />, x.famille_libelle, <>rév. {x.indice_revision} · <BadgeFichier statut={x.statut_antivirus} motif={x.motif_rejet} /></>,
                      x.statut_antivirus === 'EN_ATTENTE' ? <Badge c="amber">En analyse antivirus</Badge> : x.statut_validation === 'A_VERIFIER' ? <Badge c="amber">En vérification</Badge> : <><BadgeTable t={STATUT_DOC} v={x.statut_validation} />{x.motif_refus && <small style={{ display: 'block' }}>{x.motif_refus}</small>}</>,
                      <div className="flex">{x.revision_id && <Telecharger chemin={`/fournisseur/revisions/${x.revision_id}/fichier`} statut={x.statut_antivirus} icone />}<BoutonCommentaires n={x.nb_commentaires} surClic={() => setCommentaires(x)} />{x.statut_validation === 'REFUSE' && <Btn k="small primary" onClick={() => setDepot({ commande: c.commande_id, document: x })}>Nouvelle révision</Btn>}</div>]} />
                </Panel>
              </div>
            ))}
            <Notice>Un document refusé revient avec son motif dans votre canal privé ; déposez alors une nouvelle révision.</Notice>
          </>
        )}
      </Charge>
      {depot && <DepotDocumentFinal depot={depot} familles={refs.data?.famille_document ?? []} surFermer={() => setDepot(null)} surFait={() => { setDepot(null); d.recharger(); }} />}
      {commentaires && <CommentairesDocument doc={commentaires} final surFermer={() => { setCommentaires(null); d.recharger(); }} />}
    </Coque>
  );
}

function DepotDocumentFinal({ depot, familles, surFermer, surFait }: { depot: { commande: number; document?: any }; familles: any[]; surFermer: () => void; surFait: () => void }) {
  const [f, setF] = useState({ reference: '', titre: '', famille: 'OM', indice_revision: depot.document ? '' : '0', commentaire: '' });
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  const envoyer = () => void executer(
    () => depot.document ? api('POST', `/fournisseur/documents/${depot.document.document_id}/revisions`, formulaire({ indice_revision: f.indice_revision, commentaire: f.commentaire }, fichier))
      : api('POST', `/fournisseur/commandes/${depot.commande}/documents`, formulaire(f, fichier)),
    'Document déposé : en analyse antivirus, puis vérifié par l’ingénieur Orvaine',
  ).then((r) => r && surFait());
  return (
    <Dialogue titre={depot.document ? `Nouvelle révision · ${nomme(depot.document.titre, depot.document.reference)}` : 'Déposer un document final'} surFermer={surFermer} onSubmit={envoyer}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !fichier}>{occupe && <span className="spin" />}Déposer</button></>}>
      {!depot.document && (
        <>
          <div className="grid2">
            <Champ label="Votre référence (facultative)" aide="Laisser vide : Orvaine attribue une référence."><input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="DOC-FOU-OM-M201" /></Champ>
            <Champ label="Famille"><select value={f.famille} onChange={(e) => setF({ ...f, famille: e.target.value })}>{familles.map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}</select></Champ>
          </div>
          <Champ label="Titre"><input required value={f.titre} onChange={(e) => setF({ ...f, titre: e.target.value })} placeholder="Manuel O&M PM-110" /></Champ>
        </>
      )}
      <Champ label="Indice de révision"><input required value={f.indice_revision} onChange={(e) => setF({ ...f, indice_revision: e.target.value })} /></Champ>
      <Champ label="Fichier"><input className="fichier-input" type="file" required accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>
      <ApercuLocal fichier={fichier} />
    </Dialogue>
  );
}

// Base v1.31 · N49 option A, E-158 : commentaires sur une pièce du dossier ou un document de la commande. Le fournisseur ne
// lit que ses fils avec Orvaine (jamais les commentaires internes, jamais ceux d'un concurrent) ; il ouvre et répond, Orvaine
// corrige, valide ou clôt. La base décide de tout, l'écran ne propose que ce qui a un sens.
function BoutonCommentaires({ n, surClic }: { n?: number | string; surClic: () => void }) {
  const nb = Number(n ?? 0);
  return <Btn k="small" onClick={surClic} title={traduire('Commentaires avec Orvaine sur ce document')}>{nb ? traduire('Commentaires ({n})', { n: nb }) : traduire('Commenter')}</Btn>;
}

const fermeFou = (s: string) => s === 'VALIDE' || s === 'CLOS_SANS_SUITE';

function CommentairesDocument({ doc, final = false, surFermer }: { doc: any; final?: boolean; surFermer: () => void }) {
  const l = useDonnees<any>(`/fournisseur/documents/${doc.document_id}/commentaires`);
  const vide = { revision_id: '', page: '', section: '', texte: '' };
  const [nouveau, setNouveau] = useState(vide);
  const [reponses, setReponses] = useState<Record<number, string>>({});
  // N61 : révision corrigée de son document final, déposée depuis le fil (Orvaine déclare et valide ensuite la correction)
  const [corrige, setCorrige] = useState<{ id: number; indice: string; fichier: File | null } | null>(null);
  const { occupe, executer } = useAction();
  const revisions: any[] = l.data?.revisions ?? [];
  const revision = Number(nouveau.revision_id || revisions[0]?.revision_id) || null;
  const ouvrir = () => revision && void executer(() => api('POST', `/fournisseur/documents/${doc.document_id}/commentaires`, {
    revision_id: revision, texte: nouveau.texte,
    ...(nouveau.page ? { page: Number(nouveau.page) } : {}), ...(nouveau.section.trim() ? { section: nouveau.section.trim() } : {}),
  }), traduire('Commentaire envoyé à Orvaine')).then((r) => { if (r) { setNouveau(vide); l.recharger(); } });
  const repondre = (c: any) => void executer(() => api('POST', `/fournisseur/commentaires/${c.commentaire_id}/reponses`, { texte: reponses[c.commentaire_id] }), traduire('Réponse envoyée à Orvaine'))
    .then((r) => { if (r) { setReponses({ ...reponses, [c.commentaire_id]: '' }); l.recharger(); } });
  const deposer = () => corrige && void executer(() => api('POST', `/fournisseur/commentaires/${corrige.id}/revision-corrigee`,
    formulaire({ indice_revision: corrige.indice }, corrige.fichier)), traduire('Révision déposée : Orvaine vérifie la correction'))
    .then((r) => { if (r) { setCorrige(null); l.recharger(); } });
  const ancre = (c: any) => [`${traduire('rév.')} ${c.indice_commente}`, c.page ? `p. ${c.page}` : '', c.section ?? ''].filter(Boolean).join(' · ');
  return (
    <Dialogue titre={traduire('Commentaires · {document}', { document: nomme(doc.titre, doc.reference) })} surFermer={surFermer} onSubmit={ouvrir}
      actions={<><Btn onClick={surFermer}>Fermer</Btn><button className="btn primary" type="submit" disabled={occupe || !nouveau.texte.trim() || !revision}>{occupe && <span className="spin" />}{traduire('Envoyer à Orvaine')}</button></>}>
      <p className="tag" style={{ marginTop: 0 }}>{traduire('Vos échanges avec Orvaine Industrie sur ce document. Ils ne sont jamais visibles des autres fournisseurs.')}</p>
      <Charge d={l}>
        {(x: any) => (
          <div className="commentaires-fournisseur">
            {x.commentaires.length === 0 && <div className="pad-sm tag">{traduire('Aucun commentaire sur ce document.')}</div>}
            {x.commentaires.map((c: any) => (
              <div className="commentaire" key={c.commentaire_id}>
                <div className="flex commentaire-tete">
                  <BadgeTable t={STATUT_COMMENTAIRE} v={c.statut} />
                  <span className="mono tag">{ancre(c)}</span>
                  <span className="tag commentaire-auteur">{c.ouvert_par_vous ? `${c.ouvert_par_nom} (${traduire('vous')})` : c.ouvert_par_nom} · {dateHeure(c.ouvert_le)}</span>
                </div>
                <p className="commentaire-texte">{c.texte}</p>
                {c.reponses.length > 0 && (
                  <ul className="commentaire-fil">
                    {c.reponses.map((r: any) => <li key={r.reponse_id}><b>{r.auteur}</b> <span className="tag">· {dateHeure(r.envoye_le)}</span><br />{r.texte}</li>)}
                  </ul>
                )}
                {fermeFou(c.statut) ? <div className="tag">{traduire('Fil clos par Orvaine : ouvrez un nouveau commentaire si besoin.')}</div> : (
                  <div className="commentaire-actions"><div className="flex">
                    <input className="cell wide" style={{ flex: 1 }} aria-label={traduire('Répondre au commentaire')} placeholder={traduire('Votre réponse à Orvaine')} maxLength={4000}
                      value={reponses[c.commentaire_id] ?? ''} onChange={(e) => setReponses({ ...reponses, [c.commentaire_id]: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if ((reponses[c.commentaire_id] ?? '').trim()) repondre(c); } }} />
                    <Btn k="small" occupe={occupe} disabled={!(reponses[c.commentaire_id] ?? '').trim()} onClick={() => repondre(c)}>Répondre</Btn>
                    {final && corrige?.id !== c.commentaire_id && <Btn k="small primary" onClick={() => setCorrige({ id: c.commentaire_id, indice: '', fichier: null })}>{traduire('Déposer la révision corrigée')}</Btn>}
                  </div>
                  {corrige?.id === c.commentaire_id && (
                    <div className="flex" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                      <input className="cell" style={{ width: 110 }} aria-label={traduire('Indice de la révision corrigée')} placeholder={traduire('Indice')} maxLength={10} value={corrige!.indice} onChange={(e) => setCorrige({ ...corrige!, indice: e.target.value })} />
                      <input className="fichier-input" type="file" aria-label={traduire('Fichier corrigé')} accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setCorrige({ ...corrige!, fichier: e.target.files?.[0] ?? null })} />
                      <Btn k="small" onClick={() => setCorrige(null)}>Annuler</Btn>
                      <Btn k="small primary" occupe={occupe} disabled={!corrige!.indice.trim() || !corrige!.fichier} onClick={deposer}>{traduire('Déposer')}</Btn>
                    </div>
                  )}</div>
                )}
              </div>
            ))}
            {x.revisions.length > 0 && (
              <div className="pad commentaire-nouveau">
                <h3>{traduire('Nouveau commentaire')}</h3>
                <div className="grid3">
                  <Champ label={traduire('Révision commentée')}>
                    <select value={String(revision ?? '')} onChange={(e) => setNouveau({ ...nouveau, revision_id: e.target.value })}>
                      {x.revisions.map((r: any) => <option key={r.revision_id} value={r.revision_id}>{r.indice_revision}</option>)}
                    </select>
                  </Champ>
                  <Champ label={traduire('Page (facultatif)')}><input type="number" min={1} inputMode="numeric" value={nouveau.page} onChange={(e) => setNouveau({ ...nouveau, page: e.target.value })} /></Champ>
                  <Champ label={traduire('Section (facultatif)')}><input maxLength={200} value={nouveau.section} onChange={(e) => setNouveau({ ...nouveau, section: e.target.value })} /></Champ>
                </div>
                <Champ label={traduire('Votre commentaire')}><textarea rows={3} maxLength={4000} value={nouveau.texte} onChange={(e) => setNouveau({ ...nouveau, texte: e.target.value })} /></Champ>
              </div>
            )}
          </div>
        )}
      </Charge>
    </Dialogue>
  );
}
