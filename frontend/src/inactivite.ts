// N59 · remarque T6 d’Orvaine, durées validées par le pôle Cyber le 25/11 (apports Cyber du 06/12, partie 2.1) :
// déconnexion après 15 min d'inactivité pour l'administrateur (usurpation d'un administrateur : risque le plus grave du
// registre), 30 min pour les internes et les fournisseurs ; avertissement 2 min avant. Un envoi de fichier en cours ne
// compte jamais comme de l'inactivité : on ne coupe pas un dépôt. v1.35 · E-170 : c'est la base qui ferme la session
// (toucher_session, vérifiée par l'API à chaque appel) ; l'écran lit le délai dans /session/moi, prévient 2 min avant,
// et signale à la base l'activité qui ne passe par aucun appel (lecture, envoi en cours) au plus toutes les 4 min.
// Logique sans écran ici (testée), affichage dans inactivite-garde.tsx.

const MINUTE = 60_000;
export const AVERTISSEMENT_MS = 2 * MINUTE;
/** v1.35 · E-170 : intervalle maximal entre deux signaux d'activité envoyés à la base. */
export const SIGNAL_MS = 4 * MINUTE;
/** Motif affiché sur l'écran de connexion après une fermeture de session. */
export const CLE_MOTIF = 'phoenix.motif-deconnexion';

/** Délai d'inactivité avant déconnexion : celui de la base (E-170) ; à défaut, selon le profil du compte. */
export function delaiInactivite(role: string | null | undefined, minutesBase?: number | null): number {
  if (typeof minutesBase === 'number' && minutesBase > 0) return minutesBase * MINUTE;
  return (role === 'ADM' ? 15 : 30) * MINUTE;
}

/** v1.35 · E-170 : faut-il signaler l'activité à la base ? Oui si la personne a agi (ou dépose un fichier)
 *  depuis le dernier signal et que ce signal date d'au moins SIGNAL_MS. */
export function doitSignaler(maintenant: number, dernierSignal: number, activeDepuisSignal: boolean, envoisEnCours: number): boolean {
  return (activeDepuisSignal || envoisEnCours > 0) && maintenant - dernierSignal >= SIGNAL_MS;
}

export type EtatInactivite = { etat: 'actif' } | { etat: 'avertir'; restantMs: number } | { etat: 'deconnecter' };

/** État de la session à l'instant `maintenant`, d'après la dernière activité et les envois en cours. */
export function etatInactivite(maintenant: number, derniereActivite: number, delai: number, envoisEnCours: number): EtatInactivite {
  if (envoisEnCours > 0) return { etat: 'actif' };
  const restantMs = derniereActivite + delai - maintenant;
  if (restantMs <= 0) return { etat: 'deconnecter' };
  if (restantMs <= AVERTISSEMENT_MS) return { etat: 'avertir', restantMs };
  return { etat: 'actif' };
}

/** « 1:05 » pour 65 s. */
export function minutesSecondes(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Envois de fichiers en cours (compteur alimenté par api.ts) : la garde ne déconnecte pas pendant un dépôt
let envois = 0;
export const debutEnvoi = () => { envois += 1; };
export const finEnvoi = () => { envois = Math.max(0, envois - 1); };
export const envoisEnCours = () => envois;
