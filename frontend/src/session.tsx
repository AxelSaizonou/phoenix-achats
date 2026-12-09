import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { IPublicClientApplication } from '@azure/msal-browser';
import { useNavigate } from 'react-router-dom';
import { oublierPreferences } from './acces';
import { api, configurerApi, ErreurApi } from './api';
import { CLE_MOTIF } from './inactivite';
import { t as traduire } from './langue';
import { viderDonnees } from './donnees';

export type Role = 'ING' | 'PM' | 'SAV' | 'ADM' | 'FOU';
export interface Configuration {
  mode: 'dev' | 'entra';
  avertissement: string | null;
  interne: { clientId: string; authority: string; scope: string; contexteMfa?: string | null; contexteExport?: string | null } | null;
  fournisseur: { clientId: string; authority: string; scope: string; contexteMfa?: string | null } | null;
}
export interface Session {
  compte: { id: number; nom: string; prenom: string | null; role: Role; organisation: string; organisation_id: number };
  habilitation?: string | null; // v1.23 · E-146 : niveau maximal fixé par l'ADM ; null = plafond du rôle seul
  espace: 'interne' | 'fournisseur';
  mode_auth: 'dev' | 'entra';
  affectations: { projet_id: number; code_projet: string; nom: string; statut: string; classification: string; role: Role }[];
  actions: Record<string, string[]>;
  inactivite_minutes?: number; // v1.35 · E-170 : minutes sans activité avant que la base ferme la session
}
interface Contexte {
  configuration: Configuration | null;
  session: Session | null;
  chargement: boolean;
  erreur: string | null;
  connexionDev: (utilisateurId: number) => Promise<void>;
  connexionEntra: (espace: 'interne' | 'fournisseur') => Promise<void>;
  deconnexion: () => void;
  recharger: () => Promise<void>;
  /**
   * Seconde authentification avant un export (US-27). Vrai : le jeton est renouvelé, on peut réessayer.
   * Faux : le navigateur part vers Entra ID (nouvelle connexion avec MFA) ; l'utilisateur relance l'export au retour.
   */
  secondeAuthentification: () => Promise<boolean>;
  /** Rôle sur un projet (affectation active) — pour l'affichage seulement, l'API décide (R-DEV-07). */
  roleSur: (projetId?: number | null) => Role | null;
  peut: (action: string, projetId?: number | null) => boolean;
}

const Ctx = createContext<Contexte | null>(null);
const CLE = 'phoenix.jeton';
const lireJeton = () => { try { return sessionStorage.getItem(CLE); } catch { return null; } };
const ecrireJeton = (v: string | null) => { try { v ? sessionStorage.setItem(CLE, v) : sessionStorage.removeItem(CLE); } catch { /* stockage indisponible */ } };

let msal: { app: IPublicClientApplication; scope: string; contexteMfa: string | null } | null = null;

/**
 * Contextes d'authentification (claim acrs) à demander à Entra dans chaque jeton.
 * Entra n'émet acrs que si l'application le demande (claims challenge) : sans cela, l'API interne refuse
 * tout jeton (« jeton obtenu sans MFA », Cyber 6). Après une seconde authentification avant export (US-27),
 * on demande le contexte MFA et celui de l'export ensemble, sinon le jeton d'export perdrait la preuve du MFA.
 * Gardé dans sessionStorage : la liste doit survivre au retour de redirection d'Entra.
 */
const CLE_CONTEXTES = 'phoenix.contextes';
function contextesDemandes(): string[] {
  try {
    const brut = JSON.parse(sessionStorage.getItem(CLE_CONTEXTES) ?? '[]');
    if (Array.isArray(brut) && brut.every((c) => typeof c === 'string') && brut.length) return brut;
  } catch { /* stockage indisponible ou illisible */ }
  return msal?.contexteMfa ? [msal.contexteMfa] : [];
}
function retenirContextes(c: string[] | null) {
  try { c ? sessionStorage.setItem(CLE_CONTEXTES, JSON.stringify(c)) : sessionStorage.removeItem(CLE_CONTEXTES); } catch { /* stockage indisponible */ }
}
function claimsDe(contextes: string[]): { claims?: string } {
  if (!contextes.length) return {};
  const acrs = contextes.length === 1 ? { essential: true, value: contextes[0] } : { essential: true, values: contextes };
  return { claims: JSON.stringify({ access_token: { acrs } }) };
}

