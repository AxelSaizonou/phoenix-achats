import { FormEvent, useEffect, useState } from 'react';
import { corpsVerifie } from '../contrat';
import { IconArrowLeft } from '@tabler/icons-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, lire } from '../api';
import { Coque } from '../coque';
import { date, dateHeure, euros, exigence, nomme, STATUT_ALIAS, STATUT_DOC, TYPE_ALIAS, pluriel } from '../libelles';
import { t } from '../langue';
import { projetMemorise } from '../acces';
import type { ChampDe, Corps } from '../contrat';
import { lireMontant } from '../montants';
import { lireTag } from '../nomenclature';
import { useSession } from '../session';
import { Badge, BadgeTable, Btn, Champ, ChampNombre, Charge, Dialogue, Notice, Panel, St, Table, Telecharger, Titre, useAction, useDonnees } from '../ui';
import { ImportDatasheet, ImportListe } from './imports';

const memo = (cle: string) => { try { return localStorage.getItem(cle) ?? ''; } catch { return ''; } };
const retenir = (cle: string, v: string) => { try { localStorage.setItem(cle, v); } catch { /* indisponible */ } };

/** Choix du projet puis du package (projets affectés uniquement), mémorisé dans le navigateur. */
export function SelecteurPackage({ surChoix }: { surChoix: (p: { projetId: number; packageId: number; typePackage?: string | null } | null) => void }) {
  const { session } = useSession();
  const projets = session?.affectations ?? [];
  const [projet, setProjet] = useState(() => projetMemorise(projets));
  const [pkg, setPkg] = useState(memo('phoenix.package'));
  const fiche = useDonnees<any>(projet ? `/interne/projets/${projet}` : null);
  useEffect(() => {
    if (!projet && projets.length) setProjet(String(projets[0].projet_id));
  }, [projet, projets]);
  useEffect(() => {
    const liste = fiche.data?.packages ?? [];
    if (!liste.length) { surChoix(null); return; }
    const ok = liste.find((x: any) => String(x.package_id) === pkg) ?? liste[0];
    if (String(ok.package_id) !== pkg) setPkg(String(ok.package_id));
    surChoix({ projetId: Number(projet), packageId: ok.package_id, typePackage: ok.type_package });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiche.data, pkg]);
  if (!projets.length) return <Notice>Vous n’êtes affecté à aucun projet : l’ADM gère les affectations.</Notice>;
  return (
    <div className="picker">
      {/* 19/11 (retour d'Axel) : un seul libellé « Projet », comme pour « Package » */}
      <Champ label="Projet">
        <select value={projet} onChange={(e) => { setProjet(e.target.value); retenir('phoenix.projet', e.target.value); }}>
          {projets.map((p) => <option key={p.projet_id} value={p.projet_id}>{p.code_projet} · {p.nom}</option>)}
        </select>
      </Champ>
      <Champ label="Package">
        <select aria-label="Package" value={pkg} onChange={(e) => { setPkg(e.target.value); retenir('phoenix.package', e.target.value); }} disabled={!fiche.data?.packages.length}>
          {!fiche.data?.packages.length && <option>Aucun package</option>}
          {fiche.data?.packages.map((x: any) => <option key={x.package_id} value={x.package_id}>{x.code_package} · {x.nom}</option>)}
        </select>
      </Champ>
    </div>
  );
}

// 07 · Composants (menu)
export function Composants() {
  const [choix, setChoix] = useState<{ projetId: number; packageId: number; typePackage?: string | null } | null>(null);
  const { roleSur } = useSession();
  return (
    <Coque fil="Composants">
      <Titre titre="Composants" sous="Une ligne par tag physique. Le tag suit la convention maîtresse du projet ; les autres écritures sont des alias." />
      <SelecteurPackage surChoix={setChoix} />
      {choix ? <Panel><ComposantsPackage packageId={choix.packageId} projetId={choix.projetId} role={roleSur(choix.projetId)} typePackage={choix.typePackage} /></Panel> : <div className="etat vide">Choisissez un projet qui a au moins un package.</div>}
    </Coque>
  );
}

