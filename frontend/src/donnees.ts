// Cache des lectures de l'API (TanStack Query, MIT). Après chaque action réussie, toutes les lectures
// sont marquées périmées : un écran déjà ouvert se met à jour sans rechargement de la page.
// Pas de relecture au retour sur l'onglet : une consultation SAV est journalisée, une relecture
// automatique ajouterait des lignes au journal sans action de la personne.
import { QueryClient } from '@tanstack/react-query';

export const clientDonnees = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0, gcTime: 5 * 60_000 } },
});

/** À la connexion et à la déconnexion : rien du compte précédent ne reste en mémoire. */
export const viderDonnees = () => clientDonnees.clear();
