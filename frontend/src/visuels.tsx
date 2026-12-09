// Visuels du 22/11 (captures envoyées par Axel) : idées reprises, identité de Phoenix gardée (DESIGN.md).
//  - menu latéral rétractable (rail d'icônes), choix mémorisé dans le navigateur ;
//  - pastilles d'actions avec compteur en tête de la vue d'ensemble ;
//  - circuit d'approbation dessiné, en lecture seule (les règles restent dans la base) ;
//  - visite guidée en bulles, au premier passage, relançable depuis le menu du compte ;
//  - avatars à initiales, couleur stable par personne.
// localStorage : commodité par navigateur seulement, toujours dans try/catch (l'écran marche sans).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconCheck, IconChevronRight, IconX } from '@tabler/icons-react';
import { t as traduire } from './langue';

const lire = (cle: string) => { try { return localStorage.getItem(cle); } catch { return null; } };
const ecrire = (cle: string, v: string | null) => { try { if (v === null) localStorage.removeItem(cle); else localStorage.setItem(cle, v); } catch { /* stockage indisponible */ } };

// ------------------------------------------------------------------ Menu rétractable

/** Menu replié ou non ; la classe sur <body> décale l'en-tête et le contenu (visuels.css). */
export function useMenuReplie(): [boolean, () => void] {
  const [replie, setReplie] = useState(() => lire('phoenix.menu.replie') === '1');
  useEffect(() => {
    document.body.classList.toggle('menu-replie', replie);
    return () => document.body.classList.remove('menu-replie');
  }, [replie]);
  const basculer = useCallback(() => setReplie((r) => { ecrire('phoenix.menu.replie', r ? null : '1'); return !r; }), []);
  return [replie, basculer];
}

// ------------------------------------------------------------------ Avatars

// Teintes sourdes, toutes avec un texte blanc au contraste AA (≥ 4,5:1), aucune couleur d'état ni violet.
const TEINTES = ['#7a4a2b', '#6b3a4c', '#3f5a6b', '#4d5b38', '#6a5229', '#5a4a6e', '#2f5d5a', '#7a3f2f'];

export function initiales(nom: string) {
  return nom.trim().split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?';
}
/** Couleur stable : la même personne garde la même teinte partout. */
export function teinte(nom: string) {
  let h = 0;
  for (const c of nom) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TEINTES[h % TEINTES.length];
}
export function Avatar({ nom, petit }: { nom: string; petit?: boolean }) {
  return <span className={`avatar${petit ? ' petit' : ''}`} style={{ background: teinte(nom) }} aria-hidden>{initiales(nom)}</span>;
}
/** Nom précédé de son avatar, pour les tableaux de personnes. */
export const Personne = ({ nom, sous }: { nom: string; sous?: string }) => (
  <span className="personne"><Avatar nom={nom} petit /><span><b>{nom}</b>{sous && <small>{sous}</small>}</span></span>
);

// ------------------------------------------------------------------ Pastilles d'actions