export function ComposantsPackage({ packageId, projetId, role, typePackage }: { packageId: number; projetId: number; role: string | null; typePackage?: string | null }) {
  const d = useDonnees<any[]>(`/interne/packages/${packageId}/composants`);
  const refs = useDonnees<any>('/interne/referentiels');
  const navigate = useNavigate();
  const [filtre, setFiltre] = useState('');
  const [ajout, setAjout] = useState(false);
  const gerer = role === 'ING' || role === 'PM';
  const lignes = d.data?.filter((k) => !filtre || k.type_composant === filtre);
  // A5 (E-111) : seuls les types de composant admis par le type du package sont proposés (liste de l'ADM, contrôlée par la base)
  const admis: string[] | null = typePackage && refs.data?.types_par_package
    ? refs.data.types_par_package.filter((x: any) => x.type_package === typePackage).map((x: any) => x.type_composant)
    : null;
  const typesProposes = (refs.data?.type_composant ?? []).filter((t: any) => !admis || admis.includes(t.code));
  useEffect(() => setFiltre(''), [packageId]); // le filtre ne propose que les types du package affiché
  return (
    <>
      <div className="panelhead">
        <h2>{d.data ? `${pluriel(d.data.length, 'composant(s)')}` : 'Composants'}</h2>
        <div className="flex">
          <select className="cell" style={{ width: 'auto' }} value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer par type">
            <option value="">Tous les types</option>
            {typesProposes.map((t: any) => <option key={t.code} value={t.code}>{t.libelle}</option>)}
          </select>
          {gerer && <ImportListe packageId={packageId} recharger={d.recharger} />}
          {gerer && <Btn k="primary" onClick={() => setAjout(true)}>+ Ajouter un composant</Btn>}
        </div>
      </div>
      <Charge d={d}>
        {() => (
          <Table entetes={['Référence', 'Tag client', 'Désignation', 'Type', 'Autres écritures', 'Datasheet en vigueur', 'Exigences', 'Documents', '']} lignes={lignes} cle={(k) => k.composant_id}
            vide="Aucun composant dans ce package." surClic={(k) => navigate(`/composants/${k.composant_id}`)}
            rendu={(k) => [
              <strong className="mono">{k.reference}</strong>, k.tag ?? <span className="muted">à ajouter</span>, k.designation, k.type_libelle ?? '—',
              <div className="chips">{k.alias.slice(0, 2).map((a: any) => <span className="chip" key={a.alias_id}>{a.valeur} · {TYPE_ALIAS[a.type]?.toLowerCase()}</span>)}{k.alias.length > 2 && <span className="chip">+{k.alias.length - 2}</span>}{!k.alias.length && <span className="muted">—</span>}</div>,
              k.datasheet ? <>{nomme(k.datasheet.titre, k.datasheet.reference)} rév. {k.datasheet.indice} <Badge c={k.datasheet.validee ? 'green' : 'amber'}>{k.datasheet.validee ? 'Validée 3/3' : `${k.datasheet.etapes}/3`}</Badge></> : <Badge c="red">Aucune</Badge>,
              k.nb_exigences, k.nb_documents, '↗',
            ]} />
        )}
      </Charge>
      {ajout && <NouveauComposant packageId={packageId} projetId={projetId} types={typesProposes} typePackage={typePackage} surFermer={() => setAjout(false)} surCree={() => { setAjout(false); d.recharger(); }} />}
    </>
  );
}

