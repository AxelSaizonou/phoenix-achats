// Lecteur PDF avec surlignage des passages qui ont servi au préremplissage (fiche d'une offre, onglet « PDF de l'offre »).
// Pourquoi PDF.js : le lecteur intégré du navigateur ne permet pas de dessiner par-dessus une page.
// pdfjs-dist 6.5.438 (Mozilla, Apache 2.0, le lecteur de Firefox) : chargé seulement à l'ouverture de l'onglet ;
// cette version n'utilise ni eval ni new Function (faille CVE-2024-4367 corrigée depuis 4.2.67).
// Le fichier passe par la même route que le téléchargement (droits décidés par la base, antivirus, journal).
import { useEffect, useMemo, useRef, useState } from 'react';
import { lireOctets } from './api';
import { t as traduire } from './langue';
import { localiser, type Mesure, type MorceauTexte, type Rect } from './surlignage';

export type Marque = { champ: string; libelle: string; valeur: string; page: number };
type Cadre = { champ: string; libelle: string; x: number; y: number; l: number; h: number };
type PagePdf = { numero: number; largeur: number; hauteur: number };

const PAGES_MAX = 80;

/** Mesure d'un texte dans la police indiquée par PDF.js (famille de repli : sans-serif, serif ou monospace).
 *  Ce n'est qu'une proportion à l'intérieur d'un morceau : surlignage.ts la ramène à la largeur réelle du morceau. */
function mesureur(styles: Record<string, { fontFamily?: string }>): Mesure | undefined {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return undefined;
  return (texte, morceau) => {
    ctx.font = `100px ${styles[morceau.fontName ?? '']?.fontFamily || 'sans-serif'}`;
    return ctx.measureText(texte).width;
  };
}

