// Marque de Phoenix (DESIGN.md, parties 2 et 4) : un phénix ailes levées, trois plumes de chaque côté,
// corps braise, tête et queue en or. Dessin original en aplats, lisible dès 18 px (14/11 : remplace le phénix du 03/11).
// Le même dessin sert au favicon (index.html). La plume sert à l'écran d'ouverture.
import { useEffect, useState } from 'react';

export function Logo({ taille = 22 }: { taille?: number }) {
  return (
    <svg className="logo" width={taille} height={taille} viewBox="0 0 64 64" aria-hidden focusable="false">
      <path d="M30 30C22 26 14 18 8 6c8 6 14 10 22 18z" fill="var(--flamme, #e0661f)" />
      <path d="M30 33C20 31 10 26 4 16c9 5 17 8 26 12z" fill="var(--braise, #a93a1b)" />
      <path d="M30 36c-9 0-17-2-23-8 8 3 15 4 23 4z" fill="var(--or, #c99a2e)" />
      <path d="M34 30c8-4 16-12 22-24-8 6-14 10-22 18z" fill="var(--flamme, #e0661f)" />
      <path d="M34 33c10-2 20-7 26-17-9 5-17 8-26 12z" fill="var(--braise, #a93a1b)" />
      <path d="M34 36c9 0 17-2 23-8-8 3-15 4-23 4z" fill="var(--or, #c99a2e)" />
      <path d="M32 20c4 6 5 16 2 24-1 2-3 2-4 0-3-8-2-18 2-24z" fill="var(--braise, #a93a1b)" />
      <path d="M31 12.5c-1-3.5 0-5.5 2-7.5 0 3 1 5 .5 7.5z" fill="var(--or, #c99a2e)" />
      <path d="M30 44c-2 6-5 10-9 14 5-1 9-4 11-8 2 4 6 7 11 8-4-4-7-8-9-14z" fill="var(--flamme, #e0661f)" />
      <path d="M32 46c-1 4-1 8 0 14 1-6 1-10 0-14z" fill="var(--or, #c99a2e)" />
      <circle cx="32" cy="16" r="3.6" fill="var(--or, #c99a2e)" />
      <path d="M35 15l3.5 1.4-3.5 1.3z" fill="var(--or, #c99a2e)" />
    </svg>
  );
}

/** Nom et marque, tels qu'ils apparaissent dans le menu et à la connexion. */
export const Marque = ({ taille }: { taille?: number }) => <div className="brand"><Logo taille={taille} />PHOENIX</div>;

/** Plume de l'écran d'ouverture : le contour se trace, puis la plume s'allume. */
export function Plume({ taille = 96 }: { taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 64 64" aria-hidden focusable="false">
      <path className="plume-contour" d="M46 5C33 8 22 19 19 34c-1.4 7 0 13 3 18 6-6 12-13 17-21 5-8 8-16 7-26z" fill="var(--flamme, #e0661f)" />
      <path className="plume-plein" d="M44 9C35 13 27 22 24 34c4-6 10-13 20-25z" fill="var(--or, #c99a2e)" />
      <path className="plume-plein" d="M38 24l-8 3M33 33l-7 2" stroke="var(--nav, #1d1b1a)" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path className="plume-tige" d="M45 7C37 23 29 39 17 60" stroke="var(--or, #c99a2e)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Écran d'ouverture, une fois par session : fond neutre, la plume se dessine puis s'efface (3 s, avec deux clignotements).
 *  Il ne bloque aucun clic (pointer-events: none) ; animations coupées si l'utilisateur les a désactivées. */
export function Ouverture() {
  const [visible, setVisible] = useState(() => {
    try { return !sessionStorage.getItem('phoenix.ouverture'); } catch { return false; }
  });
  useEffect(() => {
    if (!visible) return;
    try { sessionStorage.setItem('phoenix.ouverture', '1'); } catch { /* stockage indisponible : l'écran s'affiche quand même */ }
    const t = setTimeout(() => setVisible(false), 3100);
    return () => clearTimeout(t);
  }, [visible]);
  if (!visible) return null;
  return <div className="ouverture" aria-hidden><Plume /><span>PHOENIX</span></div>;
}