function NouveauComposant({ packageId, projetId, types, typePackage, surFermer, surCree }: { packageId: number; projetId: number; types: any[]; typePackage?: string | null; surFermer: () => void; surCree: () => void }) {
  const [f, setF] = useState({ tag: '', designation: '', type_composant: '' });
  const [aide, setAide] = useState<{ forme_normalisee: string; vide: boolean; existants: any[] } | null>(null);
  const { occupe, executer } = useAction();
  const navigate = useNavigate();
  // Aide à la saisie (R-DEV-15) : la base compare sur la forme normalisée (majuscules, espaces et tirets ignorés)
  useEffect(() => {
    if (!f.tag.trim()) { setAide(null); return; }
    const t = setTimeout(() => void lire(`/interne/composants/verification-tag?projet=${projetId}&tag=${encodeURIComponent(f.tag)}`).then(setAide).catch(() => setAide(null)), 250);
    return () => clearTimeout(t);
  }, [f.tag, projetId]);
  return (
    <Dialogue titre="Ajouter un composant" surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/packages/${packageId}/composants`, corpsVerifie<'/api/interne/packages/{id}/composants', 'post'>({ designation: f.designation, tag: f.tag.trim() || undefined, type_composant: f.type_composant })), (k: any) => `Composant ${k.reference} ajouté`).then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !!aide?.existants.length || aide?.vide}>Ajouter</button></>}>
      <Notice>La <b>référence</b> du composant est attribuée par Phoenix (<span className="mono">projet-package-numéro</span>). Le tag client est facultatif : il peut être ajouté plus tard, depuis la fiche du composant.</Notice>
      <Champ label="Tag client (facultatif, convention maîtresse du projet)" aide={aide && <>Forme comparée pour repérer un doublon : <span className="mono">{aide.forme_normalisee || '(vide)'}</span></>}>
        <input value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} placeholder="PM-110A" />
      </Champ>
      <AideTag valeur={f.tag} />
      {aide?.existants.length ? (
        <Notice k="err"><b>Aide à la saisie.</b> « {f.tag} » existe déjà sous l’écriture <b>{aide.existants[0].existant}</b> ({aide.existants[0].type === 'TAG' ? 'tag' : aide.existants[0].type.toLowerCase()}) : les tirets, espaces et majuscules sont ignorés pour l’unicité.{' '}
          <button className="lien" type="button" onClick={() => navigate(`/composants/${aide.existants[0].composant_id}`)}>Ouvrir ce composant ?</button></Notice>
      ) : null}
      <Champ label="Désignation" aide="Sans valeur technique : puissance, tension ou vitesse se saisissent dans les exigences du composant."><input required autoFocus value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="Moteur d’entraînement du ventilateur" /></Champ>
      <Champ label="Type" aide={typePackage ? `Obligatoire (« Autre » si inconnu). Types admis dans un package ${typePackage} : liste gérée par l’ADM.` : 'Obligatoire (« Autre » si inconnu).'}>
        <select required value={f.type_composant} onChange={(e) => setF({ ...f, type_composant: e.target.value })}>
          <option value="">Choisir un type</option>
          {types.filter((t) => t.actif).map((t) => <option key={t.code} value={t.code}>{t.libelle}</option>)}
        </select>
      </Champ>
    </Dialogue>
  );
}

// 08 · Fiche composant (ingénieur, PM) et 10 · Fiche composant (SAV, sans montants)
export function FicheComposant() {
  const { id } = useParams();
  const d = useDonnees(`/interne/composants/${id}`);
  const navigate = useNavigate();
  const [ajout, setAjout] = useState(false);
  const [ajoutTag, setAjoutTag] = useState(false);
  const { occupe, executer } = useAction();
  return (
    <Coque fil={<><Link to={d.data?.mon_role === 'SAV' ? '/recherche' : '/composants'}>{d.data?.mon_role === 'SAV' ? 'Recherche' : 'Composants'}</Link> / {d.data ? nomme(d.data.composant.package_nom, d.data.composant.code_package, 32) : '…'} / {d.data ? nomme(d.data.composant.designation, d.data.composant.tag ?? d.data.composant.reference, 40) : '…'}</>}>
      <button className="back" onClick={() => navigate(-1)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />Retour</button>
      <Charge d={d}>
        {(f: any) => {
          const k = f.composant;
          const sav = f.mon_role === 'SAV';
          const serie = f.ecritures.find((e: any) => e.type === 'SERIE');
          if (sav) {
            return (
              <>
                <Titre titre={`${k.tag ?? k.reference} · ${k.designation}`} sous={`${k.reference} · ${nomme(k.projet_nom, k.code_projet)} · ${nomme(k.package_nom, k.code_package)} · consultation en lecture seule (journalisée)`} actions={<Badge>Lecture seule</Badge>} />
                <div className="grid3">
                  {[['Fournisseur retenu', f.achat?.fournisseur ?? '—'], ['Commande', f.achat?.numero_commande ? `${f.achat.numero_commande} · ${date(f.achat.date_commande)}` : '—'], ['Numéro de série', serie?.valeur ?? '—']].map(([l, v]) => (
                    <div className="stat" key={l}><label>{l}</label><div className="num" style={{ fontSize: 20 }}>{v}</div></div>
                  ))}
                </div>
                <div style={{ height: 22 }} />
                <div className="grid2">
                  <Panel titre="Toutes les écritures"><Table entetes={['Écriture', 'Type']} lignes={f.ecritures} rendu={(e: any) => [<span className="mono">{e.valeur}</span>, TYPE_ALIAS[e.type] ?? e.type]} /></Panel>
                  <Panel titre="Documents validés">
                    <Table entetes={['Document', 'Révision', '']} lignes={f.documents} vide="Aucun document validé lié."
                      rendu={(x: any) => [<St t={x.titre} s={`${x.reference} · ${x.famille}`} />, x.indice_revision, <Telecharger chemin={`/interne/revisions/${x.revision_id}/fichier`} statut={x.statut_antivirus} />]} />
                  </Panel>
                </div>
                <Notice>Masqués pour le SAV : prix, montants de commande, budget, notes, échanges internes et offres non retenues.</Notice>
              </>
            );
          }
          return (
            <>
              <Titre titre={`${k.tag ?? k.reference} · ${k.designation}`} sous={`Référence ${k.reference} · ${nomme(k.projet_nom, k.code_projet)} · ${nomme(k.package_nom, k.code_package)} · type ${k.type_libelle ?? '—'}`} actions={<BadgeTable t={{ x: [k.statut_package === 'COMMANDE' ? 'Commandé' : k.statut_package === 'ATTRIBUE' ? 'Attribué' : 'Package ' + k.statut_package.toLowerCase().replace('_', ' '), k.statut_package === 'COMMANDE' ? 'green' : 'gray'] }} v="x" />} />
              <div className="detailgrid">
                <div>
                  <Panel titre="Toutes les écritures de ce composant" droite={<div className="flex">{!k.tag && <Btn k="primary" onClick={() => setAjoutTag(true)}>+ Tag client</Btn>}<Btn onClick={() => setAjout(true)}>+ Ajouter une écriture</Btn></div>}>
                    <Table entetes={['Écriture', 'Type', 'Source', 'Statut', '']} lignes={f.ecritures}
                      rendu={(e: any) => [
                        <strong className="mono">{e.valeur}</strong>, TYPE_ALIAS[e.type] ?? e.type, e.source ?? '—', <BadgeTable t={STATUT_ALIAS} v={e.statut} />,
                        e.alias_id ? <div className="flex">
                          {e.statut === 'A_CONTROLER' && (f.mon_role === 'ING' || f.mon_role === 'PM') && <Btn k="primary small" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/alias/${e.alias_id}/validation`), 'Écriture validée').then((r) => r && d.recharger())}>Valider</Btn>}
                          <Btn k="small" occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/alias/${e.alias_id}/desactivation`), 'Écriture désactivée (conservée)').then((r) => r && d.recharger())}>Désactiver</Btn>
                        </div> : '',
                      ]} />
                  </Panel>
                  <Panel titre="Exigences" droite={<Btn onClick={() => navigate(`/packages/${k.package_id}?onglet=exigences`)}>Gérer</Btn>}>
                    <Table entetes={['Caractéristique', 'Exigé', 'Non négociable', 'Source']} lignes={f.exigences} vide="Aucune exigence." classe={(e: any) => (e.actif ? '' : 'inactive')}
                      rendu={(e: any) => [<>{e.caracteristique_libelle}{!e.actif && <> <Badge>Inactive</Badge></>}<Interne e={e} /></>, exigence(e), e.critique ? <Badge c="red">Oui</Badge> : '—', e.source_reference ? `${e.source_reference} rév. ${e.source_indice}` : 'Saisie']} />
                  </Panel>
                </div>
                <div>
                  <Panel titre="Achat">
                    <div className="pad values" style={{ gridTemplateColumns: '1fr 1fr' }}>
                      <div><label>Fournisseur retenu</label><b>{f.achat?.fournisseur ?? '—'}</b></div>
                      <div><label>Commande</label><b>{f.achat?.numero_commande ?? '—'}</b></div>
                      <div><label>Date de commande</label><b>{date(f.achat?.date_commande)}</b></div>
                      <div><label>Prix normalisé</label><b>{euros(f.achat?.prix_normalise)}</b></div>
                    </div>
                  </Panel>
                  <Panel titre="Documents liés">
                    <Table entetes={['Document', 'Révision']} lignes={f.documents} vide="Aucun document lié." surClic={(x: any) => navigate(`/documents/${x.document_id}`)}
                      rendu={(x: any) => [<St t={x.titre} s={x.reference} />, <>{x.indice_revision ?? '—'} {x.origine === 'FOURNISSEUR' ? <BadgeTable t={STATUT_DOC} v={x.statut_validation} /> : <Badge c={x.revision_approuvee ? 'green' : 'amber'}>{x.revision_approuvee ? 'Validé' : 'En validation'}</Badge>}</>]} />
                  </Panel>
                </div>
              </div>
              {ajout && <NouvelleEcriture composantId={k.composant_id} surFermer={() => setAjout(false)} surCree={() => { setAjout(false); d.recharger(); }} />}
              {ajoutTag && <AjoutTag composantId={k.composant_id} surFermer={() => setAjoutTag(false)} surCree={() => { setAjoutTag(false); d.recharger(); }} />}
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}

function NouvelleEcriture({ composantId, surFermer, surCree }: { composantId: number; surFermer: () => void; surCree: () => void }) {
  const [f, setF] = useState<{ valeur: string; type_alias: ChampDe<'/api/interne/composants/{id}/alias', 'post', 'type_alias'> }>({ valeur: '', type_alias: 'CLIENT' });
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Ajouter une écriture" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/composants/${composantId}/alias`, corpsVerifie<'/api/interne/composants/{id}/alias', 'post'>(f)), 'Écriture ajoutée (à contrôler par un ingénieur)').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Ajouter</button></>}>
      <Champ label="Type d’écriture">
        <select value={f.type_alias} onChange={(e) => setF({ ...f, type_alias: e.target.value as ChampDe<'/api/interne/composants/{id}/alias', 'post', 'type_alias'> })}>
          {['CLIENT', 'EPC', 'ORVAINE', 'FOURNISSEUR', 'HISTORIQUE', 'SERIE'].map((t) => <option key={t} value={t}>{TYPE_ALIAS[t]}</option>)}
        </select>
      </Champ>
      <Champ label="Écriture" aide="Une écriture ne peut désigner qu’un seul composant du projet (majuscules, espaces et tirets ignorés)."><input required autoFocus value={f.valeur} onChange={(e) => setF({ ...f, valeur: e.target.value })} placeholder="HYD-PMP-0110A" /></Champ>
      {f.type_alias !== 'SERIE' && <AideTag valeur={f.valeur} />}
    </Dialogue>
  );
}

