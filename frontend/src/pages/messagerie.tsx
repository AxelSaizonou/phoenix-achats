import { useEffect, useState } from 'react';
import { IconEye, IconFileText, IconInfoCircle, IconLock, IconPaperclip, IconX } from '@tabler/icons-react';
import { useSearchParams } from 'react-router-dom';
import { api, exporter, formulaire } from '../api';
import { Coque } from '../coque';
import { date, dateHeure, nomme, pluriel, statutRfq, STATUT_COMMENTAIRE, STATUT_DECISION, STATUT_DOC, STATUT_FICHIER, STATUT_OFFRE, STATUT_PACKAGE } from '../libelles';
import { useSession } from '../session';
import { Badge, BadgeFichier, Btn, Champ, Charge, Dialogue, Notice, Onglets, Panel, Table, Telecharger, Titre, useAction, useDonnees } from '../ui';
import { NonLus, useMarquerLu } from '../non-lus';
import { Avatar } from '../visuels';
import { t as traduire } from '../langue';

/** Document de Phoenix cité dans un message (base v1.27, E-154) : révision, page et section facultatives. */
export type Citation = { revision_id: number; page?: number; section?: string; libelle: string };

/** Champ « citations » du formulaire d'envoi : JSON lu et contrôlé par l'API, puis par la base. */
export const champCitations = (citations: Citation[]) =>
  citations.length ? JSON.stringify(citations.map(({ revision_id, page, section }) => ({ revision_id, page, section }))) : undefined;

/** Où se trouve le passage cité : « rév. B · p. 12 · 4.2 Critères ». */
const ancre = (c: { indice_revision?: string; page?: number | null; section?: string | null }) =>
  [c.indice_revision != null ? `rév. ${c.indice_revision}` : null, c.page ? `p. ${c.page}` : null, c.section || null].filter(Boolean).join(' · ');

/** 25/11 · Lignes grises à la place de « Chargement… » pendant la lecture d'un fil (pas d'animation : écran fréquent). */
export const ChargementFil = () => (
  <div className="pad squelette-fil" role="status">
    <span className="sr-only">{traduire('Chargement des messages…')}</span>
    {[62, 48, 70].map((l, i) => <div key={i} className={`squelette-message ${i === 1 ? 'me' : ''}`} style={{ width: `${l}%` }} aria-hidden><i /><i /></div>)}
  </div>
);

/** 25/11 · Rappel discret, en gris avec une icône, de qui lit le fil (remplace l'encadré jaune répété sur chaque fil). */
export const InfoFil = ({ children }: { children: string }) => (
  <p className="info-fil"><IconInfoCircle size={15} stroke={1.6} aria-hidden />{traduire(children)}</p>
);

/** « Elmotec » à partir de « Privé · Elmotec » ou « Interne · offre Elmotec » (titres rendus par l'API). */
export const fournisseurDuFil = (titre?: string) => (titre ?? '').replace(/^(Général|Privé|Interne)\s*·\s*(offre\s+)?/i, '');

/**
 * 25/11 (revue UX de la messagerie, priorité 1) : ce que l'écran dit du fil choisi, pour ne jamais écrire dans le
 * mauvais canal. Qui le lit, le libellé du bouton d'envoi, la couleur du fil interne et, s'il est fermé, pourquoi.
 */
export function regardFil(f: { canal: string; titre?: string; ouvert?: boolean; sous_titre?: string } | undefined, rfq?: { statut?: string; date_limite?: string; date_limite_passee?: boolean }) {
  if (!f) return {};
  const fou = fournisseurDuFil(f.titre);
  const ferme = f.ouvert ? undefined
    : f.canal === 'GENERAL' ? (rfq?.date_limite_passee ? traduire('Fil fermé depuis la date limite du {d}. Lecture seule.', { d: date(rfq.date_limite) }) : traduire('Fil fermé : la consultation n’est plus ouverte. Lecture seule.'))
    : f.canal === 'PRIVE' && f.sous_titre === 'Fermé après la présélection' ? traduire('Fil fermé après la présélection d’un autre fournisseur. Lecture seule.')
    : traduire('Fil fermé : la consultation est terminée. Lecture seule.');
  if (f.canal === 'INTERNE') return { visibilite: traduire('Visible par : ING et PM du projet. Jamais par le fournisseur.'), envoi: traduire('Envoyer en interne'), interne: true, ferme };
  if (f.canal === 'PRIVE') return { visibilite: traduire('Visible par : Orvaine et {f} uniquement.', { f: fou }), envoi: traduire('Envoyer à {f}', { f: fou }), interne: false, ferme };
  return { visibilite: traduire('Visible par : Orvaine et tous les fournisseurs invités.'), envoi: traduire('Envoyer à tous les invités'), interne: false, ferme };
}

