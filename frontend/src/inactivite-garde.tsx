import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { CLE_MOTIF, delaiInactivite, doitSignaler, envoisEnCours, etatInactivite, minutesSecondes, type EtatInactivite } from './inactivite';
import { t as traduire } from './langue';
import { useSession } from './session';

// N59 : garde d'inactivité, montée dans la coque de chaque page connectée. Toute action (souris, clavier, toucher,
// défilement) relance le délai ; 2 min avant la fin, une fenêtre prévient et propose de rester connecté ; à la fin,
// déconnexion, et l'écran de connexion dit pourquoi. Le compteur suit l'heure réelle (un onglet en veille rattrape).
// v1.35 · E-170 : le délai vient de la base, qui ferme elle-même la session ; l'activité sans appel à l'API (lecture,
// envoi en cours) lui est signalée au plus toutes les 4 minutes, sinon la base fermerait la session de quelqu'un qui lit.
export { CLE_MOTIF };

export function GardeInactivite() {
  const { session, deconnexion } = useSession();
  const delai = delaiInactivite(session?.compte.role, session?.inactivite_minutes);
  const derniere = useRef(Date.now());
  const dernierSignal = useRef(Date.now());
  const activeDepuisSignal = useRef(false);
  const signaler = () => {
    dernierSignal.current = Date.now();
    activeDepuisSignal.current = false;
    void api('GET', '/session/moi').catch(() => undefined); // appel de la personne : la base date l'activité
  };
  const [etat, setEtat] = useState<EtatInactivite>({ etat: 'actif' });

  useEffect(() => {
    // Pendant l'avertissement, seul le bouton « Rester connecté » relance : un mouvement de souris ne suffit pas
    const activite = () => { if (etat.etat === 'actif') { derniere.current = Date.now(); activeDepuisSignal.current = true; } };
    const evenements = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'];
    for (const e of evenements) window.addEventListener(e, activite, { passive: true });
    return () => { for (const e of evenements) window.removeEventListener(e, activite); };
  }, [etat.etat]);

  useEffect(() => {
    if (!session) return;
    const minuteur = window.setInterval(() => {
      const maintenant = Date.now();
      if (doitSignaler(maintenant, dernierSignal.current, activeDepuisSignal.current, envoisEnCours())) signaler();
      const e = etatInactivite(maintenant, derniere.current, delai, envoisEnCours());
      if (e.etat === 'deconnecter') {
        try { sessionStorage.setItem(CLE_MOTIF, traduire('Session fermée après {n} min d’inactivité. Reconnectez-vous pour continuer.', { n: delai / 60_000 })); } catch { /* stockage indisponible */ }
        deconnexion();
        return;
      }
      setEtat(e);
    }, 1000);
    return () => window.clearInterval(minuteur);
  }, [session, delai, deconnexion]);

  if (etat.etat !== 'avertir') return null;
  const rester = () => { derniere.current = Date.now(); setEtat({ etat: 'actif' }); signaler(); };
  return (
    <div className="overlay" role="alertdialog" aria-modal aria-labelledby="inactivite-titre" aria-describedby="inactivite-texte">
      <div className="dlg">
        <h2 id="inactivite-titre">{traduire('Vous allez être déconnecté')}</h2>
        <p id="inactivite-texte">
          {traduire('Sans action de votre part, la session se ferme dans {temps}. Ce qui n’est pas enregistré ou envoyé sera perdu.', { temps: minutesSecondes(etat.restantMs) })}
        </p>
        <div className="actions"><button type="button" className="btn primary" autoFocus onClick={rester}>{traduire('Rester connecté')}</button></div>
      </div>
    </div>
  );
}