async function chargerPdfJs() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export function PdfSurligne({ chemin, marques, actif, page, surChoix }: { chemin: string; marques: Marque[]; actif?: string; page?: number; surChoix: (champ: string) => void }) {
  const cadreRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<any>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pages, setPages] = useState<PagePdf[]>([]);
  const [largeur, setLargeur] = useState(0);
  const [trouves, setTrouves] = useState<Record<string, Rect[] | null>>({});

  // 1. Le fichier (une seule lecture) et PDF.js
  useEffect(() => {
    let fini = false, lien: string | null = null, tache: any = null;
    setDoc(null); setErreur(null); setPages([]); setTrouves({});
    Promise.all([lireOctets(chemin), chargerPdfJs()])
      .then(async ([{ octets }, pdfjs]) => {
        if (fini) return;
        lien = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
        setUrl(lien);
        // PDF.js prend possession du tampon : on lui en donne une copie, le lien de secours garde l'original
        tache = pdfjs.getDocument({ data: new Uint8Array(octets.slice(0)) });
        const d = await tache.promise;
        if (fini) { d.destroy(); return; }
        const liste: PagePdf[] = [];
        for (let n = 1; n <= Math.min(d.numPages, PAGES_MAX); n++) {
          const v = (await d.getPage(n)).getViewport({ scale: 1 });
          liste.push({ numero: n, largeur: v.width, hauteur: v.height });
        }
        if (fini) return;
        setPages(liste);
        setDoc(d);
      })
      .catch((e) => !fini && setErreur(e?.message || 'Lecture du PDF impossible : téléchargez-le.'));
    return () => { fini = true; tache?.destroy?.(); if (lien) URL.revokeObjectURL(lien); };
  }, [chemin]);

  // 2. Largeur disponible (zoom à la largeur)
  useEffect(() => {
    const el = cadreRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLargeur(el.clientWidth - 24));
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc]);

  // 3. Où sont les valeurs ? Texte des seules pages qui portent une valeur préremplie
  // (clé stable : le parent recrée la liste à chaque rendu, la recherche ne doit pas repartir pour autant)
  const cleMarques = JSON.stringify(marques);
  useEffect(() => {
    if (!doc) return;
    let fini = false;
    (async () => {
      const r: Record<string, Rect[] | null> = {};
      const parPage = new Map<number, Marque[]>();
      for (const m of marques) parPage.set(m.page, [...(parPage.get(m.page) ?? []), m]);
      for (const [n, ms] of parPage) {
        if (n > doc.numPages) { for (const m of ms) r[m.champ] = null; continue; }
        const contenu = await (await doc.getPage(n)).getTextContent();
        const morceaux = (contenu.items as any[]).filter((x) => typeof x.str === 'string') as MorceauTexte[];
        const mesure = mesureur(contenu.styles ?? {});
        for (const m of ms) r[m.champ] = localiser(morceaux, m.champ, m.valeur, mesure);
      }
      if (!fini) setTrouves(r);
    })().catch(() => undefined);
    return () => { fini = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, cleMarques]);

  // 4. Aller à la valeur active (centrée), sinon au haut de la page demandée. On ne fait défiler que le cadre du PDF,
  // jamais la fenêtre (scrollIntoView ferait aussi défiler la page de l'offre). Relancé quand la mise en page change.
  const [poses, setPoses] = useState(0);
  useEffect(() => {
    const boite = cadreRef.current;
    const cible = page ?? marques.find((m) => m.champ === actif)?.page;
    if (!boite || !cible || !pages.length || largeur <= 0) return;
    const el = (actif && boite.querySelector<HTMLElement>(`.pdf-cadre[data-champ="${actif}"]`)) || boite.querySelector<HTMLElement>(`[data-page="${cible}"]`);
    if (!el) return;
    const haut = el.getBoundingClientRect().top - boite.getBoundingClientRect().top + boite.scrollTop;
    const centre = el.classList.contains('pdf-cadre') ? haut - boite.clientHeight / 3 : haut - 8;
    boite.scrollTo({ top: Math.max(0, centre), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, actif, pages, largeur, poses]);

  const echelle = (p: PagePdf) => (largeur > 0 ? Math.min(largeur / p.largeur, 2) : 1);
  const nonTrouves = marques.filter((m) => trouves[m.champ] === null);

  if (erreur) return <div className="notice err">{erreur}</div>;
  return (
    <div className="pdf-surligne">
      <div className="pdf-legende" aria-label="Valeurs préremplies et leur place dans le PDF">
        {marques.map((m) => {
          const etat = !(m.champ in trouves) ? 'attente' : trouves[m.champ] ? 'trouve' : 'absent';
          return (
            <button key={m.champ} type="button" className={`pdf-puce ${etat}${actif === m.champ ? ' actif' : ''}`} onClick={() => surChoix(m.champ)}
              title={etat === 'absent' ? `Valeur non retrouvée telle quelle dans le texte de la page ${m.page}` : `Page ${m.page}`}>
              <b>{m.libelle}</b> <span>{m.valeur}</span> <small>p. {m.page}{etat === 'absent' ? ' · non retrouvée' : ''}</small>
            </button>
          );
        })}
      </div>
      {!doc ? <p className="tag"><span className="spin" /> {traduire('Préparation du PDF…')}</p> : (
        <div className="pdf-pages" ref={cadreRef} tabIndex={0} aria-label="Pages du PDF de l’offre">
          {pages.map((p) => (
            <PageSurlignee key={p.numero} doc={doc} page={p} echelle={echelle(p)} actif={actif} surPose={() => setPoses((n) => n + 1)}
              cadres={marques.filter((m) => m.page === p.numero && trouves[m.champ]).flatMap((m) => (trouves[m.champ] as Rect[]).map((r) => ({ champ: m.champ, libelle: m.libelle, r })))} />
          ))}
          {doc.numPages > PAGES_MAX && <p className="tag">{traduire('Aperçu limité aux {n} premières pages sur {total}.', { n: PAGES_MAX, total: doc.numPages })}</p>}
        </div>
      )}
      {nonTrouves.length > 0 && <p className="tag pdf-note">Non retrouvé dans le texte de la page : {nonTrouves.map((m) => `${m.libelle} (p. ${m.page})`).join(', ')}. Le PDF est peut-être scanné, ou la valeur a été reformulée : vérifiez à l’œil.</p>}
      {url && <p className="tag apercu-secours">{traduire('Lecture difficile ?')} <a href={url} target="_blank" rel="noopener">{traduire('Ouvrir le PDF dans un nouvel onglet')}</a>.</p>}
    </div>
  );
}

/** Une page : dessinée quand elle approche de l'écran, cadres posés par-dessus en coordonnées de la page. */
function PageSurlignee({ doc, page, echelle, cadres, actif, surPose }: { doc: any; page: PagePdf; echelle: number; cadres: { champ: string; libelle: string; r: Rect }[]; actif?: string; surPose: () => void }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const boite = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [vue, setVue] = useState<any>(null);

  useEffect(() => {
    const el = boite.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !toile.current) return;
    let tache: any = null, fini = false;
    (async () => {
      const p = await doc.getPage(page.numero);
      if (fini) return;
      const v = p.getViewport({ scale: echelle });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const c = toile.current!;
      c.width = Math.floor(v.width * dpr); c.height = Math.floor(v.height * dpr);
      c.style.width = `${v.width}px`; c.style.height = `${v.height}px`;
      tache = p.render({ canvas: c, viewport: v, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await tache.promise.catch(() => undefined);
      if (!fini) setVue(v);
    })();
    return () => { fini = true; tache?.cancel?.(); };
  }, [visible, doc, page.numero, echelle]);

  const poses: Cadre[] = useMemo(() => {
    if (!vue) return [];
    return cadres.map(({ champ, libelle, r }) => {
      const [ax, ay] = vue.convertToViewportPoint(r[0], r[1]);
      const [bx, by] = vue.convertToViewportPoint(r[2], r[3]);
      return { champ, libelle, x: Math.min(ax, bx) - 2, y: Math.min(ay, by) - 2, l: Math.abs(bx - ax) + 4, h: Math.abs(by - ay) + 4 };
    });
  }, [vue, cadres]);
  // Le parent recentre la valeur active une fois les cadres posés
  const nbPoses = poses.length;
  useEffect(() => { if (nbPoses) surPose(); }, [nbPoses]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="pdf-page" data-page={page.numero} ref={boite} style={{ width: page.largeur * echelle, height: page.hauteur * echelle }}>
      <canvas ref={toile} aria-hidden />
      {poses.map((k, i) => (
        <div key={`${k.champ}-${i}`} data-champ={k.champ} className={`pdf-cadre${actif === k.champ ? ' actif' : ''}`} style={{ left: k.x, top: k.y, width: k.l, height: k.h }}
          role="img" title={k.libelle} aria-label={`${k.libelle}, valeur préremplie lue ici (page ${page.numero})`}>
          {i === poses.findIndex((z) => z.champ === k.champ) && <span className="pdf-etiquette">{k.libelle}</span>}
        </div>
      ))}
      <span className="pdf-numero">Page {page.numero}</span>
    </div>
  );
}