/** « 1 message », « 3 messages », « Aucun message ». */
export const nbMessages = (n: number | string) => {
  const v = Number(n ?? 0);
  return v === 0 ? traduire('Aucun message') : v === 1 ? traduire('1 message') : traduire('{n} messages', { n: v });
};

/**
 * Fil de messages (commun interne et fournisseur) avec envoi, pièce jointe venue du PC et documents de Phoenix cités.
 * La liste des documents citables vient de la base (revisions_citables) : l'écran ne propose que ce qu'elle autorise.
 * `visibilite` s'affiche à côté du bouton d'envoi, `libelleEnvoi` le nomme (« Envoyer à Elmotec ») ; un fil fermé
 * montre `ferme` à la place de la zone de saisie.
 */
export function Fil({ messages, moiId, ecriture, envoyer, telechargement, info, citables, telechargementCitation, visibilite, libelleEnvoi = 'Envoyer', ferme }: {
  messages: any[]; moiId?: number; ecriture: boolean; envoyer?: (contenu: string, fichier: File | null, citations: Citation[]) => Promise<unknown>;
  telechargement: (fichierId: number) => string; info?: string;
  citables?: string | null; telechargementCitation: (revisionId: number) => string;
  visibilite?: string; libelleEnvoi?: string; ferme?: string;
}) {
  const [contenu, setContenu] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [citees, setCitees] = useState<Citation[]>([]);
  const [choix, setChoix] = useState(false);
  const [cle, setCle] = useState(0);
  const { occupe, executer } = useAction();
  return (
    <div className="pad">
      {info && <Notice>{info}</Notice>}
      {!messages.length && <div className="etat vide">Aucun message dans ce fil.</div>}
      {messages.map((m) => (
        <div key={m.message_id} className={`message ${m.auteur_id === moiId ? 'me' : ''}`}>
          <strong className="personne"><Avatar nom={m.auteur ?? '?'} petit />{m.auteur} · {m.role_auteur === 'FOU' ? m.organisation : 'Orvaine'}</strong>
          <p style={{ whiteSpace: 'pre-wrap' }}>{m.contenu}</p>
          {m.pieces.length > 0 && <div className="chips">{m.pieces.map((p: any) => <span className="chip flex" key={p.fichier_id}><IconPaperclip size={13} stroke={1.6} aria-hidden />{p.nom} <BadgeFichier statut={p.statut_antivirus} /><Telecharger chemin={telechargement(p.fichier_id)} statut={p.statut_antivirus} icone libelle={`Télécharger ${p.nom}`} nom={p.nom} /></span>)}</div>}
          {m.citations?.length > 0 && (
            <div className="chips" aria-label="Documents de Phoenix cités">
              {m.citations.map((c: any) => (
                <span className="chip flex citation" key={c.citation_id}>
                  <IconFileText size={13} stroke={1.6} aria-hidden />
                  <span><b className="mono">{c.reference}</b> {c.titre}<small> · {ancre(c)}</small></span>
                  <Telecharger chemin={telechargementCitation(c.revision_id)} statut={c.statut_antivirus} icone libelle={`Ouvrir ${c.reference}${c.page ? `, page ${c.page}` : ''}`}
                    page={c.type_mime === 'application/pdf' && c.page ? c.page : undefined} mime={c.type_mime} />
                </span>
              ))}
            </div>
          )}
          <small>{dateHeure(m.envoye_le)}</small>
        </div>
      ))}
      {!ecriture && ferme && <p className="fil-ferme" role="note"><IconLock size={15} stroke={1.6} aria-hidden />{ferme}</p>}
      {ecriture && envoyer && (
        <form onSubmit={(e) => { e.preventDefault(); void executer(() => envoyer(contenu, fichier, citees), 'Message envoyé').then((r) => { if (r) { setContenu(''); setFichier(null); setCitees([]); setCle(cle + 1); } }); }}>
          <Champ label="Votre message"><textarea rows={3} required value={contenu} onChange={(e) => setContenu(e.target.value)} /></Champ>
          {citees.length > 0 && (
            <div className="chips" aria-label="Documents cités dans ce message">
              {citees.map((c, i) => (
                <span className="chip flex citation" key={`${c.revision_id}-${i}`}>
                  <IconFileText size={13} stroke={1.6} aria-hidden />{c.libelle}
                  <button type="button" className="chip-retirer" aria-label={`Retirer ${c.libelle}`} onClick={() => setCitees(citees.filter((_, j) => j !== i))}><IconX size={12} stroke={1.8} aria-hidden /></button>
                </span>
              ))}
            </div>
          )}
          <div className="flex" style={{ justifyContent: 'space-between', marginTop: 10 }}>
            <div className="flex">
              {/* 25/11 : bouton maison à la place du champ natif (« Choose File / No file chosen » en anglais) ; le champ reste dans le libellé, donc au clavier */}
              <label className="btn joindre">
                <IconPaperclip size={14} stroke={1.6} aria-hidden />{traduire('Joindre un fichier')}
                <input key={cle} className="sr-only" type="file" accept=".pdf,.xlsx,.xls,.docx,.dwg" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
              </label>
              {fichier && (
                <span className="chip flex">
                  <IconPaperclip size={13} stroke={1.6} aria-hidden />{fichier.name}
                  <button type="button" className="chip-retirer" aria-label={`${traduire('Retirer')} ${fichier.name}`} onClick={() => { setFichier(null); setCle(cle + 1); }}><IconX size={12} stroke={1.8} aria-hidden /></button>
                </span>
              )}
              {citables && <Btn onClick={() => setChoix(true)} disabled={citees.length >= 10}><IconFileText size={14} stroke={1.6} aria-hidden /> Citer un document Phoenix</Btn>}
            </div>
            <div className="flex">
              {visibilite && <span className="visibilite"><IconEye size={14} stroke={1.6} aria-hidden />{visibilite}</span>}
              <button className="btn primary" type="submit" disabled={occupe || !contenu.trim()}>{occupe && <span className="spin" />}{traduire(libelleEnvoi)}</button>
            </div>
          </div>
        </form>
      )}
      {choix && citables && <ChoixCitation chemin={citables} surFermer={() => setChoix(false)} surChoix={(c) => { setCitees([...citees, c]); setChoix(false); }} />}
    </div>
  );
}