export type Action = { libelle: string; n: number; lien: string };
/** « Voici vos actions » : seulement celles qui ont au moins un élément ; chaque pastille mène à la bonne page. */
export function ActionsRapides({ titre = 'Voici vos actions', actions }: { titre?: string; actions: Action[] }) {
  const utiles = actions.filter((a) => a.n > 0);
  return (
    <section className="actions-rapides" aria-label={traduire(titre)} data-visite="actions">
      <p className="tag">{traduire(utiles.length ? titre : 'Rien n’attend votre action pour l’instant.')}</p>
      {utiles.length > 0 && (
        <div className="actions-liste">
          {utiles.map((a) => (
            <Link key={a.libelle} to={a.lien} className="action-rapide">
              <span>{traduire(a.libelle)}</span><span className="compteur">{a.n > 99 ? '99+' : a.n}</span><IconChevronRight size={14} stroke={1.6} aria-hidden />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ Circuit d'approbation

export type EtatEtape = 'fait' | 'encours' | 'avenir' | 'refuse';
export type EtapeCircuit = { titre: string; role?: string; qui?: string; quand?: string; note?: string; etat: EtatEtape };
const ETAT_LIBELLE: Record<EtatEtape, string> = { fait: 'Fait', encours: 'En cours', avenir: 'À venir', refuse: 'Refusé' };

/** Circuit dessiné de gauche à droite (empilé sur téléphone), en lecture seule : l'ordre et les droits sont dans la base. */
// v1.37 · N58 : libelleRefus = « Modification demandée » pour la validation d'un document (remarque T4 d’Orvaine)
export function Circuit({ titre, etapes, libelleRefus }: { titre: string; etapes: EtapeCircuit[]; libelleRefus?: string }) {
  return (
    <figure className="circuit" aria-label={traduire(titre)}>
      <figcaption className="tag">{traduire(titre)}</figcaption>
      <ol>
        {etapes.map((e, i) => (
          <li key={i} className={`circuit-noeud ${e.etat}`}>
            <span className="circuit-pastille" aria-hidden>{e.etat === 'fait' ? <IconCheck size={13} stroke={2} /> : e.etat === 'refuse' ? <IconX size={13} stroke={2} /> : i + 1}</span>
            <div>
              <b>{traduire(e.titre)}</b>
              {e.role && <span className="circuit-role">{traduire(e.role)}</span>}
              <small>{traduire(e.etat === 'refuse' && libelleRefus ? libelleRefus : ETAT_LIBELLE[e.etat])}{e.qui ? ` · ${e.qui}` : ''}{e.quand ? ` · ${e.quand}` : ''}</small>
              {e.note && <small className="circuit-note">{traduire(e.note)}</small>}
            </div>
          </li>
        ))}
      </ol>
    </figure>
  );
}

// ------------------------------------------------------------------ Visite guidée

type Etape = { cible: string; titre: string; texte: string };
// Cibles : sélecteurs d'éléments de la coque ou de la page d'accueil ; une étape dont la cible est absente est sautée.
const ETAPES: Record<string, Etape[]> = {
  INT: [
    { cible: '[data-visite="menu"] nav', titre: 'Le menu', texte: 'Projets, consultations, documents et messagerie. Le bouton en bas du menu le replie en icônes pour laisser la place aux tableaux.' },
    { cible: '[data-visite="actions"]', titre: 'Vos actions', texte: 'Ce qui attend votre décision, compté par type. Un clic ouvre la liste correspondante.' },
    { cible: '.tableau-achats', titre: 'Vos achats par étape', texte: 'Chaque package est rangé selon l’étape décidée par la base : de la préparation à la commande.' },
    { cible: 'form[role="search"]', titre: 'Rechercher', texte: 'Un tag, un alias, un numéro de série, un document ou une commande : tout se retrouve ici.' },
    { cible: '.cloche', titre: 'Les alertes', texte: 'Offre déposée, réponse à une clarification, commentaire à traiter : la cloche vous prévient.' },
    { cible: 'a[href="/taches"]', titre: 'Mes tâches', texte: 'Toutes vos actions, rangées par projet, avec des filtres.' },
    { cible: '.compte', titre: 'Votre compte', texte: 'Déconnexion, et « Revoir la visite guidée » si vous voulez la refaire.' },
  ],
  SAV: [
    { cible: '[data-visite="menu"] nav', titre: 'Le menu', texte: 'Recherche, projets et documents validés : ce dont le service après-vente a besoin.' },
    { cible: 'form[role="search"]', titre: 'Rechercher', texte: 'Un tag ou un numéro de série mène au composant, à ses documents et à sa commande.' },
    { cible: '.compte', titre: 'Votre compte', texte: 'Déconnexion, et « Revoir la visite guidée ».' },
  ],
  ADM: [
    { cible: '[data-visite="menu"] nav', titre: 'Le menu', texte: 'Comptes et accès, référentiels, journal d’audit.' },
    { cible: '.cloche', titre: 'Les alertes', texte: 'Une demande de réactivation de compte arrive ici.' },
    { cible: '.compte', titre: 'Votre compte', texte: 'Déconnexion, et « Revoir la visite guidée ».' },
  ],
  FOU: [
    { cible: '[data-visite="menu"] nav', titre: 'Votre espace', texte: 'Vos consultations, vos échanges avec Orvaine et vos documents finaux.' },
    { cible: '[data-visite="actions"]', titre: 'Vos actions', texte: 'Ce qui vous attend : consultation à préparer, message non lu, document refusé.' },
    { cible: 'a[href="/fournisseur/echanges"]', titre: 'Échanges', texte: 'Les questions à Orvaine et leurs réponses, sur chaque consultation.' },
    { cible: '.compte', titre: 'Votre compte', texte: 'Déconnexion, et « Revoir la visite guidée ».' },
  ],
};
const groupeVisite = (role?: string) => (role === 'ING' || role === 'PM' ? 'INT' : role ?? '');

/** Visite proposée au premier passage (par rôle et par navigateur). Jamais lancée seule dans un navigateur piloté
 *  par un test automatique (navigator.webdriver) : elle couvrirait les éléments que le test doit cliquer. */
export function useVisite(role?: string) {
  const cle = `phoenix.visite.${groupeVisite(role)}`;
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => {
    if (!role || navigator.webdriver || lire(cle)) return;
    const t = window.setTimeout(() => setOuverte(true), 600);
    return () => window.clearTimeout(t);
  }, [role, cle]);
  return {
    ouverte,
    relancer: () => setOuverte(true),
    terminer: () => { ecrire(cle, '1'); setOuverte(false); },
  };
}

/** Bulle ancrée sur l'élément de l'étape ; non modale (la page reste utilisable), Échap ou « Passer » la ferme. */
export function VisiteGuidee({ role, surFin }: { role: string; surFin: () => void }) {
  const etapes = ETAPES[groupeVisite(role)] ?? [];
  const [i, setI] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; fleche: 'haut' | 'gauche' } | null>(null);
  const bulle = useRef<HTMLDivElement>(null);
  const presentes = etapes.filter((e) => document.querySelector(e.cible));
  const e = presentes[i];

  useLayoutEffect(() => {
    if (!e) return;
    const el = document.querySelector<HTMLElement>(e.cible);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const largeur = Math.min(320, window.innerWidth - 32);
    // À droite de l'élément s'il est dans le menu ou étroit, sinon dessous ; toujours dans l'écran
    const aDroite = r.right + largeur + 24 < window.innerWidth && r.width < window.innerWidth / 3;
    const top = aDroite ? Math.max(16, Math.min(r.top, window.innerHeight - 220)) : Math.min(r.bottom + 12, window.innerHeight - 220);
    const left = aDroite ? r.right + 14 : Math.max(16, Math.min(r.left, window.innerWidth - largeur - 16));
    setPos({ top, left, fleche: aDroite ? 'gauche' : 'haut' });
    el.classList.add('visite-cible');
    bulle.current?.focus();
    return () => el.classList.remove('visite-cible');
  }, [e]);

  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') surFin(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [surFin]);

  if (!e) return null;
  const derniere = i === presentes.length - 1;
  return (
    <div ref={bulle} className={`visite-bulle fleche-${pos?.fleche ?? 'haut'}`} role="dialog" aria-label={traduire('Visite guidée, étape {i} sur {n} : {titre}', { i: i + 1, n: presentes.length, titre: traduire(e.titre) })}
      tabIndex={-1} style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}>
      <b>{traduire(e.titre)}</b>
      <p>{traduire(e.texte)}</p>
      <div className="visite-pied">
        <span className="visite-compte">{i + 1} / {presentes.length}</span>
        <button type="button" className="btn small" onClick={surFin}>{traduire('Passer')}</button>
        {i > 0 && <button type="button" className="btn small" onClick={() => setI(i - 1)}>{traduire('Précédent')}</button>}
        <button type="button" className="btn small primary" onClick={() => (derniere ? surFin() : setI(i + 1))}>{traduire(derniere ? 'Terminer' : 'Suivant')}</button>
      </div>
    </div>
  );
}