// E-98 : le tag de la convention maîtresse s'ajoute quand il est connu ; il ne remplace jamais un tag existant
function AjoutTag({ composantId, surFermer, surCree }: { composantId: number; surFermer: () => void; surCree: () => void }) {
  const [tag, setTag] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Ajouter le tag client" surFermer={surFermer} onSubmit={() => void executer(() => api('PATCH', `/interne/composants/${composantId}`, corpsVerifie<'/api/interne/composants/{id}', 'patch'>({ tag })), 'Tag ajouté').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Ajouter</button></>}>
      <Champ label="Tag (convention maîtresse du projet)" aide="Unique dans le projet (majuscules, espaces et tirets ignorés). Les autres écritures s’ajoutent comme alias."><input required autoFocus value={tag} onChange={(e) => setTag(e.target.value)} placeholder="PM-110A" /></Champ>
      <AideTag valeur={tag} />
    </Dialogue>
  );
}

/** Aperçu en direct d'un tag (E-66) : convention reconnue, sens de chaque partie, incohérences. */
function AideTag({ valeur }: { valeur: string }) {
  if (!valeur.trim()) return null;
  const l = lireTag(valeur);
  return (
    <div className="aide-tag" aria-live="polite" style={{ fontSize: 12, margin: '-4px 0 10px', lineHeight: 1.5 }}>
      {l.convention
        ? <><b>{l.convention}</b> · {l.parties.map((p, i) => <span key={i}>{i > 0 && ' · '}<span className="mono">{p.segment}</span> {p.sens}</span>)}</>
        : <span>Format attendu : {l.format}</span>}
      {l.avertissements.map((a, i) => <div key={i} style={{ color: '#9A3F12' }}>{a}</div>)}
    </div>
  );
}