/** Choix d'un document à citer : seuls ceux que la base déclare citables dans ce fil sont proposés. */
export function ChoixCitation({ chemin, surFermer, surChoix }: { chemin: string; surFermer: () => void; surChoix: (c: Citation) => void }) {
  const docs = useDonnees<any[]>(chemin);
  const [filtre, setFiltre] = useState('');
  const [rev, setRev] = useState('');
  const [page, setPage] = useState('');
  const [section, setSection] = useState('');
  const q = filtre.trim().toLowerCase();
  const liste = (docs.data ?? []).filter((d) => !q || `${d.reference} ${d.titre} ${d.nom_origine}`.toLowerCase().includes(q));
  const choisi = docs.data?.find((d) => String(d.revision_id) === rev);
  const pageNum = page ? Number(page) : undefined;
  const pret = !!choisi && (pageNum === undefined || (Number.isInteger(pageNum) && pageNum >= 1));
  const valider = () => {
    if (!pret) return;
    const s = section.trim() || undefined;
    surChoix({ revision_id: choisi.revision_id, page: pageNum, section: s, libelle: `${choisi.reference} · ${ancre({ indice_revision: choisi.indice_revision, page: pageNum, section: s })}` });
  };
  return (
    <Dialogue titre="Citer un document Phoenix" surFermer={surFermer} onSubmit={valider}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={!pret}>Ajouter au message</button></>}>
      <Notice>Phoenix ne propose que les documents que ce fil peut recevoir : dans un fil lu par le fournisseur, seulement les pièces du dossier RFQ publié ; dans le fil interne, les documents du projet que vous pouvez lire.</Notice>
      <Charge d={docs}>
        {() => (
          <>
            {(docs.data?.length ?? 0) > 6 && <Champ label="Filtrer"><input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Référence, titre ou nom du fichier" /></Champ>}
            <Champ label="Document (révision)">
              <select required autoFocus value={rev} onChange={(e) => setRev(e.target.value)}>
                <option value="">— Choisir —</option>
                {liste.map((d) => <option key={d.revision_id} value={d.revision_id}>{d.reference} · rév. {d.indice_revision}{d.en_vigueur === false ? ' (remplacée)' : ''} · {d.titre}</option>)}
              </select>
            </Champ>
            {docs.data && !docs.data.length && <Notice>Aucun document citable dans ce fil.</Notice>}
            <div className="grid2">
              <Champ label="Page" aide="Facultatif ; le numéro de page est montré avec la citation."><input type="number" min={1} step={1} inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} /></Champ>
              <Champ label="Section" aide="Facultatif : paragraphe, article, feuille ou cellule."><input maxLength={200} value={section} onChange={(e) => setSection(e.target.value)} placeholder="4.2 Critères techniques" /></Champ>
            </div>
          </>
        )}
      </Charge>
    </Dialogue>
  );
}

