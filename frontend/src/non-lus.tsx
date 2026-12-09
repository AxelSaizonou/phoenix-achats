// Messages non lus (base v1.30, amélioration 8 du 20/11) : la base garde, pour chaque compte, le dernier message lu
// de chaque fil. Le portail montre le nombre de non lus et marque le fil lu dès que ses messages sont affichés.
import { useEffect, useRef } from 'react';
import { api } from './api';

/** Pastille « n non lus » ; rien quand tout est lu. */
export function NonLus({ n }: { n?: number | string | null }) {
  const v = Number(n ?? 0);
  if (!v) return null;
  return <span className="pastille-non-lus" aria-label={`${v} message${v > 1 ? 's' : ''} non lu${v > 1 ? 's' : ''}`}>{v}</span>;
}

/**
 * Marque le fil lu quand ses messages sont affichés et qu'il en reste de non lus, une fois par fil et par nombre
 * de messages ; `apres` relit la liste des fils pour effacer la pastille. Un échec est sans conséquence : le fil
 * reste « non lu » et sera marqué au prochain affichage.
 */
export function useMarquerLu(url: string | null, corps: Record<string, unknown> | null, nonLus: number, affiches: number | null, apres?: () => void) {
  const fait = useRef<string | null>(null);
  const cle = url && corps && affiches !== null ? `${url}|${JSON.stringify(corps)}|${affiches}` : null;
  useEffect(() => {
    if (!cle || !nonLus || fait.current === cle) return;
    fait.current = cle;
    void api('POST', url!, corps!).then(() => apres?.()).catch(() => { fait.current = null; });
  }, [cle, nonLus]); // eslint-disable-line react-hooks/exhaustive-deps
}