// 09 · Recherche d'un composant par toute écriture
export function Recherche() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [saisie, setSaisie] = useState(q);
  useEffect(() => setSaisie(q), [q]);
  const d = useDonnees<any[]>(q.trim().length >= 2 ? `/interne/recherche?q=${encodeURIComponent(q)}` : null);
  const navigate = useNavigate();
  const exacts = d.data?.filter((r) => r.exact) ?? [];
  const partiels = d.data?.filter((r) => !r.exact) ?? [];
  const chercher = (e: FormEvent) => { e.preventDefault(); setParams(saisie.trim() ? { q: saisie.trim() } : {}); };
  const lignes = (l: any[]) => (
    <Table entetes={['Composant', 'Projet', 'Trouvé par', 'Écriture trouvée', '']} lignes={l} cle={(r) => r.composant_id} surClic={(r) => navigate(`/composants/${r.composant_id}`)}
      rendu={(r) => [<St t={r.tag ?? r.reference} s={`${r.reference} · ${r.designation}`} />, `${r.code_projet} · ${r.code_package}`, <Badge c={r.trouve_par === 'TAG' || r.trouve_par === 'REFERENCE PHOENIX' ? 'green' : 'blue'}>{libelleTrouvePar(r.trouve_par)}</Badge>, <span className="mono">{r.valeur_trouvee}</span>, <Btn k="primary small">Ouvrir la fiche</Btn>]} />
  );
  return (
    <Coque fil="Recherche">
      <Titre titre="Retrouver un composant" sous="Tapez n’importe quelle écriture : tag du client ou d’Orvaine, ancien tag, référence fournisseur, numéro de série, référence de document, numéro de commande, désignation." />
      <form className="panel pad" onSubmit={chercher} role="search">
        <div className="search" style={{ width: '100%', fontSize: 16, padding: 16 }}>⌕ <input aria-label="Écriture à rechercher" autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} style={{ fontSize: 16 }} placeholder="42pmp mtr 001" /></div>
        <div className="flex" style={{ marginTop: 12 }}><span className="tag">Exemples de formes acceptées :</span>{['ORV-2026-001-MOT-01-001', 'HYD-PMP-0110A', 'M201A', 'wendar w22 1001', 'ORV-DS-200-M-001', 'PO-MOT-01-001', 'pompe 160'].map((x) => <button type="button" className="chip" key={x} onClick={() => setParams({ q: x })}>{x}</button>)}</div>
      </form>
      {q.trim().length > 0 && q.trim().length < 2 && <Notice>Saisissez au moins 2 caractères.</Notice>}
      {d.chargement && <div className="etat"><span className="spin" />Recherche…</div>}
      {d.erreur && <Notice k="err">{d.erreur.message}</Notice>}
      {d.data && (
        <>
          <Panel titre={`${pluriel(exacts.length, 'résultat(s) exact(s)')}`} droite={<span className="tag">Majuscules, espaces et tirets ignorés · vos projets uniquement</span>}>{lignes(exacts)}</Panel>
          {partiels.length > 0 && <Panel titre="Correspondances partielles">{lignes(partiels)}</Panel>}
        </>
      )}
      <Notice>Chaque recherche est enregistrée dans le journal avec son auteur (US-24).</Notice>
    </Coque>
  );
}