const ONGLETS_FILS: [string, string][] = [['GENERAL', 'Général'], ['PRIVE', 'Privé'], ['INTERNE', 'Interne']];
/** « Privé · Voltara Drives » → « Voltara Drives » : l'onglet dit déjà le canal. */
const sansCanal = (t: string) => fournisseurDuFil(t) || t;
/** Titre du fil avec le même séparateur partout : « Interne · Elmotec », « Privé · Elmotec », « Général ». */
export const titreFil = (f?: { canal: string; titre?: string }) =>
  !f ? 'Fil' : f.canal === 'GENERAL' ? traduire('Général') : `${traduire(f.canal === 'PRIVE' ? 'Privé' : 'Interne')} · ${fournisseurDuFil(f.titre)}`;
/** Règle du canal, rappelée une fois en gris au-dessus du fil (25/11 : ex-encadrés jaunes). */
export const REGLE_CANAL: Record<string, string> = {
  GENERAL: 'Canal général : lu par tous les fournisseurs invités ; en lecture seule après la date limite. Les messages ne se modifient ni ne se suppriment.',
  PRIVE: 'Canal privé : après la présélection, seul le fil du fournisseur présélectionné reste ouvert. Les messages ne se modifient ni ne se suppriment.',
  INTERNE: 'Canal interne Orvaine : jamais transmis au fournisseur. Les messages ne se modifient ni ne se suppriment.',
};

