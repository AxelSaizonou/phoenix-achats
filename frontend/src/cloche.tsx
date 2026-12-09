// Alertes du compte (C40) : la base crée une alerte à chaque offre déposée, pour l'ING et le PM du projet ; depuis la
// base v1.30, aussi à la réponse d'un fournisseur à une clarification, à un commentaire de document (ouvert, répondu)
// et à une correction à valider, et seulement pour qui lit le document.
// Relues toutes les minutes et après chaque action (invalidation globale de useAction) : pas de WebSocket
// pour quelques dizaines d'utilisateurs (docs/technique.md (note « Trajet d'une requête »), partie 5).
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { IconBell } from '@tabler/icons-react';
import { api, lireAuto } from './api';
import { clientDonnees } from './donnees';
import { dateHeure } from './libelles';

interface Alerte { notification_id: number; objet_type: string; objet_id: number; texte: string; cree_le: string; lue_le: string | null }
interface Alertes { non_lues: number; notifications: Alerte[] }
const CLE = ['/interne/notifications'];

export function Cloche() {
  const navigate = useNavigate();
  const [ouvert, setOuvert] = useState(false);
  const zone = useRef<HTMLDivElement>(null);
  const { data } = useQuery<Alertes>({ queryKey: CLE, queryFn: () => lireAuto<Alertes>(CLE[0]), refetchInterval: 60_000 });
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (!zone.current?.contains(e.target as Node)) setOuvert(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false); };
    document.addEventListener('mousedown', dehors);
    document.addEventListener('keydown', echap);
    return () => { document.removeEventListener('mousedown', dehors); document.removeEventListener('keydown', echap); };
  }, [ouvert]);

  const n = data?.non_lues ?? 0;
  const relire = () => clientDonnees.invalidateQueries({ queryKey: CLE });
  const ouvrir = async (a: Alerte) => {
    setOuvert(false);
    if (!a.lue_le) await api('POST', `/interne/notifications/${a.notification_id}/lecture`).catch(() => undefined);
    void relire();
    if (a.objet_type === 'offre') navigate(`/offres/${a.objet_id}`);
    // v1.22 · Demande de réactivation : l'ADM arrive sur le compte, la fenêtre de réactivation ouverte
    if (a.objet_type === 'utilisateur') navigate(`/admin?reactiver=${a.objet_id}`);
    // v1.30 · Commentaire, réponse ou correction à valider : la fiche du document, ses commentaires en tête
    if (a.objet_type === 'document') navigate(`/documents/${a.objet_id}#commentaires`);
  };
  return (
    <div className="cloche" ref={zone}>
      <button type="button" className="cloche-bouton" aria-haspopup="menu" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
        <IconBell size={18} stroke={1.6} aria-hidden />
        {n > 0 && <span className="cloche-nombre">{n}</span>}
        <span className="sr-only">{n > 0 ? ` alerte${n > 1 ? 's' : ''} non lue${n > 1 ? 's' : ''}` : 'Alertes'}</span>
      </button>
      {ouvert && (
        <div className="menu-compte cloche-liste" role="menu" aria-label="Alertes">
          <div className="info flex" style={{ justifyContent: 'space-between' }}>
            <span>{n > 0 ? `${n} non lue${n > 1 ? 's' : ''}` : 'Aucune alerte non lue'}</span>
            {n > 0 && <button type="button" className="lien" onClick={() => void api('POST', '/interne/notifications/lecture').then(relire)}>Tout marquer comme lu</button>}
          </div>
          {!data?.notifications.length && <p className="tag" style={{ padding: '8px 12px', margin: 0 }}>Vous serez prévenu ici quand un fournisseur dépose une offre ou répond à une clarification, et quand un document que vous lisez reçoit un commentaire, une réponse ou une correction à valider.</p>}
          {data?.notifications.map((a) => (
            <button key={a.notification_id} type="button" role="menuitem" className={a.lue_le ? '' : 'non-lue'} onClick={() => void ouvrir(a)}>
              <span>{a.texte}</span>
              <small>{dateHeure(a.cree_le)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