function libelleTrouvePar(p: string) {
  if (p === 'TAG') return 'Tag';
  if (p === 'REFERENCE PHOENIX') return 'Référence Phoenix';
  if (p.startsWith('ALIAS ')) return TYPE_ALIAS[p.slice(6)] ?? p;
  if (p.startsWith('REFERENCE ')) return 'Référence ' + p.slice(10).toLowerCase();
  return { DOCUMENT: 'Document', COMMANDE: 'Commande', DESIGNATION: 'Désignation' }[p] ?? p;
}

// A6 (E-106) : suppression possible tant que la RFQ n'est pas publiée, avec confirmation et motif (gardé au journal par la base)
function SupprimerExigence({ exigence: e, surFermer, surFait }: { exigence: any; surFermer: () => void; surFait: () => void }) {
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Supprimer l’exigence" surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/exigences/${e.exigence_id}/suppression`, corpsVerifie<'/api/interne/exigences/{id}/suppression', 'post'>({ motif: motif.trim() })), 'Exigence supprimée : motif gardé au journal').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button type="submit" className="btn danger" disabled={occupe || motif.trim().length < 5}>Supprimer définitivement</button></>}>
      <p>Supprimer <b>{e.caracteristique_libelle}</b> ({exigence(e)}) du composant <b>{e.tag ?? e.reference}</b> ? Pour la garder en réserve, préférez « Désactiver ».</p>
      <Champ label="Motif (obligatoire)" aide="5 caractères au moins. Le journal garde le motif, l’auteur, la date et le contenu supprimé.">
        <textarea required autoFocus rows={3} value={motif} onChange={(ev) => setMotif(ev.target.value)} placeholder="Saisie en double, valeur reprise de la datasheet" />
      </Champ>
    </Dialogue>
  );
}

// Base v1.32 · ticket #109 : exigence interne, jamais envoyée au fournisseur
function Interne({ e }: { e: { visible_fournisseur?: boolean } }) {
  return e.visible_fournisseur === false
    ? <> <span title={t('Exigence interne : jamais envoyée au fournisseur (lettre RFQ, écarts), ni comparée.')}><Badge>{t('Interne')}</Badge></span></>
    : null;
}

/** v1.41 · E-172, usage 2 : source d'une exigence ; proposée par l'IA → phrase lue et page, à vérifier par l'ING ou le PM. */
function SourceExigence({ e }: { e: any }) {
  const doc = e.source_reference ? `${e.source_reference} rév. ${e.source_indice}` : null;
  if (e.methode !== 'IMPORT_IA') return <>{doc ?? 'Saisie'}</>;
  return (
    <>
      {doc}{' '}
      {e.ia_verifiee_le
        ? <span title={t('Vérifiée par {nom} le {quand}', { nom: e.ia_verifiee_par_nom ?? '', quand: dateHeure(e.ia_verifiee_le) })}><Badge c="green">{t('IA, vérifiée')}</Badge></span>
        : <span title={t('Proposée par l’IA : comparez avec la phrase lue avant de la vérifier.')}><Badge c="amber">{t('IA, à vérifier')}</Badge></span>}
      <small className="muted" style={{ display: 'block', maxWidth: 360 }}>« {e.ia_citation} » (p. {e.ia_page})</small>
    </>
  );
}