// 25 · Messagerie (3 canaux)
export function Messagerie() {
  const [params, setParams] = useSearchParams();
  const rfqs = useDonnees<any[]>('/interne/rfq');
  const rfq = params.get('rfq') ?? '';
  useEffect(() => {
    const publiees = rfqs.data?.filter((r) => r.statut !== 'BROUILLON') ?? [];
    if (!rfq && publiees.length) setParams({ rfq: String(publiees[0].rfq_id) });
  }, [rfq, rfqs.data, setParams]);
  const fils = useDonnees<any>(rfq ? `/interne/rfq/${rfq}/fils` : null);
  const [fil, setFil] = useState<{ canal: string; offre_id: number | null } | null>(null);
  // N32 (18/11) : l'adresse peut désigner le fil à ouvrir (&canal=PRIVE&offre=12), depuis le panneau de discussion
  useEffect(() => {
    if (!fils.data) { setFil(null); return; }
    const canal = params.get('canal'); const offre = Number(params.get('offre')) || null;
    const voulu = fils.data.fils.find((f: any) => f.canal === canal && (f.offre_id ?? null) === offre);
    setFil(voulu ? { canal: voulu.canal, offre_id: voulu.offre_id } : { canal: 'GENERAL', offre_id: null });
  }, [fils.data?.rfq?.rfq_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chemin = fil && rfq ? `/interne/rfq/${rfq}/messages?canal=${fil.canal}${fil.offre_id ? `&offre=${fil.offre_id}` : ''}` : null;
  const messages = useDonnees<any[]>(chemin);
  const { session } = useSession();
  const actuel = fils.data?.fils.find((f: any) => f.canal === fil?.canal && f.offre_id === fil?.offre_id);
  // v1.30 · Le fil affiché est marqué lu ; la liste des fils est relue pour effacer sa pastille
  useMarquerLu(rfq && fil ? `/interne/rfq/${rfq}/fils/lecture` : null, fil ? { canal: fil.canal, ...(fil.offre_id ? { offre_id: fil.offre_id } : {}) } : null,
    Number(actuel?.non_lus ?? 0), messages.data ? messages.data.length : null, fils.recharger);
  const regard = regardFil(actuel, fils.data?.rfq);
  return (
    <Coque fil={`Messagerie${fils.data ? ' / ' + nomme(fils.data.rfq.package_nom, fils.data.rfq.numero_rfq, 40) : ''}`}>
      <Titre titre={`${traduire('Messagerie')}${fils.data ? ' · ' + nomme(fils.data.rfq.package_nom, fils.data.rfq.numero_rfq) : ''}`} sous="Un fil par consultation : général, privé par fournisseur, interne Orvaine." />
      <div className="picker">
        <label className="picker-champ"><span>Consultation</span><select value={rfq} onChange={(e) => setParams({ rfq: e.target.value })}>
          {!rfqs.data?.some((r) => r.statut !== 'BROUILLON') && <option value="">Aucune consultation publiée</option>}
          {/* 25/11 : statut et date limite dans le libellé, les consultations d'un même package ne se distinguaient que par leur numéro */}
          {rfqs.data?.filter((r) => r.statut !== 'BROUILLON').map((r) => <option key={r.rfq_id} value={r.rfq_id}>{[nomme(r.package_nom, r.numero_rfq, 40), statutRfq(r.statut, r.date_limite_passee)[0], r.date_limite ? `${traduire('limite')} ${date(r.date_limite)}` : null].filter(Boolean).join(' · ')}</option>)}
        </select></label>
      </div>
      {rfqs.data && !rfqs.data.some((r) => r.statut !== 'BROUILLON') && <Notice>Aucune consultation publiée sur vos projets : la messagerie s’ouvre avec la publication d’une RFQ.</Notice>}
      {rfq && (
        <Charge d={fils}>
          {(x: any) => (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: 20 }} className="messagerie">
              <Panel titre="Fils">
                {/* 22/11 (retour d'Axel) : trois onglets Général, Privé, Interne au lieu d'une longue liste ; non lus additionnés par onglet */}
                {(() => {
                  const onglets = ONGLETS_FILS.filter(([c]) => x.fils.some((f: any) => f.canal === c));
                  const actif = fil?.canal ?? onglets[0]?.[0];
                  const deCanal = (c: string) => x.fils.filter((f: any) => f.canal === c);
                  return (
                    <>
                      <div className="tabs onglets-fils" role="tablist" aria-label={traduire('Canaux de la consultation')}>
                        {onglets.map(([c, l]) => (
                          <button key={c} type="button" role="tab" aria-selected={actif === c} className={actif === c ? 'active' : ''}
                            onClick={() => { const p = deCanal(c)[0]; if (p && actif !== c) setFil({ canal: p.canal, offre_id: p.offre_id }); }}>
                            {traduire(l)}<NonLus n={deCanal(c).reduce((s: number, f: any) => s + Number(f.non_lus ?? 0), 0)} />
                          </button>
                        ))}
                      </div>
                      {deCanal(actif).length > 1 && deCanal(actif).map((f: any) => (
                        <button key={`${f.canal}-${f.offre_id}`} className={`fil ${fil?.canal === f.canal && fil?.offre_id === f.offre_id ? 'choisi' : ''}`} onClick={() => setFil({ canal: f.canal, offre_id: f.offre_id })}>
                          <strong className="flex" style={{ justifyContent: 'space-between' }}>{sansCanal(f.titre)}<NonLus n={f.non_lus} /></strong><small>{f.sous_titre} · {nbMessages(f.nb)}{f.ouvert ? '' : ` · ${traduire('fermé')}`}</small>
                        </button>
                      ))}
                      {deCanal(actif).length === 1 && <div className="pad-sm tag">{deCanal(actif)[0].sous_titre} · {nbMessages(deCanal(actif)[0].nb)}{deCanal(actif)[0].ouvert ? '' : ` · ${traduire('fermé')}`}</div>}
                    </>
                  );
                })()}
              </Panel>
              <Panel className={regard.interne ? 'fil-interne' : ''} titre={titreFil(actuel)} droite={actuel && <Badge c={actuel.ouvert ? 'green' : 'gray'}>{actuel.ouvert ? 'Ouvert' : 'Fermé'}</Badge>}>
                {fil && <InfoFil>{REGLE_CANAL[fil.canal]}</InfoFil>}
                <Charge d={messages} attente={<ChargementFil />}>
                  {(liste) => (
                    <Fil messages={liste} moiId={session?.compte.id} ecriture={!!actuel?.ouvert} visibilite={regard.visibilite} libelleEnvoi={regard.envoi} ferme={regard.ferme}
                      telechargement={(f) => `/interne/pieces-jointes/${f}/fichier`}
                      citables={fil ? `/interne/rfq/${rfq}/citables?canal=${fil.canal}` : null} telechargementCitation={(r) => `/interne/revisions/${r}/fichier`}
                      envoyer={async (contenu, fichier, citations) => { const r = await api('POST', `/interne/rfq/${rfq}/messages`, formulaire({ canal: fil!.canal, offre_id: fil!.offre_id, contenu, citations: champCitations(citations) }, fichier)); messages.recharger(); fils.recharger(); return r; }} />
                  )}
                </Charge>
              </Panel>
            </div>
          )}
        </Charge>
      )}
    </Coque>
  );
}

