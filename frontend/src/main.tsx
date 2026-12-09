import { ReactElement, StrictMode, useEffect, useRef } from 'react';
import { Ouverture } from './marque';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { accueilDe, pageAutorisee, PAGES } from './acces';
import { BandeauDev, Coque } from './coque';
import { AdminReferentiels, AdminUtilisateurs } from './pages/admin';
import { Composants, FicheComposant, Recherche } from './pages/composants';
import { Confidentialite } from './pages/confidentialite';
import { Activation, Connexion } from './pages/connexion';
import { Documents, DocumentsFinaux, FicheDocument } from './pages/documents';
import { FournisseurConsultation, FournisseurConsultations, FournisseurDocuments, FournisseurEchanges } from './pages/fournisseur';
import { Journal, Messagerie } from './pages/messagerie';
import { MesTaches } from './pages/taches';
import { Commande, Comparaison, Conformite, Decision, Notation, Offre, OffresRecues } from './pages/offres';
import { Accueil, FicheProjet, Package, Projets } from './pages/projets';
import { CriteresRfq, DossierRfq, ListeRfq, PublicationRfq } from './pages/rfq';
import { LettreRfq } from './pages/lettre-rfq';
import { QueryClientProvider } from '@tanstack/react-query';
import { clientDonnees } from './donnees';
import { SessionProvider, useSession } from './session';
import { Btn, Chargement, Notice, ToastProvider } from './ui';
import './style.css';
import './theme.css';
import './palette.css';
import './visuels.css';

/** Garde d'affichage, alimentée par la table PAGES ; l'API refait tous les contrôles. */
function Pour({ chemin, children }: { chemin: string; children: ReactElement }) {
  const { session } = useSession();
  const navigate = useNavigate();
  if (!session) return null;
  const r = session.compte.role;
  if (!PAGES.find(([p]) => p === chemin)?.[1].includes(r)) {
    return (
      <Coque fil="Accès refusé">
        <div className="refuse">
          <Notice k="err"><b>Accès refusé.</b> Cet écran n’est pas prévu pour votre profil ({r}).</Notice>
          <Btn k="primary" onClick={() => navigate(accueilDe(r), { replace: true })}>Aller à ma page d’accueil</Btn>
        </div>
      </Coque>
    );
  }
  return children;
}

function Accueil0() {
  const { session } = useSession();
  const r = session!.compte.role;
  if (ESPACE === 'fournisseur') return <Navigate to={accueilDe(r)} replace />;
  return r === 'ING' || r === 'PM' ? <Accueil /> : <Navigate to={accueilDe(r)} replace />;
}

/**
 * Espace du portail, fixé à la construction (C16, E-93) : `VITE_ESPACE=fournisseur` pour le portail public,
 * `VITE_ESPACE=interne` pour le portail des employés. Vite remplace la variable par sa valeur ; les écrans de
 * l'autre espace sont alors retirés du code publié (élimination du code mort), pas seulement masqués.
 * Sans valeur (développement), les deux espaces sont présents.
 */
const ESPACE = import.meta.env.VITE_ESPACE as 'interne' | 'fournisseur' | undefined;

const ECRANS_INTERNES: Record<string, ReactElement> = {
  '/projets': <Projets />, '/projets/:id': <FicheProjet />, '/packages/:id': <Package />,
  '/composants': <Composants />, '/composants/:id': <FicheComposant />, '/recherche': <Recherche />,
  '/documents': <Documents />, '/documents/finaux': <DocumentsFinaux />, '/documents/:id': <FicheDocument />,
  '/rfq': <ListeRfq />, '/offres': <Navigate to="/rfq" replace />, // « /offres » : fusionné avec la liste des consultations (14/11)
  '/rfq/:id': <DossierRfq />, '/rfq/:id/criteres': <CriteresRfq />, '/rfq/:id/lettre': <LettreRfq />,
  '/rfq/:id/publication': <PublicationRfq />, '/rfq/:id/offres': <OffresRecues />, '/rfq/:id/notation': <Notation />,
  '/rfq/:id/comparaison': <Comparaison />, '/rfq/:id/decision': <Decision />, '/rfq/:id/commande': <Commande />,
  '/offres/:id': <Offre />, '/offres/:id/conformite': <Conformite />, '/messagerie': <Messagerie />, '/journal': <Journal />, '/taches': <MesTaches />,
  '/admin': <AdminUtilisateurs />, '/admin/referentiels': <AdminReferentiels />, '/admin/journal': <Journal adm />,
};

