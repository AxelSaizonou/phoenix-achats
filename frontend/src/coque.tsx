import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { IconBriefcase, IconChecklist, IconChevronDown, IconComponents, IconFileDescription, IconFiles, IconHistory, IconLayoutDashboard, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconListDetails, IconMessages, IconSearch, IconUsers } from '@tabler/icons-react';
import { ROLE } from './libelles';
import { Marque } from './marque';
import { Cloche } from './cloche';
import { useSession } from './session';
import { Avatar, useMenuReplie, useVisite, VisiteGuidee } from './visuels';
import { changerLangue, langue, t as traduire } from './langue';
import { GardeInactivite } from './inactivite-garde';

type Lien = [string, ReactNode, string];
const ic = (I: typeof IconSearch) => <I size={17} stroke={1.6} />;
const NAV_FOU: Record<string, Lien[]> = {
  FOU: [['/fournisseur', ic(IconFileDescription), 'Mes consultations'], ['/fournisseur/echanges', ic(IconMessages), 'Échanges'], ['/fournisseur/documents', ic(IconFiles), 'Mes documents']],
};
// Menus internes absents du portail fournisseur publié (C16) : retirés à la construction quand VITE_ESPACE=fournisseur
const NAV: Record<string, Lien[]> = import.meta.env.VITE_ESPACE === 'fournisseur' ? NAV_FOU : {
  INT: [['/', ic(IconLayoutDashboard), 'Vue d’ensemble'], ['/taches', ic(IconChecklist), 'Mes tâches'], ['/projets', ic(IconBriefcase), 'Projets'], ['/composants', ic(IconComponents), 'Composants'], ['/rfq', ic(IconFileDescription), 'Consultations RFQ'], ['/documents', ic(IconFiles), 'Documents'], ['/messagerie', ic(IconMessages), 'Messagerie'], ['/journal', ic(IconHistory), 'Journal d’audit']],
  SAV: [['/recherche', ic(IconSearch), 'Recherche'], ['/projets', ic(IconBriefcase), 'Projets'], ['/documents', ic(IconFiles), 'Documents validés']],
  ...(import.meta.env.VITE_ESPACE === 'interne' ? {} : NAV_FOU),
  ADM: [['/admin', ic(IconUsers), 'Utilisateurs et accès'], ['/admin/referentiels', ic(IconListDetails), 'Référentiels et paramètres'], ['/admin/journal', ic(IconHistory), 'Journal d’audit']],
};

export function BandeauDev() {
  const { configuration } = useSession();
  if (configuration?.mode !== 'dev') return null;
  return <div className="devbanner" role="note"><b>{traduire('MODE DÉVELOPPEMENT')}</b>{traduire(' · connexion simulée (aucune authentification Entra ID ni double facteur) · antivirus remplacé par des contrôles locaux · données fictives')}</div>;
}

