import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { IconHistory, IconLock, IconLogin2, IconRoute, IconShieldCheck } from '@tabler/icons-react';
import { Marque } from '../marque';
import { api, lire } from '../api';
import { echeance, ROLE, pluriel } from '../libelles';
import { useSession } from '../session';
import { Badge, Btn, Charge, Etapes, Notice, useAction, useDonnees } from '../ui';
import { changerLangue, langue, t as traduire } from '../langue';
import { CLE_MOTIF } from '../inactivite-garde';

interface CompteDev { utilisateur_id: number; prenom: string | null; nom: string; role: string; organisation: string; projets: string | null; consultations_publiees: number | null }

// 01 · Connexion
export function Connexion() {
  const { configuration, connexionDev, connexionEntra, erreur } = useSession();
  // N59 : motif d'une déconnexion après inactivité, montré une fois sur l'écran de connexion
  const [motif] = useState(() => {
    try { const m = sessionStorage.getItem(CLE_MOTIF); sessionStorage.removeItem(CLE_MOTIF); return m; } catch { return null; }
  });
  const [comptes, setComptes] = useState<CompteDev[] | null>(null);
  const [choix, setChoix] = useState('');
  const { occupe, executer } = useAction();

  useEffect(() => {
    if (configuration?.mode === 'dev') void lire<CompteDev[]>('/dev/comptes').then(setComptes).catch(() => setComptes([]));
  }, [configuration]);

  const dev = configuration?.mode === 'dev';
  return (
    <div className="login">
      <div className="left">
        <div>
          <Marque taille={30} />
          <h1>{traduire('Achats de composants')}</h1>
          {/* 23/11 (demande d’Orvaine du 22/11) : le portail interne publié ne montre pas le mot « fournisseur » */}
          <p className="intro">{traduire(import.meta.env.VITE_ESPACE === 'interne' ? 'Orvaine Industrie · ingénieurs, chefs de projet et SAV.' : 'Orvaine Industrie · ingénieurs, chefs de projet, SAV et fournisseurs invités.')}</p>
          {/* Ce que l'outil garantit, en faits vérifiables, plutôt qu'un slogan (DESIGN.md, partie 1) */}
          <ul className="garanties">
            <li><IconRoute size={16} stroke={1.6} aria-hidden />{traduire('De la spécification à la commande, dans un seul dossier, sans échange par mail.')}</li>
            <li><IconHistory size={16} stroke={1.6} aria-hidden />{traduire('Chaque lecture sensible, chaque dépôt et chaque décision est journalisé.')}</li>
            <li><IconLock size={16} stroke={1.6} aria-hidden />{traduire(import.meta.env.VITE_ESPACE === 'interne' ? 'Chacun ne voit que les projets auxquels il est affecté, selon son habilitation.' : 'Un fournisseur ne voit que ses consultations et ses offres.')}</li>
            <li><IconShieldCheck size={16} stroke={1.6} aria-hidden />{traduire('Double facteur obligatoire pour tous les comptes.')}</li>
          </ul>
        </div>
        <div style={{ fontSize: 11 }}>{traduire('Orvaine Industrie · données confidentielles · accès journalisé · ')}<a href="/confidentialite" style={{ color: 'inherit' }}>{traduire('Protection des données')}</a></div>
      </div>
      <div className="right">
        <div className="card">
          <div>
            {/* 22/11 : langue choisie avant la connexion, mémorisée par navigateur */}
            <div className="choix-langue" role="group" aria-label={traduire('Langue')}>
              <button type="button" lang="fr" aria-pressed={langue === 'fr'} onClick={() => langue !== 'fr' && changerLangue('fr')}>Français</button>
              <button type="button" lang="en" aria-pressed={langue === 'en'} onClick={() => langue !== 'en' && changerLangue('en')}>English</button>
            </div>
            <h2>{traduire('Se connecter')}</h2>
            <p className="sub" style={{ margin: '4px 0 0' }}>{traduire(import.meta.env.VITE_ESPACE === 'fournisseur' ? 'Portail fournisseur' : import.meta.env.VITE_ESPACE === 'interne' ? 'Espace Orvaine' : 'Espace Orvaine et portail fournisseur')}</p>
          </div>
          {erreur && <Notice k="err">{erreur}</Notice>}
          {motif && <Notice>{motif}</Notice>}
          {!configuration && <p className="sub">{traduire('Connexion au serveur…')}</p>}
          {configuration?.mode === 'entra' && (
            <>
              {import.meta.env.VITE_ESPACE !== 'fournisseur' && (
                <>
                  <p className="sub">{traduire('Collaborateur Orvaine')}</p>
                  <Btn k="primary" disabled={!configuration.interne} onClick={() => void executer(() => connexionEntra('interne'))}><IconLogin2 size={16} stroke={1.6} aria-hidden />{traduire('Se connecter avec le compte Microsoft Orvaine')}</Btn>
                  <p className="tag" style={{ margin: 0 }}>{traduire('Authentification unique (Entra ID) et double facteur obligatoire.')}</p>
                </>
              )}
              {!import.meta.env.VITE_ESPACE && <div className="or">{traduire('Fournisseur invité')}</div>}
              {import.meta.env.VITE_ESPACE !== 'interne' && (
                <>
                  <Btn k={import.meta.env.VITE_ESPACE === 'fournisseur' ? 'primary' : undefined} disabled={!configuration.fournisseur} onClick={() => void executer(() => connexionEntra('fournisseur'))}>Accéder au portail fournisseur</Btn>
                  <p className="tag" style={{ margin: 0 }}>{traduire('Le compte fournisseur est créé par l’invitation reçue à la publication d’une consultation.')}</p>
                </>
              )}
              {!import.meta.env.VITE_ESPACE && (!configuration.interne || !configuration.fournisseur) && <Notice>Connexion {!configuration.interne ? 'interne' : 'fournisseur'} non configurée sur ce serveur (identifiants Entra manquants).</Notice>}
            </>
          )}
          {dev && (
            <>
              <div className="dev">
                <div>
                  <b>{traduire('Connexion simulée (développement)')}</b>
                  <p>{traduire('Ni Entra ID, ni double facteur : le serveur signe un jeton pour le compte choisi. Désactivée hors développement.')}</p>
                </div>
                <label htmlFor="compte-dev">{traduire('Compte de la base (données fictives)')}</label>
                <select id="compte-dev" value={choix} onChange={(e) => setChoix(e.target.value)}>
                  <option value="">{traduire('— Choisir un compte —')}</option>
                  {['ING', 'PM', 'SAV', 'FOU', 'ADM'].map((r) => (
                    <optgroup key={r} label={ROLE[r]}>
                      {comptes?.filter((c) => c.role === r).map((c) => (
                        <option key={c.utilisateur_id} value={c.utilisateur_id}>{`${c.prenom ?? ''} ${c.nom}`.trim()} · {c.organisation}{r === 'FOU' ? ` · ${pluriel(c.consultations_publiees, 'consultation(s) publiée(s)')}` : r === 'ADM' ? '' : c.projets ? ` · ${c.projets}` : ' · aucun projet'}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <Btn k="primary" occupe={occupe} disabled={!choix} onClick={() => void executer(() => connexionDev(Number(choix)))}>Se connecter (simulation)</Btn>
                {comptes?.length === 0 && <p className="tag">{traduire('Aucun compte : lancer l’amorçage (npm run amorcer -w backend).')}</p>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// 02 · Activation du compte fournisseur (invitation)
export function Activation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { configuration } = useSession();
  const d = useDonnees(`/fournisseur/invitations/${id}`);
  const { occupe, executer } = useAction();
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 40 }}>
      <div className="card" style={{ width: 620, maxWidth: '100%' }}>
        <div className="marque-claire"><Marque /></div>
        <Charge d={d}>
          {(i: any) => (
            <>
              <h2>Invitation à la consultation {i.numero_rfq}</h2>
              <p className="sub" style={{ margin: 0 }}>Orvaine Industrie invite {i.organisation} à remettre une offre pour le package <b>{i.code_package} · {i.package_nom}</b>. Date limite : {echeance(i.date_limite)} (heure de Bruxelles).</p>
              <Etapes items={['E-mail vérifié', 'Double facteur', 'Conditions', 'Accès']} courante={i.statut === 'ACTIVEE' ? 4 : 2} />
              {configuration?.mode === 'dev'
                ? <Notice>Mode développement : l’e-mail et le double facteur ne sont <b>pas</b> vérifiés ici. En production, ils sont imposés par l’annuaire fournisseurs (Entra External ID) avant d’arriver sur cette page.</Notice>
                : <Notice>Votre identité et votre double facteur ont été vérifiés par l’annuaire fournisseurs (Entra External ID).</Notice>}
              <Notice>Le double facteur est obligatoire pour tous les comptes fournisseurs. Vous ne verrez que les consultations auxquelles votre organisation est invitée. En activant l’accès, vous acceptez que vos dépôts et échanges soient conservés et journalisés.</Notice>
              {i.statut === 'ACTIVEE' ? (
                <div className="flex" style={{ justifyContent: 'space-between' }}><Badge c="green">Accès activé</Badge><Btn k="primary" onClick={() => navigate(`/fournisseur/consultations/${i.rfq_id}`)}>Ouvrir la consultation</Btn></div>
              ) : i.statut === 'DECLINEE' ? (
                <Notice k="err">Vous avez décliné cette invitation.</Notice>
              ) : (
                <div className="flex" style={{ justifyContent: 'flex-end' }}>
                  <Btn occupe={occupe} onClick={() => void executer(() => api('POST', `/fournisseur/invitations/${id}/declin`), 'Invitation déclinée').then((r) => r && d.recharger())}>Décliner</Btn>
                  <Btn k="primary" occupe={occupe} onClick={() => void executer(() => api('POST', `/fournisseur/invitations/${id}/activation`), 'Accès activé').then((r) => r && navigate(`/fournisseur/consultations/${i.rfq_id}`))}>Activer mon accès</Btn>
                </div>
              )}
              <Btn onClick={() => navigate('/fournisseur')}>Retour</Btn>
            </>
          )}
        </Charge>
      </div>
    </div>
  );
}