const ECRANS_FOURNISSEUR: Record<string, ReactElement> = {
  '/fournisseur': <FournisseurConsultations />, '/fournisseur/activation/:id': <Activation />,
  '/fournisseur/consultations/:id': <FournisseurConsultation />, '/fournisseur/echanges': <FournisseurEchanges />,
  '/fournisseur/documents': <FournisseurDocuments />,
};

const ECRANS: Record<string, ReactElement> = {
  '/': <Accueil0 />,
  ...(ESPACE === 'fournisseur' ? {} : ECRANS_INTERNES),
  ...(ESPACE === 'interne' ? {} : ECRANS_FOURNISSEUR),
};

/**
 * À chaque nouvelle session (connexion, changement de compte, reconnexion après expiration) :
 * on garde l'adresse demandée si le profil peut l'ouvrir (lien d'invitation, par exemple),
 * sinon on va sur la page d'arrivée du profil. Une adresse saisie ensuite reste contrôlée par Pour.
 */
function RedirectionConnexion() {
  const { session } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const dernier = useRef<number | null>(null);
  useEffect(() => {
    if (!session || dernier.current === session.compte.id) return;
    dernier.current = session.compte.id;
    if (!pageAutorisee(location.pathname, session.compte.role)) navigate(accueilDe(session.compte.role), { replace: true });
  }, [session, location.pathname, navigate]);
  return null;
}

/** Compte connecté sur le portail de l'autre espace (C16) : message clair au lieu d'une page vide. */
function MauvaisPortail({ fournisseur }: { fournisseur: boolean }) {
  const { deconnexion } = useSession();
  return (
    <div className="login"><div className="right"><div className="card">
      <h2>{fournisseur ? 'Portail réservé aux fournisseurs' : 'Portail réservé aux collaborateurs Orvaine'}</h2>
      <Notice k="err">{fournisseur
        ? 'Votre compte est un compte Orvaine : utilisez le portail interne, joignable par le VPN d’Orvaine.'
        : 'Votre compte est un compte fournisseur : utilisez le portail fournisseur reçu avec votre invitation.'}</Notice>
      <Btn k="primary" onClick={deconnexion}>Se déconnecter</Btn>
    </div></div></div>
  );
}

function Application() {
  const { session, chargement } = useSession();
  const location = useLocation();
  // Notice RGPD lisible sans connexion (05/11), sur les deux portails
  if (location.pathname === '/confidentialite') return <Confidentialite />;
  if (chargement) return <Chargement texte="Connexion à Phoenix…" />;
  if (!session) return <Connexion />;
  const estFournisseur = session.compte.role === 'FOU';
  if (ESPACE === 'fournisseur' && !estFournisseur) return <MauvaisPortail fournisseur />;
  if (ESPACE === 'interne' && estFournisseur) return <MauvaisPortail fournisseur={false} />;
  return (
    <>
      <RedirectionConnexion />
      <Routes>
        {PAGES.filter(([chemin]) => ECRANS[chemin]).map(([chemin]) => <Route key={chemin} path={chemin} element={<Pour chemin={chemin}>{ECRANS[chemin]}</Pour>} />)}
        <Route path="*" element={<Coque fil="Introuvable"><Notice k="err">Page introuvable.</Notice></Coque>} />
      </Routes>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={clientDonnees}>
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <BandeauDev />
          <Ouverture />
          <Application />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