// 27 · Journal d'audit (PM du projet) et journal global (ADM, sans contenu métier)
export function Journal({ adm = false }: { adm?: boolean }) {
  const { session } = useSession();
  // v1.23 · E-147 : le PM et l'ING lisent le journal de leurs projets
  const projetsPm = session?.affectations.filter((a) => a.role === 'PM' || a.role === 'ING') ?? [];
  const [projet, setProjet] = useState(projetsPm[0] ? String(projetsPm[0].projet_id) : '');
  const [categorie, setCategorie] = useState<'METIER' | 'TECHNIQUE'>('METIER');
  const [annoter, setAnnoter] = useState<any>(null);
  const [texte, setTexte] = useState('');
  const [objet, setObjet] = useState('');
  const [personne, setPersonne] = useState('');
  const [jours, setJours] = useState('7');
  // US-26, TR-36 : filtre par type d'action (PM, ING, ADM) ; l'ADM filtre aussi par projet et par personne
  const [action, setAction] = useState('');
  const [projetAdm, setProjetAdm] = useState('');
  const filtres = new URLSearchParams({ jours, categorie, ...(objet ? { objet } : {}), ...(personne ? { personne } : {}), ...(action ? { action } : {}), ...(adm && projetAdm ? { projet: projetAdm } : {}) }).toString();
  const d = useDonnees<any>(adm ? `/interne/admin/journal?${filtres}` : projet ? `/interne/projets/${projet}/journal?${filtres}` : null);
  const projetsAdm = useDonnees<any[]>(adm ? '/interne/admin/projets' : null);
  const comptesAdm = useDonnees<any[]>(adm ? '/interne/admin/utilisateurs?type=internes' : null);
  const fournisseursAdm = useDonnees<any[]>(adm ? '/interne/admin/utilisateurs?type=fournisseurs' : null);
  const personnesAdm = [...(comptesAdm.data ?? []), ...(fournisseursAdm.data ?? [])].map((c: any) => ({ utilisateur_id: c.utilisateur_id, nom: `${c.prenom ? `${c.prenom} ` : ''}${c.nom}` }));
  const actions: string[] = d.data?.actions ?? Object.keys(ACTION);
  const { occupe, executer } = useAction();
  const evenements = adm ? d.data : d.data?.evenements;
  const personnes = new Map<string, string>((d.data?.personnes ?? []).map((p: any) => [String(p.utilisateur_id), p.nom]));
  return (
    <Coque fil={adm ? 'Administration / Journal d’audit' : 'Traçabilité / Journal d’audit'}>
      <Titre titre="Journal d’audit" sous={adm ? 'Qui, quand, quelle action, sur quel objet · sans le contenu métier (l’ADM n’a pas accès au contenu des projets)' : 'Toutes les écritures et consultations du projet · non modifiable · nominatif pour PM et ADM'}
        actions={!adm && projet && <Btn occupe={occupe} onClick={() => void executer(() => exporter(`/interne/projets/${projet}/journal.csv?${filtres}`, `journal_projet_${projet}.csv`), 'Export téléchargé (lui-même journalisé)')}>Exporter (journalisé)</Btn>} />
      {!adm && !projetsPm.length ? <Notice>Le journal d’un projet est consultable par son PM et ses ingénieurs (et par l’ADM).</Notice> : (
        <>
          <div className="panel pad flex">
            {!adm && <select className="cell" style={{ width: 'auto' }} aria-label="Projet" value={projet} onChange={(e) => setProjet(e.target.value)}>{projetsPm.map((p) => <option key={p.projet_id} value={p.projet_id}>Projet : {p.code_projet}</option>)}</select>}
            <select className="cell" style={{ width: 'auto' }} aria-label="Objet" value={objet} onChange={(e) => setObjet(e.target.value)}>
              <option value="">Objet : tous</option>{(d.data?.objets ?? ['projet', 'package', 'composant', 'document', 'revision_document', 'rfq', 'offre', 'version_offre', 'decision', 'commande', 'message', 'utilisateur', 'affectation', 'fichier']).map((o: string) => <option key={o} value={o}>{o}</option>)}
            </select>
            {adm && <select className="cell" style={{ width: 'auto' }} aria-label="Projet" value={projetAdm} onChange={(e) => setProjetAdm(e.target.value)}><option value="">Projet : tous</option>{projetsAdm.data?.map((p: any) => <option key={p.projet_id} value={p.projet_id}>{p.nom ? `${p.nom} (${p.code_projet})` : p.code_projet}</option>)}</select>}
            <select className="cell" style={{ width: 'auto' }} aria-label="Personne" value={personne} onChange={(e) => setPersonne(e.target.value)}><option value="">Personne : toutes</option>{(adm ? personnesAdm : d.data?.personnes ?? []).map((p: any) => <option key={p.utilisateur_id} value={p.utilisateur_id}>{p.nom}</option>)}</select>
            <select className="cell" style={{ width: 'auto' }} aria-label="Type d’action" value={action} onChange={(e) => setAction(e.target.value)}><option value="">Action : toutes</option>{(action && !actions.includes(action) ? [...actions, action] : actions).map((a) => <option key={a} value={a}>{ACTION[a] ?? a}</option>)}</select>
            <select className="cell" style={{ width: 'auto' }} aria-label="Période" value={jours} onChange={(e) => setJours(e.target.value)}>
              <option value="1">Période : 24 heures</option><option value="7">Période : 7 jours</option><option value="30">Période : 30 jours</option><option value="365">Période : 1 an</option>
            </select>
          </div>
          <Onglets items={[['METIER', 'Journal métier'], ['TECHNIQUE', 'Journal technique']]} actif={categorie} surChoix={setCategorie} />
          <Panel titre={categorie === 'METIER' ? 'Actions qui comptent pour le dossier' : 'Activité technique (consultations, téléchargements, fichiers)'}
            droite={evenements && <span className="tag">{pluriel(evenements.length, 'événement(s)')}{evenements.length >= 200 ? ' (200 plus récents)' : ''}</span>}>
            <Charge d={d}>
              {() => (
                <Table entetes={adm ? ['Date', 'Personne', 'Action', 'Objet', 'Projet', 'Annotations', ''] : ['Date', 'Personne', 'Action', 'Objet', 'Détail (avant → après)', 'Annotations de l’ADM']} lignes={evenements} cle={(e: any) => e.journal_id} vide="Aucun événement sur la période."
                  rendu={(e: any) => [dateHeure(e.horodatage), <>{e.personne}{e.role && e.role !== 'ING' && e.role !== 'PM' ? ` (${e.role})` : ''}</>, ACTION[e.action] ?? e.action, objetJournal(e, categorie === 'METIER'),
                    adm ? e.code_projet ?? '—' : <span className="diff">{resumer(e, categorie === 'METIER', personnes)}</span>,
                    e.annotations?.length ? <>{e.annotations.map((n: any, i: number) => <small key={i} style={{ display: 'block' }}>{n.texte} · {n.par}, {dateHeure(n.le)}</small>)}</> : '—',
                    ...(adm ? [<Btn k="small" onClick={() => { setTexte(''); setAnnoter(e); }}>Annoter</Btn>] : [])]} />
              )}
            </Charge>
          </Panel>
          {annoter && (
            <Dialogue titre="Annoter l’entrée du journal" surFermer={() => setAnnoter(null)}
              onSubmit={() => void executer(() => api('POST', `/interne/admin/journal/${annoter.journal_id}/annotations`, { texte }), 'Annotation ajoutée').then((r) => { if (r) { setAnnoter(null); d.recharger(); } })}
              actions={<><Btn onClick={() => setAnnoter(null)}>Annuler</Btn><button type="submit" className="btn primary" disabled={occupe || texte.trim().length < 5}>Ajouter l’annotation</button></>}>
              <Notice>L’entrée d’origine ne change jamais (D-26) : l’annotation s’ajoute à côté, avec votre nom et la date. Elle ne se modifie ni ne se supprime.</Notice>
              <Champ label="Annotation (correction ou complément)"><textarea required rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} /></Champ>
            </Dialogue>
          )}
        </>
      )}
    </Coque>
  );
}