// 13 · Exigences techniques du package
export function ExigencesPackage({ packageId }: { packageId: number }) {
  const d = useDonnees<any>(`/interne/packages/${packageId}/exigences`);
  const composants = useDonnees<any[]>(`/interne/packages/${packageId}/composants`);
  const refs = useDonnees<any>('/interne/referentiels');
  // v1.32 : tolérance (valeur chiffrée, non négociable exclu) et exigence interne (jamais non négociable) ; la base refuse le reste
  const vide = { composant_id: '', caracteristique: '', operateur: 'EGAL', valeur: '', valeur_max: '', critique: false, tolerance: '', interne: false };
  const [f, setF] = useState(vide);
  const [filtre, setFiltre] = useState('');
  const [suppression, setSuppression] = useState<any>(null);
  const { occupe, executer } = useAction();
  const carac = refs.data?.caracteristique.find((c: any) => c.code === f.caracteristique);
  const action = (e: any, quoi: 'desactivation' | 'reactivation' | 'verification', message: string) =>
    void executer(() => api('POST', `/interne/exigences/${e.exigence_id}/${quoi}`), message).then((r) => r && d.recharger());
  const ajouter = async () => {
    const num = lireMontant;
    const corps: Corps<'/api/interne/composants/{id}/exigences', 'post'> = { caracteristique: f.caracteristique, operateur: (carac?.type_valeur === 'TEXTE' ? 'EGAL' : f.operateur) as Corps<'/api/interne/composants/{id}/exigences', 'post'>['operateur'], critique: f.critique };
    if (carac?.type_valeur === 'TEXTE') corps.valeur_texte = f.valeur;
    else if (f.operateur === 'MAX') corps.valeur_max = num(f.valeur) ?? undefined;
    else { corps.valeur_min = num(f.valeur) ?? undefined; if (f.operateur === 'PLAGE') corps.valeur_max = num(f.valeur_max) ?? undefined; }
    if (carac?.type_valeur !== 'TEXTE' && !f.critique && f.tolerance.trim()) corps.tolerance_pct = num(f.tolerance) ?? undefined;
    corps.visible_fournisseur = !f.interne;
    const r = await executer(() => api('POST', `/interne/composants/${f.composant_id}/exigences`, corpsVerifie<'/api/interne/composants/{id}/exigences', 'post'>(corps)), 'Exigence ajoutée');
    if (r) { setF({ ...vide, composant_id: f.composant_id }); d.recharger(); }
  };
  return (
    <Charge d={d}>
      {(x) => (
        <>
          <div className="pad-sm">
            <Notice>Les exigences sont figées dès la publication de la RFQ. Une exigence « non négociable » non respectée rend l’offre incomplète tant que l’écart n’est pas levé.
              Avant la publication : <b>Désactiver</b> garde l’exigence (grisée, hors de la RFQ, réactivable) ; <b>Supprimer</b> l’efface, avec un motif gardé au journal.</Notice>
            {(() => {
              const n = x.exigences.filter((e: any) => e.actif && e.methode === 'IMPORT_IA' && !e.ia_verifiee_le).length;
              return n > 0 && !x.figees && (
                <Notice k="err">{t('{n} exigence(s) proposée(s) par l’IA à vérifier : la RFQ ne se publie pas avant. Comparez chaque valeur avec la phrase lue, puis « Vérifier » ; si elle est fausse, désactivez-la et saisissez la bonne.', { n })}</Notice>
              );
            })()}
            <div className="flex">
              <select className="cell" style={{ width: 'auto' }} value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer par composant">
                <option value="">Composant : tous</option>
                {composants.data?.map((k) => <option key={k.composant_id} value={k.tag ?? k.reference}>{nomme(k.designation, k.tag ?? k.reference)}</option>)}
              </select>
              <ImportDatasheet packageId={packageId} recharger={d.recharger} />
            </div>
          </div>
          <Table entetes={['Composant', 'Caractéristique', 'Exigé', 'Non négociable', 'Source', 'État', '']} lignes={x.exigences.filter((e: any) => !filtre || (e.tag ?? e.reference) === filtre)} vide="Aucune exigence."
            cle={(e: any) => e.exigence_id} classe={(e: any) => (e.actif ? '' : 'inactive')}
            rendu={(e: any) => [<St t={e.tag ?? e.reference} s={e.designation} />, <>{e.caracteristique_libelle}<Interne e={e} /></>, exigence(e), e.critique ? <Badge c="red">Oui</Badge> : '—', <SourceExigence e={e} />,
              e.actif ? <Badge c="green">Active</Badge> : <Badge>Inactive</Badge>,
              !x.figees ? <div className="flex">
                {e.actif && e.methode === 'IMPORT_IA' && !e.ia_verifiee_le
                  && <Btn k="primary small" occupe={occupe} onClick={() => action(e, 'verification', t('Exigence vérifiée : votre nom et l’heure sont gardés'))}>{t('Vérifier')}</Btn>}
                {e.actif
                  ? <Btn k="small" occupe={occupe} onClick={() => action(e, 'desactivation', 'Exigence désactivée (conservée, hors de la RFQ)')}>Désactiver</Btn>
                  : <Btn k="small" occupe={occupe} onClick={() => action(e, 'reactivation', 'Exigence réactivée')}>Réactiver</Btn>}
                <Btn k="danger small" onClick={() => setSuppression(e)}>Supprimer</Btn>
              </div> : '']} />
          {suppression && <SupprimerExigence exigence={suppression} surFermer={() => setSuppression(null)} surFait={() => { setSuppression(null); d.recharger(); }} />}
          {x.figees ? <div className="pad-sm"><Badge c="amber">Exigences figées : RFQ publiée</Badge></div> : (
            <div className="pad" style={{ borderTop: '1px solid var(--line)' }}>
              <h3>Nouvelle exigence</h3>
              <div className="flex">
                <select className="cell" style={{ width: 'auto' }} value={f.composant_id} onChange={(e) => setF({ ...f, composant_id: e.target.value })} aria-label="Composant">
                  <option value="">Composant…</option>{composants.data?.map((k) => <option key={k.composant_id} value={k.composant_id}>{nomme(k.designation, k.tag ?? k.reference)}</option>)}
                </select>
                <select className="cell" style={{ width: 'auto' }} value={f.caracteristique} onChange={(e) => setF({ ...f, caracteristique: e.target.value, valeur: '', valeur_max: '' })} aria-label="Caractéristique">
                  <option value="">Caractéristique…</option>{refs.data?.caracteristique.filter((c: any) => c.actif).map((c: any) => <option key={c.code} value={c.code}>{c.libelle}{c.unite ? ` (${c.unite})` : ''}</option>)}
                </select>
                {carac?.type_valeur !== 'TEXTE' && (
                  <select className="cell" style={{ width: 'auto' }} value={f.operateur} onChange={(e) => setF({ ...f, operateur: e.target.value })} aria-label="Opérateur">
                    <option value="EGAL">égal</option><option value="MIN">minimum</option><option value="MAX">maximum</option><option value="PLAGE">plage</option>
                  </select>
                )}
                {carac?.type_valeur === 'TEXTE'
                  ? <input className="cell" style={{ width: 110 }} aria-label="Valeur" placeholder="IP66" value={f.valeur} onChange={(e) => setF({ ...f, valeur: e.target.value })} />
                  : <ChampNombre className="cell" style={{ width: 110 }} aria-label="Valeur" placeholder="valeur" valeur={f.valeur} surChange={(v) => setF({ ...f, valeur: v })} />}
                {f.operateur === 'PLAGE' && carac?.type_valeur !== 'TEXTE' && <ChampNombre className="cell" style={{ width: 110 }} aria-label="Maximum" placeholder="max" valeur={f.valeur_max} surChange={(v) => setF({ ...f, valeur_max: v })} />}
                <span className="tag">{carac?.unite ?? ''}</span>
                {carac?.type_valeur !== 'TEXTE' && !f.critique && (
                  <ChampNombre className="cell" style={{ width: 110 }} aria-label={t('Tolérance (%)')} placeholder="± %" valeur={f.tolerance} surChange={(v) => setF({ ...f, tolerance: v })} />
                )}
                <label className="checkline"><input type="checkbox" checked={f.critique} disabled={f.interne} onChange={(e) => setF({ ...f, critique: e.target.checked, tolerance: e.target.checked ? '' : f.tolerance })} /> Non négociable</label>
                <label className="checkline"><input type="checkbox" checked={f.interne} disabled={f.critique} onChange={(e) => setF({ ...f, interne: e.target.checked })} /> {t('Interne (jamais envoyée au fournisseur)')}</label>
                <Btn k="primary" occupe={occupe} disabled={!f.composant_id || !f.caracteristique || !f.valeur || (carac?.type_valeur !== 'TEXTE' && (lireMontant(f.valeur) === null || (f.operateur === 'PLAGE' && lireMontant(f.valeur_max) === null)))
                  || (f.tolerance.trim() !== '' && !((lireMontant(f.tolerance) ?? 0) > 0 && (lireMontant(f.tolerance) ?? 0) <= 50))} onClick={() => void ajouter()}>Ajouter</Btn>
              </div>
              {(() => {
                const k = composants.data?.find((c) => String(c.composant_id) === f.composant_id);
                if (!k) return null;
                const dejaSaisies = x.exigences.filter((e: any) => e.actif && (e.tag ?? e.reference) === (k.tag ?? k.reference)).map((e: any) => e.caracteristique);
                const codes = (refs.data?.caracteristiques_par_type ?? []).filter((c: any) => c.type_composant === k.type_composant && !dejaSaisies.includes(c.caracteristique)).map((c: any) => c.caracteristique);
                const proposees = (refs.data?.caracteristique ?? []).filter((c: any) => c.actif && codes.includes(c.code));
                return proposees.length > 0 && (
                  <div className="chips" style={{ marginTop: 12, alignItems: 'center' }}>
                    <span className="tag">Proposées pour ce composant :</span>
                    {proposees.map((c: any) => <button type="button" className="chip" key={c.code} onClick={() => setF({ ...f, caracteristique: c.code, valeur: '', valeur_max: '' })}>{c.libelle}{c.unite ? ` (${c.unite})` : ''}</button>)}
                  </div>
                );
              })()}
            </div>
          )}
        </>
      )}
    </Charge>
  );
}