export function Coque({ fil, children }: { fil: ReactNode; children: ReactNode }) {
  const { session, deconnexion } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  // A2 (réunion du 04/11) : déconnexion en haut à droite, dans le menu ouvert par un clic sur son nom
  const [menu, setMenu] = useState(false);
  const zoneMenu = useRef<HTMLDivElement>(null);
  // 22/11 (captures d'Axel) : menu latéral rétractable en rail d'icônes, choix mémorisé ; visite guidée relançable
  const [replie, basculer] = useMenuReplie();
  const visite = useVisite(session?.compte.role);
  useEffect(() => {
    if (!menu) return;
    const dehors = (e: MouseEvent) => { if (!zoneMenu.current?.contains(e.target as Node)) setMenu(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', dehors);
    document.addEventListener('keydown', echap);
    return () => { document.removeEventListener('mousedown', dehors); document.removeEventListener('keydown', echap); };
  }, [menu]);
  if (!session) return null;
  const r = session.compte.role;
  const groupe = r === 'ING' || r === 'PM' ? 'INT' : r;
  const nom = `${session.compte.prenom ?? ''} ${session.compte.nom}`.trim();
  // Le rôle effectif est par projet : un ING peut être PM ailleurs (affichage seulement)
  const roles = [...new Set(session.affectations.map((a) => a.role))];
  const sousTitre = r === 'FOU' ? session.compte.organisation : r === 'ADM' ? traduire('Administration') : roles.length ? roles.map((x) => ROLE[x]).join(' · ') : traduire('Aucun projet affecté');
  // 19/11 (retour d'Axel) : l'habilitation n'est plus affichée dans l'en-tête ; elle reste visible du PM (équipe du projet) et de l'ADM
  // Champ vide : le bouton ouvre la page de recherche (ce que faisait l'ancien bouton du titre)
  const chercher = (e: FormEvent) => { e.preventDefault(); navigate(q.trim() ? `/recherche?q=${encodeURIComponent(q.trim())}` : '/recherche'); };
  return (
    <>
      <GardeInactivite />
      <aside className={replie ? 'replie' : undefined} data-visite="menu">
        <Marque />
        <div className="space">{traduire('ESPACE DE TRAVAIL')}<strong>{r === 'FOU' ? session.compte.organisation : 'Orvaine Industrie'}</strong></div>
        <div className="navlabel">{traduire(r === 'FOU' ? 'Portail fournisseur' : r === 'ADM' ? 'Administration' : 'Pilotage des achats')}</div>
        <nav aria-label="Navigation principale">
          {(NAV[groupe] ?? []).filter(([chemin]) => chemin !== '/journal' || session.affectations.some((a) => a.role === 'PM' || a.role === 'ING')).map(([chemin, icone, libelle]) => (
            // Menu replié : le libellé reste dans le lien (lu par les lecteurs d'écran), seulement masqué à l'œil ; l'infobulle le montre
            <NavLink key={chemin} to={chemin} end={chemin === '/' || chemin === '/fournisseur' || chemin === '/admin'} title={replie ? traduire(libelle) : undefined}><span className="ni" aria-hidden>{icone}</span><span className="nav-libelle">{traduire(libelle)}</span></NavLink>
          ))}
        </nav>
        <button type="button" className="replier" onClick={basculer} aria-expanded={!replie} title={traduire(replie ? 'Déplier le menu' : 'Replier le menu')}>
          {replie ? <IconLayoutSidebarLeftExpand size={17} stroke={1.6} aria-hidden /> : <IconLayoutSidebarLeftCollapse size={17} stroke={1.6} aria-hidden />}
          <span className="nav-libelle">{traduire(replie ? 'Déplier le menu' : 'Replier le menu')}</span>
        </button>
        <div className="sidefoot">
          <span className="pastille" aria-hidden /><span className="nav-libelle">{traduire(r === 'FOU' ? 'Accès limité à vos consultations' : session.mode_auth === 'dev' ? 'Connexion simulée (développement)' : 'Connecté · double facteur')}</span>
        </div>
      </aside>
      <header>
        {r === 'FOU' || r === 'ADM' ? <div /> : (
          // 18/11 (demande d'Axel) : le bouton est collé au champ, sur toutes les pages ; il remplace celui du titre de la vue d'ensemble
          <form className="recherche" onSubmit={chercher} role="search">
            <div className="search">
              <IconSearch size={16} stroke={1.6} aria-hidden />
              <input aria-label={traduire('Rechercher un composant')} placeholder={traduire('Rechercher un composant : tag, alias, n° de série, document, commande…')} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button type="submit" className="btn primary">{traduire('Rechercher')}</button>
          </form>
        )}
        <div className="account" ref={zoneMenu}>
          {/* 23/11 (demande d'Axel) : langue choisie dans l'en-tête, à côté des alertes et du nom, sur toutes les pages ; mémorisée par navigateur */}
          <div className="choix-langue en-tete" role="group" aria-label={traduire('Langue')}>
            <button type="button" lang="fr" aria-pressed={langue === 'fr'} title="Français" onClick={() => langue !== 'fr' && changerLangue('fr')}>FR</button>
            <button type="button" lang="en" aria-pressed={langue === 'en'} title="English" onClick={() => langue !== 'en' && changerLangue('en')}>EN</button>
          </div>
          {/* Alertes : l'ING et le PM (offre déposée, C40), l'ADM (réactivation demandée, E-140) */}
          {import.meta.env.VITE_ESPACE !== 'fournisseur' && (groupe === 'INT' || r === 'ADM') && <Cloche />}
          {/* 20/11 : badge de rôle retiré, le rôle est déjà écrit sous le nom (doublon) */}
          <button type="button" className="compte" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Avatar nom={nom} />
            <div><strong>{nom}</strong><small>{sousTitre}</small></div>
            <IconChevronDown className="chevron" size={14} stroke={1.6} aria-hidden />
            {/* Nom accessible = texte visible + « menu du compte » (WCAG 2.5.3 : on commande à la voix ce qu'on voit) */}
            <span className="sr-only">{traduire(' menu du compte')}</span>
          </button>
          {menu && (
            <div className="menu-compte" role="menu">
              <div className="info">{session.compte.organisation}<br />{traduire(session.mode_auth === 'dev' ? 'Connexion simulée (développement)' : r === 'FOU' ? 'Portail fournisseur' : 'Connecté · double facteur')}</div>
              <button type="button" role="menuitem" onClick={() => { setMenu(false); visite.relancer(); }}>{traduire('Revoir la visite guidée')}</button>
              <button type="button" role="menuitem" onClick={() => { setMenu(false); deconnexion(); }}>{traduire('Se déconnecter')}</button>
            </div>
          )}
        </div>
      </header>
      <main>
        <div className="bread">{traduire(r === 'FOU' ? 'Espace fournisseur' : 'Espace Orvaine')} <span style={{ margin: '0 8px' }}>/</span> {typeof fil === 'string' ? traduire(fil) : fil}</div>
        {children}
        <footer><span>PHOENIX · Orvaine Industrie · <a href="/confidentialite" style={{ color: 'inherit' }}>{traduire('Protection des données')}</a></span><span>MVP V1 · base v1.41</span></footer>
      </main>
      {visite.ouverte && <VisiteGuidee role={r} surFin={visite.terminer} />}
    </>
  );
}
