import { cloneElement, createContext, FormEvent, isValidElement, ReactElement, ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { api, ErreurApi, lire, nouvelleCleIdempotence, poserCleIdempotence, telecharger } from './api';
import { STATUT_FICHIER } from './libelles';
import { useQuery } from '@tanstack/react-query';
import { IconCheck, IconDownload, IconExclamationMark, IconX } from '@tabler/icons-react';
import { clientDonnees } from './donnees';
import { formaterMontant, formaterNombre } from './montants';
import { BoutonApercu, typeApercu } from './apercu';
import { t as traduire } from './langue';

// 22/11 · Traduction aux frontières : tout texte simple reçu par un composant commun passe par la langue choisie
// (langue.ts) ; un texte composé avec des données, ou absent du dictionnaire, reste tel quel.
export const tr = (x: ReactNode) => (typeof x === 'string' ? traduire(x) : x);

// ------------------------------------------------------------------ Données
/** Lecture d'une ressource : chargement, erreur, rechargement. `null` = ne rien charger. */
// Mise en cache par TanStack Query (voir donnees.ts) ; même contrat qu'avant pour les écrans.
export function useDonnees<T = any>(chemin: string | null) {
  const q = useQuery<T, ErreurApi>({
    queryKey: [chemin],
    enabled: !!chemin,
    queryFn: async () => {
      try { return await lire<T>(chemin!); } catch (e) { throw e instanceof ErreurApi ? e : new ErreurApi(0, String(e)); }
    },
  });
  const { refetch } = q;
  const recharger = useCallback(async () => { await refetch(); }, [refetch]);
  return { data: (q.data ?? null) as T | null, erreur: q.error ?? null, chargement: !!chemin && q.isPending, recharger };
}

// ------------------------------------------------------------------ Notifications (aucun faux succès : affichées après la réponse de l'API)
const ToastCtx = createContext<(m: string, err?: boolean) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [liste, setListe] = useState<{ id: number; m: string; err: boolean }[]>([]);
  const ajouter = useCallback((m: string, err = false) => {
    const id = Date.now() + Math.random();
    setListe((l) => [...l, { id, m, err }]);
    setTimeout(() => setListe((l) => l.filter((x) => x.id !== id)), err ? 9000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={ajouter}>
      {children}
      <div className="toast" role="status" aria-live="polite">
        {/* Seul moment de réussite animé (DESIGN.md, partie 5) : la commande enregistrée, fin du parcours d'achat */}
        {liste.map((t) => <div key={t.id} className={t.err ? 'err' : /^Commande .*enregistrée/.test(t.m) ? 'reussite' : ''}>{traduire(t.m)}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Action vers l'API : bouton occupé pendant l'appel, succès ou erreur affichés d'après la réponse réelle. */
export function useAction() {
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  // Clé d'idempotence (C41) : la même tant que l'utilisateur recommence la même action après une coupure ou une
  // erreur du serveur ; une nouvelle après un succès ou un refus, qui clôt l'action. Seuls les dépôts l'envoient.
  const cle = useRef(nouvelleCleIdempotence());
  const executer = useCallback(async <T,>(appel: () => Promise<T>, succes?: string | ((r: T) => string)): Promise<T | undefined> => {
    setOccupe(true);
    try {
      poserCleIdempotence(cle.current);
      const r = await appel();
      cle.current = nouvelleCleIdempotence();
      void clientDonnees.invalidateQueries(); // les écrans ouverts relisent ce qui a pu changer
      if (succes) toast(typeof succes === 'function' ? succes(r) : succes);
      return r;
    } catch (e) {
      const rejouable = !(e instanceof ErreurApi) || e.statut === 0 || e.statut >= 500 || e.code === 'IDEMPOTENCE_EN_COURS';
      if (!rejouable) cle.current = nouvelleCleIdempotence();
      toast(e instanceof ErreurApi ? e.message : 'Erreur inattendue', true);
      return undefined;
    } finally {
      poserCleIdempotence(undefined);
      setOccupe(false);
    }
  }, [toast]);
  return { occupe, executer };
}
export { api };

// ------------------------------------------------------------------ Composants de la maquette
type Couleur = 'green' | 'amber' | 'blue' | 'gray' | 'red';
export const Badge = ({ c = 'gray', children }: { c?: Couleur; children: ReactNode }) => <span className={`badge ${c}`}>{tr(children)}</span>;
export const BadgeTable = ({ t, v, suffixe }: { t: Record<string, [string, Couleur]>; v?: string | null; suffixe?: string }) => {
  if (!v) return <span className="muted">—</span>;
  const [l, c] = t[v] ?? [v, 'gray'];
  return <Badge c={c}>{l}{suffixe ? ` · ${suffixe}` : ''}</Badge>;
};
export const BadgeFichier = ({ statut, motif }: { statut?: string | null; motif?: string | null }) =>
  statut ? <Badge c={STATUT_FICHIER[statut]?.[1]}>{STATUT_FICHIER[statut]?.[0]}{statut === 'REJETE' && motif ? ` · ${motif}` : ''}</Badge> : <span className="muted">—</span>;

/** Fiche d'analyse antivirus d'un fichier (R-15) : moteur, date, empreinte, résultat et motif, tels que la base les a enregistrés. */
export type Analyse = { nom_origine?: string | null; empreinte_sha256?: string | null; statut_antivirus?: string | null; moteur_antivirus?: string | null; analyse_le?: string | null; motif_rejet?: string | null; chemin_stockage?: string | null };
export function FicheAnalyse({ f }: { f: Analyse }) {
  const [ouvert, setOuvert] = useState(false);
  const fermer = useCallback(() => setOuvert(false), []);
  const simule = (f.moteur_antivirus ?? '').startsWith('DEV-');
  return (
    <>
      <Btn k="small" onClick={() => setOuvert(true)}>Fiche d’analyse</Btn>
      {ouvert && (
        <Dialogue titre="Fiche d’analyse antivirus" surFermer={fermer} actions={<Btn onClick={fermer}>Fermer</Btn>}>
          <div className="values fiche-analyse">
            {f.nom_origine && <div><label>Fichier</label><b>{f.nom_origine}</b></div>}
            <div><label>Résultat</label><BadgeFichier statut={f.statut_antivirus} /></div>
            <div><label>Moteur</label><b>{f.moteur_antivirus ?? 'pas encore analysé'}</b></div>
            <div><label>Analysé le</label><b>{f.analyse_le ? new Date(f.analyse_le).toLocaleString('fr-BE') : '—'}</b></div>
            {f.statut_antivirus === 'REJETE' && <div><label>Motif du rejet</label><b>{f.motif_rejet}</b></div>}
            {f.empreinte_sha256 && <div className="pleine"><label>Empreinte SHA-256 (preuve que le fichier analysé est celui conservé)</label><b className="mono" style={{ wordBreak: 'break-all' }}>{f.empreinte_sha256}</b></div>}
            {/* 20/11 : l'adresse de stockage quitte la fiche du document pour cette fiche technique */}
            {f.chemin_stockage && <div className="pleine"><label>Adresse de stockage</label><b className="mono" style={{ wordBreak: 'break-all' }}>{f.chemin_stockage}</b></div>}
          </div>
          {simule && <Notice>Analyse de développement : contrôles locaux seulement, ce n’est pas un antivirus. En production, Defender for Storage ou ClamAV.</Notice>}
        </Dialogue>
      )}
    </>
  );
}

export function Btn({ k = '', children, occupe, ...p }: { k?: string; occupe?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`btn ${k}`} disabled={occupe || p.disabled} {...p}>
      {occupe && <span className="spin" aria-hidden />}{tr(children)}
    </button>
  );
}

/** Menu « Plus » (20/11) : actions rares ou lourdes rangées hors de la barre de titre. Échap ou clic dehors le ferment. */
export function MenuPlus({ items, libelle = 'Plus' }: { items: ([string, () => void, boolean?] | false | null | undefined)[]; libelle?: string }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const entrees = () => [...(zone.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])];
  // Clavier (WAI-ARIA, motif « menu button ») : focus sur la première entrée, flèches, Échap rend le focus au bouton
  useEffect(() => {
    if (!ouvert) return;
    entrees()[0]?.focus();
    const dehors = (e: MouseEvent) => { if (!zone.current?.contains(e.target as Node)) setOuvert(false); };
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOuvert(false); bouton.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const l = entrees(); const i = l.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus();
    };
    document.addEventListener('mousedown', dehors);
    document.addEventListener('keydown', touche);
    return () => { document.removeEventListener('mousedown', dehors); document.removeEventListener('keydown', touche); };
  }, [ouvert]);
  const actifs = items.filter((x): x is [string, () => void, boolean?] => !!x);
  if (!actifs.length) return null;
  return (
    <div className="menu-plus" ref={zone} onBlur={(e) => { if (!zone.current?.contains(e.relatedTarget as Node)) setOuvert(false); }}>
      <button ref={bouton} type="button" className="btn" aria-haspopup="menu" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>{tr(libelle)} <span aria-hidden>▾</span></button>
      {ouvert && (
        <div className="menu-compte" role="menu">
          {actifs.map(([texte, action, danger]) => (
            <button key={texte} type="button" role="menuitem" tabIndex={-1} className={danger ? 'danger' : undefined} onClick={() => { setOuvert(false); action(); }}>{tr(texte)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Titre({ titre, sous, actions }: { titre: ReactNode; sous?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="titlebar">
      <div><h1>{tr(titre)}</h1>{sous && <div className="sub">{tr(sous)}</div>}</div>
      {actions && <div className="flex">{actions}</div>}
    </div>
  );
}

export function Panel({ titre, droite, children, className = '' }: { titre?: ReactNode; droite?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`panel ${className}`}>
      {(titre || droite) && <div className="panelhead"><h2>{tr(titre)}</h2><div className="flex">{tr(droite)}</div></div>}
      {children}
    </div>
  );
}

/** Chiffres clés : libellé, valeur, précision (une bande continue, DESIGN.md partie 4). */
export function Stats({ items }: { items: [string, ReactNode, ReactNode][] }) {
  return (
    <div className="stats">
      {items.map(([l, n, s]) => (
        <div className="stat" key={l}><label>{tr(l)}</label><div className="num">{n}</div><small>{tr(s)}</small></div>
      ))}
    </div>
  );
}

export function Table<T>({ entetes, lignes, rendu, vide = 'Aucun élément.', cle, surClic, choisi, classe }: {
  entetes: ReactNode[]; lignes: T[] | null | undefined; rendu: (l: T) => ReactNode[]; vide?: ReactNode; cle?: (l: T) => string | number;
  surClic?: (l: T) => void; choisi?: (l: T) => boolean; classe?: (l: T) => string;
}) {
  if (!lignes?.length) return <div className="etat vide">{tr(vide)}</div>;
  return (
    <div style={{ overflow: 'auto' }}>
      <table>
        <thead><tr>{entetes.map((e, i) => <th key={i}>{tr(e)}</th>)}</tr></thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={cle ? cle(l) : i} className={`${surClic ? 'clic' : ''} ${choisi?.(l) ? 'choisi' : ''} ${classe?.(l) ?? ''}`} onClick={surClic ? () => surClic(l) : undefined}>
              {rendu(l).map((c, j) => <td key={j}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const St = ({ t, s }: { t: ReactNode; s?: ReactNode }) => <><strong>{tr(t)}</strong>{s && <small>{tr(s)}</small>}</>;
export const Notice = ({ k = '', children }: { k?: '' | 'ok' | 'err'; children: ReactNode }) => <div className={`notice ${k}`}>{tr(children)}</div>;

export function Onglets<T extends string>({ items, actif, surChoix }: { items: [T, string][]; actif: T; surChoix: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([v, l]) => <button key={v} role="tab" aria-selected={v === actif} className={v === actif ? 'active' : ''} onClick={() => surChoix(v)}>{tr(l)}</button>)}
    </div>
  );
}

export function Etapes({ items, courante }: { items: string[]; courante: number }) {
  return (
    <div className="steps">
      {items.map((s, i) => <div key={s} className={`step ${i < courante ? 'done' : i === courante ? 'now' : ''}`}><b>{i < courante ? <IconCheck size={13} stroke={2} aria-hidden /> : i + 1}</b>{tr(s)}</div>)}
    </div>
  );
}

export const Check = ({ k, t, r }: { k: 'y' | 'n' | 'w'; t: ReactNode; r?: ReactNode }) => (
  <div className="check"><span className={`i ${k}`} aria-hidden>{k === 'y' ? <IconCheck size={13} stroke={2} /> : k === 'n' ? <IconX size={13} stroke={2} /> : <IconExclamationMark size={13} stroke={2} />}</span><span>{tr(t)}</span><span className="r">{tr(r)}</span></div>
);
export const Tl = ({ k, t, s, ic }: { k: 'done' | 'now' | ''; t: ReactNode; s?: ReactNode; ic?: ReactNode }) => (
  <div className={`tl ${k}`}><span className="c">{ic ?? (k === 'done' ? <IconCheck size={13} stroke={2} aria-hidden /> : null)}</span><div><b>{tr(t)}</b><small>{tr(s)}</small></div></div>
);

/** Montant en euros lisible pendant la saisie (A4) : 1 000 000,50. La valeur reste une chaîne mise en forme ; lireMontant() la convertit. */
export function ChampMontant({ valeur, surChange, ...p }: { valeur: string; surChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input inputMode="decimal" autoComplete="off" value={valeur} onChange={(e) => surChange(formaterMontant(e.target.value))} {...p} />;
}

/** Grandeur technique lisible pendant la saisie (10 000 kg) ; lireMontant() la convertit. */
export function ChampNombre({ valeur, surChange, ...p }: { valeur: string; surChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input inputMode="decimal" autoComplete="off" value={valeur} onChange={(e) => surChange(formaterNombre(e.target.value))} {...p} />;
}

/**
 * Étiquette reliée à son champ (WCAG 1.3.1 et 4.1.2, contrôle axe du 12/11) : le champ reçoit un identifiant
 * s'il n'en a pas, l'étiquette le cite, l'aide est annoncée avec le champ (aria-describedby).
 * Un contenu qui n'est pas un seul élément (plusieurs champs) garde l'ancien comportement.
 */
export function Champ({ label, aide, children }: { label: ReactNode; aide?: ReactNode; children: ReactNode }) {
  const genere = useId();
  const seul = isValidElement(children) ? (children as ReactElement<{ id?: string; 'aria-describedby'?: string; required?: boolean }>) : null;
  const id = seul?.props.id ?? genere;
  const idAide = aide ? `${id}-aide` : undefined;
  const champ = seul ? cloneElement(seul, { id, 'aria-describedby': [seul.props['aria-describedby'], idAide].filter(Boolean).join(' ') || undefined }) : children;
  // R-10 (réunion du 16/11) : un champ obligatoire est marqué d'un astérisque ; l'attribut required le dit déjà aux lecteurs d'écran
  const obligatoire = seul?.props.required === true;
  return <div className="field"><label htmlFor={seul ? id : undefined}>{tr(label)}{obligatoire && <span className="obligatoire" aria-hidden> *</span>}</label>{champ}{aide && <span className="aide" id={idAide}>{tr(aide)}</span>}</div>;
}

// ------------------------------------------------------------------ États
export const Chargement = ({ texte = 'Chargement…' }: { texte?: string }) => <div className="etat" role="status"><span className="spin" aria-hidden />{tr(texte)}</div>;

export function Erreur({ erreur, recharger }: { erreur: ErreurApi; recharger?: () => void }) {
  if (erreur.statut === 403) {
    return <div className="refuse"><Notice k="err"><b>{traduire('Accès refusé.')}</b> {erreur.message}<br />{traduire('Si vous pensez devoir y accéder, demandez-le à votre PM ou à l’administrateur.')}</Notice></div>;
  }
  return (
    <Notice k="err">
      <b>{traduire(erreur.statut === 404 ? 'Introuvable.' : 'Erreur.')}</b> {erreur.message}{' '}
      {recharger && <button className="lien" onClick={recharger}>{traduire('Réessayer')}</button>}
    </Notice>
  );
}

/** Rend le contenu une fois les données chargées, ou l'état de chargement / d'erreur. */
export function Charge<T>({ d, children, attente }: { d: { data: T | null; erreur: ErreurApi | null; chargement: boolean; recharger: () => void }; children: (data: T) => ReactNode; attente?: ReactNode }) {
  if (d.erreur) return <Erreur erreur={d.erreur} recharger={d.recharger} />;
  if (d.data == null) return <>{attente ?? <Chargement />}</>;
  return <>{children(d.data)}</>;
}

// ------------------------------------------------------------------ Fenêtre de dialogue et confirmation
export function Dialogue({ titre, children, surFermer, actions, onSubmit }: { titre: ReactNode; children: ReactNode; surFermer: () => void; actions: ReactNode; onSubmit?: (e: FormEvent) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && surFermer();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [surFermer]);
  return (
    <div className="overlay" role="dialog" aria-modal aria-label={typeof titre === 'string' ? traduire(titre) : undefined} onMouseDown={(e) => e.target === e.currentTarget && surFermer()}>
      <form className="dlg" onSubmit={(e) => { e.preventDefault(); onSubmit?.(e); }}>
        <h2>{tr(titre)}</h2>
        {children}
        <div className="actions">{actions}</div>
      </form>
    </div>
  );
}

export function Confirmer({ titre, texte, libelle = 'Confirmer', danger, surOk, surFermer, occupe }: { titre: string; texte: ReactNode; libelle?: string; danger?: boolean; surOk: () => void; surFermer: () => void; occupe?: boolean }) {
  return (
    <Dialogue titre={titre} surFermer={surFermer} onSubmit={surOk} actions={<><Btn onClick={surFermer}>Annuler</Btn><button type="submit" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={occupe}>{occupe && <span className="spin" />}{tr(libelle)}</button></>}>
      <p>{tr(texte)}</p>
    </Dialogue>
  );
}

/** Bouton de téléchargement : grisé tant que le fichier n'est pas sain (R-DEV-10). */
/** Bouton de téléchargement ; `icone` : bouton compact, sans texte visible, nommé pour les lecteurs d'écran. */
// `page` (citation d'un PDF, base v1.27) : ajoutée au lien en #page=N, suivie par le lecteur PDF du navigateur quand il affiche le fichier
// 22/11 · Aperçu dans Phoenix (PDF et .xlsx), portail interne et portail fournisseur : bouton placé avant « Télécharger ».
// `nom` ou `mime` connus : l'aperçu n'est proposé que pour un format lisible ; inconnus : il est proposé, et la fenêtre
// dit « pas d'aperçu pour ce format » si le fichier est un DOCX ou un DWG. `apercu={false}` : bouton seul, comme avant.
export function Telecharger({ chemin, statut, libelle = 'Télécharger', icone, page, nom, mime, apercu = true }: { chemin: string; statut?: string | null; libelle?: string; icone?: boolean; page?: number; nom?: string | null; mime?: string | null; apercu?: boolean }) {
  const { occupe, executer } = useAction();
  const dispo = !statut || statut === 'SAIN';
  const avecApercu = apercu && statut !== 'REJETE' && (nom == null && mime == null ? true : typeApercu(nom, mime) !== null);
  const bouton = (
    <Btn k="small" occupe={occupe} disabled={!dispo} title={dispo ? undefined : statut === 'REJETE' ? 'Fichier rejeté par l’analyse' : 'Fichier en cours d’analyse antivirus'}
      aria-label={icone ? traduire(libelle) : undefined} onClick={(e) => { e.stopPropagation(); void executer(() => telecharger(chemin, page)); }}>
      {icone ? <IconDownload size={14} stroke={1.6} aria-hidden /> : libelle}
    </Btn>
  );
  if (!avecApercu) return bouton;
  return <span className="fichier-actions"><BoutonApercu chemin={chemin} statut={statut} titre={nom ?? libelle} page={page} icone={icone} />{bouton}</span>;
}

/** Indisponible : action visible mais non réalisable dans cette version, avec la raison. */
export function Indisponible({ children, raison }: { children: ReactNode; raison: string }) {
  const toast = useToast();
  return <button type="button" className="btn off" aria-disabled title={traduire(raison)} onClick={(e) => { e.preventDefault(); toast(traduire('Indisponible : ') + traduire(raison), true); }}>{tr(children)}</button>;
}