const ACTION: Record<string, string> = {
  INSERT: 'Création', UPDATE: 'Modification', DELETE: 'Suppression', CONSULTATION: 'Consultation', RECHERCHE: 'Recherche', TELECHARGEMENT: 'Téléchargement', EXPORT: 'Export',
  RENOMMAGE: 'Renommage', ANNULATION: 'Annulation', SUPPRESSION: 'Suppression motivée', REACTIVATION: 'Réactivation', ANONYMISATION: 'Anonymisation',
};
const IGNORES = new Set(['cree_le', 'tag_norm', 'designation_norm', 'reference_norm', 'valeur_norm', 'numero_norm']);

// 25/11 (revue UX, point 4) : le journal métier se lit sans connaître la base. Nom de l'objet et du champ en français,
// statut en clair, date au format belge, personne nommée, « vide » au lieu d'une valeur absente.
// Le journal technique garde les noms bruts : il sert au diagnostic.
const OBJET: Record<string, string> = {
  projet: 'Projet', package: 'Package', composant: 'Composant', document: 'Document', revision_document: 'Révision de document', rfq: 'RFQ', offre: 'Offre',
  version_offre: 'Version d’offre', decision: 'Décision', commande: 'Commande', message: 'Message', utilisateur: 'Utilisateur', affectation: 'Affectation',
  fichier: 'Fichier', commentaire_document: 'Commentaire sur un document', reponse_commentaire: 'Réponse à un commentaire', note: 'Note', critere: 'Critère',
};
const CHAMP: Record<string, string> = {
  statut: 'statut', valide_par: 'validé par', valide_le: 'validé le', corrige_par: 'corrigé par', corrige_le: 'corrigé le', clos_par: 'clos par', clos_le: 'clos le',
  cree_par: 'créé par', modifie_le: 'modifié le', modifie_par: 'modifié par', publiee_le: 'publiée le', date_limite: 'date limite', motif: 'motif', note: 'note',
  justification: 'justification', poids: 'poids', libelle: 'libellé', reference: 'référence', titre: 'titre', nom: 'nom', tag: 'tag', numero: 'numéro',
  canal: 'canal', etape: 'étape', type_decision: 'type de décision', code_projet: 'code projet', code_package: 'code package', statut_antivirus: 'antivirus',
  indice_revision: 'indice', en_vigueur: 'en vigueur', actif: 'actif', designation: 'désignation', budget_min_eur: 'budget min', budget_max_eur: 'budget max',
};
const STATUTS_OBJET: Record<string, Record<string, string | [string, ...unknown[]]>> = {
  commentaire_document: STATUT_COMMENTAIRE, document: STATUT_DOC, revision_document: STATUT_DOC, offre: STATUT_OFFRE, package: STATUT_PACKAGE,
  decision: STATUT_DECISION, fichier: STATUT_FICHIER,
};
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Objet du journal : « Commentaire sur un document n° 1 » (métier) ou « commentaire_document #1 » (technique). */
export const objetJournal = (e: any, lisible: boolean) => lisible
  ? `${traduire(OBJET[e.objet_type] ?? e.objet_type)}${e.objet_id ? ` n° ${e.objet_id}` : ''}`
  : `${e.objet_type}${e.objet_id ? ` #${e.objet_id}` : ''}`;

