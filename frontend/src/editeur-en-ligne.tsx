// Modifier Word et Excel dans Phoenix (R-07, E-182) : l'éditeur OnlyOffice hébergé par Phoenix, ouvert sur la session.
// Toutes les personnes qui ouvrent la même session modifient le même document en même temps. La configuration est
// demandée à l'API (signée, droits vérifiés par la base) ; le script de l'éditeur vient du serveur OnlyOffice.
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { langue, t } from './langue';
import { Btn } from './ui';

declare global {
  interface Window { DocsAPI?: { DocEditor: new (id: string, config: unknown) => { destroyEditor(): void } } }
}

const scripts = new Map<string, Promise<void>>();
function chargerScript(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((ok, ko) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => { scripts.delete(src); ko(new Error(t('Éditeur en ligne injoignable : vérifiez qu’il est démarré.'))); };
      document.head.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}

export function EditeurEnLigne({ sessionId, titre, surFermer, surFiger }: { sessionId: number; titre: string; surFermer: () => void; surFiger?: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [pret, setPret] = useState(false);
  const zone = useRef(`editeur-session-${sessionId}`);

  useEffect(() => {
    let editeur: { destroyEditor(): void } | null = null;
    let fini = false;
    (async () => {
      try {
        const r = await api<{ script: string; configuration: Record<string, unknown> }>('GET', `/interne/sessions-edition/${sessionId}/editeur?langue=${langue}`);
        await chargerScript(r.script);
        if (fini || !window.DocsAPI) return;
        editeur = new window.DocsAPI.DocEditor(zone.current, {
          ...r.configuration, width: '100%', height: '100%', type: 'desktop',
          events: { onAppReady: () => setPret(true), onError: (e: any) => setErreur(String(e?.data?.errorDescription ?? e?.data ?? 'erreur')) },
        });
      } catch (e: any) {
        if (!fini) setErreur(e?.message ?? String(e));
      }
    })();
    return () => { fini = true; try { editeur?.destroyEditor(); } catch { /* déjà fermé */ } };
  }, [sessionId]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && surFermer();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [surFermer]);

  return (
    <div className="overlay editeur-overlay" role="dialog" aria-modal aria-label={t('Modifier en ligne')}>
      <div className="editeur-cadre">
        <div className="editeur-barre">
          <span>
            <b>{titre}</b>
            <small className="tag">{' · '}{pret ? t('Enregistrement automatique · les autres personnes de la session modifient avec vous') : t('Ouverture de l’éditeur…')}</small>
          </span>
          <span className="flex">
            {surFiger && <Btn k="primary" onClick={surFiger}>Figer en nouvelle révision</Btn>}
            <Btn onClick={surFermer}>Fermer l’éditeur</Btn>
          </span>
        </div>
        {erreur && <div className="notice err" role="alert">{erreur}</div>}
        <div className="editeur-zone"><div id={zone.current} /></div>
      </div>
    </div>
  );
}