async function preparerMsal(cfg: Configuration, espace: 'interne' | 'fournisseur') {
  const c = espace === 'interne' ? cfg.interne : cfg.fournisseur;
  if (!c) throw new Error('Connexion Entra non configurée pour cet espace (voir l’administrateur).');
  const { PublicClientApplication } = await import('@azure/msal-browser');
  // claimsBasedCachingEnabled : les jetons sont rangés selon les contextes demandés. Sans lui, MSAL ignore
  // son cache dès qu'une demande porte des claims, et chaque appel d'API repasserait par Entra.
  const app = new PublicClientApplication({
    auth: { clientId: c.clientId, authority: c.authority, redirectUri: window.location.origin },
    cache: { cacheLocation: 'sessionStorage', claimsBasedCachingEnabled: true },
  });
  await app.initialize();
  msal = { app, scope: c.scope, contexteMfa: c.contexteMfa ?? null };
  return msal;
}

/**
 * La session est lue à la connexion. Si l'API donne un rôle sur un projet que la session ne connaît pas
 * (projet créé ou affectation reçue depuis), on la relit une fois : sinon les boutons liés aux droits restent masqués.
 */
export function useSessionAJour(projetId?: number | null, monRole?: string | null) {
  const { roleSur, recharger } = useSession();
  const dejaRelu = useRef<number | null>(null);
  useEffect(() => {
    if (!projetId || !monRole || roleSur(projetId) || dejaRelu.current === projetId) return;
    dejaRelu.current = projetId;
    void recharger();
  }, [projetId, monRole, roleSur, recharger]);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const navigate = useNavigate();
  // Déconnexion : jeton et préférences du compte effacés, retour à l'accueil (aucune page du
  // compte précédent ne reste ouverte pour le compte suivant)
  const deconnexion = useCallback(() => {
    viderDonnees();
    ecrireJeton(null);
    retenirContextes(null);
    oublierPreferences();
    setSession(null);
    navigate('/', { replace: true });
    if (msal) void msal.app.logoutRedirect().catch(() => undefined);
  }, [navigate]);

  useEffect(() => {
    configurerApi(async () => {
      if (msal) {
        const compte = msal.app.getActiveAccount() ?? msal.app.getAllAccounts()[0];
        if (!compte) return null;
        const m = msal;
        const claims = claimsDe(contextesDemandes());
        try {
          const r = await m.app.acquireTokenSilent({ scopes: [m.scope], account: compte, ...claims });
          return r.accessToken;
        } catch (e) {
          // Entra exige une nouvelle connexion (MFA à refaire après 8 h, stratégie d'accès conditionnel) :
          // on relance la connexion au lieu d'afficher une erreur (réponse Cyber 6 du 03/11).
          if ((e as { name?: string } | null)?.name === 'InteractionRequiredAuthError') {
            await m.app.acquireTokenRedirect({ scopes: [m.scope], account: compte, ...claims });
            return null;
          }
          throw e;
        }
      }
      return lireJeton();
    }, (code) => {
      // v1.35 · E-170 : session fermée par la base après une période sans activité : l'écran de connexion dit pourquoi
      if (code === 'SESSION_INACTIVE') {
        try { sessionStorage.setItem(CLE_MOTIF, traduire('Session fermée après une période sans activité. Reconnectez-vous pour continuer.')); } catch { /* stockage indisponible */ }
      }
      ecrireJeton(null); setSession(null);
    });
  }, []);

  const recharger = useCallback(async () => {
    try {
      setSession(await api<Session>('GET', '/session/moi'));
      setErreur(null);
    } catch (e) {
      setSession(null);
      if (e instanceof ErreurApi && e.statut !== 401) setErreur(e.message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await api<Configuration>('GET', '/session/configuration');
        setConfiguration(cfg);
        if (cfg.mode === 'entra') {
          const espace = (sessionStorage.getItem('phoenix.espace') as 'interne' | 'fournisseur') ?? 'interne';
          if (cfg[espace]) {
            const m = await preparerMsal(cfg, espace);
            const r = await m.app.handleRedirectPromise();
            if (r?.account) m.app.setActiveAccount(r.account);
            if (m.app.getAllAccounts().length) await recharger();
          }
        } else if (lireJeton()) {
          await recharger();
        }
      } catch (e: any) {
        setErreur(e?.message ?? 'Erreur de connexion');
      } finally {
        setChargement(false);
      }
    })();
  }, [recharger]);

  const connexionDev = useCallback(async (utilisateurId: number) => {
    const r = await api<{ jeton: string }>('POST', '/dev/connexion', { utilisateur_id: utilisateurId });
    viderDonnees();
    ecrireJeton(r.jeton);
    await recharger();
  }, [recharger]);

  const secondeAuthentification = useCallback(async () => {
    if (msal) {
      const compte = msal.app.getActiveAccount() ?? msal.app.getAllAccounts()[0];
      const contexte = configuration?.interne?.contexteExport;
      if (!contexte) throw new ErreurApi(403, 'Seconde authentification non configurée dans Entra ID : prévenez l’administrateur.');
      // Claims challenge : Entra n'émet un jeton portant ce contexte qu'après une nouvelle connexion avec MFA.
      // Le contexte MFA est redemandé avec lui : l'API interne refuse tout jeton qui ne le porte pas.
      const contextes = [...new Set([...(msal.contexteMfa ? [msal.contexteMfa] : []), contexte])];
      retenirContextes(contextes);
      await msal.app.acquireTokenRedirect({ scopes: [msal.scope], account: compte, prompt: 'login', ...claimsDe(contextes) });
      return false;
    }
    // Connexion simulée (développement) : la session est rouverte, ce qui renouvelle l'heure de connexion du jeton
    if (!session) return false;
    const r = await api<{ jeton: string }>('POST', '/dev/connexion', { utilisateur_id: session.compte.id });
    ecrireJeton(r.jeton);
    return true;
  }, [configuration, session]);

  const connexionEntra = useCallback(async (espace: 'interne' | 'fournisseur') => {
    if (!configuration) return;
    sessionStorage.setItem('phoenix.espace', espace);
    const m = await preparerMsal(configuration, espace);
    retenirContextes(null);
    // Le contexte MFA est demandé dès la connexion : sans lui, le premier appel à l'API interne répond 401
    await m.app.loginRedirect({ scopes: [m.scope], ...claimsDe(contextesDemandes()) });
  }, [configuration]);

  const valeur = useMemo<Contexte>(() => {
    const roleSur = (projetId?: number | null): Role | null => {
      if (!session) return null;
      if (projetId == null) return session.compte.role;
      return session.affectations.find((a) => a.projet_id === Number(projetId))?.role ?? null;
    };
    return {
      configuration, session, chargement, erreur, connexionDev, connexionEntra, deconnexion, recharger, roleSur, secondeAuthentification,
      peut: (action, projetId) => {
        const r = roleSur(projetId);
        return !!r && !!session?.actions[r]?.includes(action);
      },
    };
  }, [configuration, session, chargement, erreur, connexionDev, connexionEntra, deconnexion, recharger, secondeAuthentification]);

  return <Ctx.Provider value={valeur}>{children}</Ctx.Provider>;
}

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error('SessionProvider manquant');
  return c;
}