/** Valeur d'un champ, lisible : « vide », date belge, oui/non, nom de la personne, statut en clair. */
function valeurLisible(k: string, v: unknown, objet: string, personnes: Map<string, string>): string {
  if (v === undefined || v === null || v === '') return traduire('vide');
  if (typeof v === 'boolean') return traduire(v ? 'oui' : 'non');
  if (typeof v === 'string' && ISO.test(v)) return dateHeure(v);
  if (k.endsWith('_par') && personnes.has(String(v))) return personnes.get(String(v))!;
  if (k === 'statut' && typeof v === 'string') { const s = STATUTS_OBJET[objet]?.[v]; if (s) return Array.isArray(s) ? s[0] : s; }
  return court(v);
}

export function resumer(e: any, lisible = false, personnes = new Map<string, string>()): string {
  if (e.action === 'RECHERCHE') return `« ${e.objet_id} »`;
  const av = e.details?.avant;
  const ap = e.details?.apres;
  const champ = (k: string) => (lisible ? traduire(CHAMP[k] ?? k.replace(/_/g, ' ')) : k);
  const val = (k: string, v: unknown) => (lisible ? valeurLisible(k, v, e.objet_type, personnes) : court(v));
  if (e.action === 'UPDATE' && av && ap) {
    const diff = Object.keys(ap).filter((k) => !IGNORES.has(k) && JSON.stringify(av[k]) !== JSON.stringify(ap[k]));
    return diff.map((k) => `${champ(k)} : ${val(k, av[k])} → ${val(k, ap[k])}`).join(' ; ') || '—';
  }
  if (e.action === 'INSERT' && ap) {
    const cles = ['statut', 'tag', 'reference', 'numero', 'canal', 'etape', 'decision', 'type_decision', 'nom', 'code_projet', 'code_package', 'statut_antivirus'].filter((k) => ap[k] != null);
    return cles.map((k) => `${champ(k)} : ${val(k, ap[k])}`).join(' ; ') || '—';
  }
  return '—';
}
const court = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > 60 ? s.slice(0, 57) + '…' : String(s); };
