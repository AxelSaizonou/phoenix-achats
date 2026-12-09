// Aperçu des fichiers dans Phoenix, portail interne et portail fournisseur : PDF (lecteur du navigateur), classeurs .xlsx
// (xlsx.ts) et .xls (xls.ts), documents Word .docx (docx.ts) et vignette des dessins DWG (dwg.ts), tous lus sans bibliothèque tierce.
//  - Fichier déposé : même lien que le téléchargement (droits décidés par la base, antivirus, journal TELECHARGEMENT), lu en octets.
//  - Fichier choisi avant le dépôt (ApercuLocal) : lu sur le PC de l'utilisateur, rien n'est envoyé.
// Le PDF est affiché depuis une adresse blob: locale de type application/pdf ; le lecteur du navigateur l'isole de la page.
// Pas d'import depuis ui.tsx (ui.tsx importe ce module pour le bouton « Télécharger »).
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconEye, IconX } from '@tabler/icons-react';
import { lireOctets } from './api';
import { Classeur, LIMITES, lettres, lireClasseur } from './xlsx';
import { t as traduire } from './langue';
import { lireClasseurXls } from './xls';
import { Bloc, DocumentWord, lireDocumentWord, Morceau } from './docx';
import { Dessin, lireDessin } from './dwg';

export type Source = { chemin: string } | { fichier: File };
export type TypeApercu = 'pdf' | 'xlsx' | 'xls' | 'docx' | 'dwg';

/** Type d'aperçu d'un fichier d'après son nom ou son type (liste blanche du dépôt, R-DEV-10 : tous les formats admis ont un aperçu). */
export function typeApercu(nom?: string | null, mime?: string | null): TypeApercu | null {
  const n = nom ?? '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(n)) return 'pdf';
  if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || /\.xlsx$/i.test(n)) return 'xlsx';
  if (mime === 'application/vnd.ms-excel' || /\.xls$/i.test(n)) return 'xls';
  if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || /\.docx$/i.test(n)) return 'docx';
  if (mime === 'image/vnd.dwg' || /\.dwg$/i.test(n)) return 'dwg';
  return null;
}

async function charger(source: Source): Promise<{ nom: string; octets: ArrayBuffer }> {
  if ('fichier' in source) return { nom: source.fichier.name, octets: await source.fichier.arrayBuffer() };
  return lireOctets(source.chemin);
}

type Etat =
  | { k: 'chargement' }
  | { k: 'erreur'; message: string }
  | { k: 'format'; nom: string }
  | { k: 'pdf'; nom: string; url: string }
  | { k: 'xlsx'; nom: string; classeur: Classeur }
  | { k: 'docx'; nom: string; doc: DocumentWord }
  | { k: 'dwg'; nom: string; dessin: Dessin; url: string | null };

/** Contenu de l'aperçu (sans cadre) : utilisé dans la fenêtre, dans un onglet ou sous le champ de dépôt. */
export function VueApercu({ source, page, surNom }: { source: Source; page?: number; surNom?: (nom: string) => void }) {
  const [etat, setEtat] = useState<Etat>({ k: 'chargement' });
  useEffect(() => {
    let fini = false;
    let url: string | null = null;
    setEtat({ k: 'chargement' });
    charger(source)
      .then(async ({ nom, octets }) => {
        if (fini) return;
        surNom?.(nom);
        const t = typeApercu(nom);
        if (t === 'pdf') {
          url = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
          setEtat({ k: 'pdf', nom, url });
        } else if (t === 'xlsx' || t === 'xls') {
          const classeur = t === 'xlsx' ? await lireClasseur(octets) : await lireClasseurXls(octets);
          if (!fini) setEtat({ k: 'xlsx', nom, classeur });
        } else if (t === 'docx') {
          const doc = await lireDocumentWord(octets);
          if (!fini) setEtat({ k: 'docx', nom, doc });
        } else if (t === 'dwg') {
          const dessin = lireDessin(octets);
          const v = dessin.vignette;
          url = v ? URL.createObjectURL(new Blob([v.octets], { type: v.type === 'png' ? 'image/png' : 'image/bmp' })) : null;
          setEtat({ k: 'dwg', nom, dessin, url });
        } else setEtat({ k: 'format', nom });
      })
      .catch((e) => !fini && setEtat({ k: 'erreur', message: e?.message || 'Aperçu impossible : téléchargez le fichier.' }));
    return () => { fini = true; if (url) URL.revokeObjectURL(url); };
    // La source change d'identité à chaque rendu du parent : on ne recharge que si le fichier change vraiment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, ['fichier' in source ? source.fichier : source.chemin]);

  if (etat.k === 'chargement') return <p className="tag apercu-attente"><span className="spin" /> {traduire('Préparation de l’aperçu…')}</p>;
  if (etat.k === 'erreur') return <div className="notice err">{etat.message}</div>;
  if (etat.k === 'format') return <div className="notice">Pas d’aperçu pour ce format ({etat.nom}) : téléchargez le fichier pour l’ouvrir.</div>;
  if (etat.k === 'pdf') {
    const src = page ? `${etat.url}#page=${page}` : etat.url;
    return (
      <div className="apercu-vue">
        {/* key : un changement de page recharge le lecteur, sans relire le fichier */}
        <iframe key={src} className="apercu-pdf" src={src} title={`Aperçu de ${etat.nom}${page ? `, page ${page}` : ''}`} />
        <p className="tag apercu-secours">{traduire('Le PDF ne s’affiche pas (certains téléphones) ?')} <a href={src} target="_blank" rel="noopener">{traduire('L’ouvrir dans un nouvel onglet')}</a>.</p>
      </div>
    );
  }
  if (etat.k === 'docx') return <VueWord doc={etat.doc} />;
  if (etat.k === 'dwg') return <VueDessin dessin={etat.dessin} url={etat.url} nom={etat.nom} />;
  return <VueClasseur classeur={etat.classeur} />;
}

// ------------------------------------------------------------------ Word (.docx) : rendu React, jamais de HTML injecté

function Texte({ m }: { m: Morceau }) {
  // Les retours à la ligne du document (<w:br/>) deviennent des <br />
  const parts = m.t.split('\n');
  let x: ReactNode = parts.flatMap((s, i) => (i ? [<br key={`b${i}`} />, s] : [s]));
  if (m.souligne) x = <u>{x}</u>;
  if (m.italique) x = <em>{x}</em>;
  if (m.gras) x = <strong>{x}</strong>;
  return <>{x}</>;
}

function Blocs({ blocs }: { blocs: Bloc[] }) {
  const sortie: ReactNode[] = [];
  let liste: ReactNode[] = [];
  const fermerListe = (cle: number) => { if (liste.length) { sortie.push(<ul key={`l${cle}`}>{liste}</ul>); liste = []; } };
  blocs.forEach((b, i) => {
    if (b.k === 'table') {
      fermerListe(i);
      sortie.push(
        <div className="apercu-word-tableau" key={i}>
          <table><tbody>{b.lignes.map((l, r) => <tr key={r}>{l.map((c, k) => <td key={k}><Blocs blocs={c} /></td>)}</tr>)}</tbody></table>
        </div>,
      );
      return;
    }
    const contenu = b.morceaux.map((m, k) => <Texte key={k} m={m} />);
    if (b.liste) { liste.push(<li key={i}>{contenu}</li>); return; }
    fermerListe(i);
    if (b.titre) {
      const N = `h${Math.min(6, b.titre + 2)}` as 'h3';
      sortie.push(<N key={i}>{contenu}</N>);
    } else sortie.push(<p key={i}>{b.morceaux.length ? contenu : ' '}</p>);
  });
  fermerListe(blocs.length);
  return <>{sortie}</>;
}

function VueWord({ doc }: { doc: DocumentWord }) {
  return (
    <div className="apercu-vue">
      <p className="tag">Lecture seule : texte, titres, listes et tableaux du document. Mise en page, images{doc.images ? ` (${doc.images} dans ce document)` : ''}, en-têtes et pieds de page ne sont pas affichés.</p>
      <div className="apercu-word" tabIndex={0} aria-label="Contenu du document">
        {doc.blocs.length ? <Blocs blocs={doc.blocs} /> : <p className="tag">{traduire('Document sans texte.')}</p>}
      </div>
      {doc.tronque && <div className="notice">{traduire('Document long : l’aperçu s’arrête aux premiers paragraphes. Téléchargez-le pour tout lire.')}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ DWG : vignette enregistrée dans le dessin

function VueDessin({ dessin, url, nom }: { dessin: Dessin; url: string | null; nom: string }) {
  return (
    <div className="apercu-vue">
      <p className="tag">Dessin {dessin.libelle}. {url ? 'Ci-dessous, la vignette enregistrée par le logiciel de CAO, pas le dessin complet : téléchargez-le pour l’ouvrir dans votre outil.' : ''}</p>
      {url
        ? <div className="apercu-dwg"><img src={url} alt={`Vignette du dessin ${nom}`} /></div>
        : <div className="notice">{traduire('Pas de vignette dans ce dessin : téléchargez-le pour l’ouvrir dans votre outil de CAO.')}</div>}
    </div>
  );
}

function VueClasseur({ classeur }: { classeur: Classeur }) {
  const [actif, setActif] = useState(0);
  const f = classeur.feuilles[actif];
  return (
    <div className="apercu-vue apercu-excel">
      <p className="tag">{traduire('Lecture seule : valeurs calculées au dernier enregistrement dans Excel. Formules, couleurs, cellules fusionnées et images ne sont pas affichées.')}</p>
      {classeur.feuilles.length > 1 && (
        // Boutons de type « button » : l'aperçu peut se trouver dans le formulaire de dépôt, un onglet ne doit pas l'envoyer
        <div className="tabs" role="tablist" aria-label="Feuilles du classeur">
          {classeur.feuilles.map((x, i) => <button key={i} type="button" role="tab" aria-selected={i === actif} className={i === actif ? 'active' : ''} onClick={() => setActif(i)}>{x.nom}</button>)}
        </div>
      )}
      {f.lignes.length === 0 ? <p className="tag">{traduire('Feuille vide.')}</p> : (
        <div className="apercu-excel-cadre" tabIndex={0} aria-label={`Feuille ${f.nom}`}>
          <table>
            <thead><tr><th scope="col" aria-label="Ligne" />{f.lignes[0].map((_, i) => <th key={i} scope="col">{lettres(i)}</th>)}</tr></thead>
            <tbody>{f.lignes.map((l, r) => <tr key={r}><th scope="row">{r + 1}</th>{l.map((v, c) => <td key={c} title={v.length > 40 ? v : undefined}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {f.tronquee && <div className="notice">Feuille tronquée : {f.nbLignes} lignes et {f.nbColonnes} colonnes ; l’aperçu montre les {LIMITES.lignes} premières lignes et {LIMITES.colonnes} premières colonnes. Téléchargez le classeur pour tout voir.</div>}
    </div>
  );
}

/** Fenêtre d'aperçu. Échap ne ferme qu'elle, même ouverte au-dessus d'une autre fenêtre ou du panneau de discussion. */
function FenetreApercu({ source, titre, page, surFermer }: { source: Source; titre: string; page?: number; surFermer: () => void }) {
  const [nom, setNom] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); surFermer(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [surFermer]);
  // Portail vers <body> : le bouton est souvent dans une ligne de tableau cliquable ; stopPropagation empêche
  // le clic dans la fenêtre de remonter (par l'arbre React) jusqu'à cette ligne.
  return createPortal(
    <div className="overlay apercu-fenetre" role="dialog" aria-modal aria-label={`Aperçu · ${nom ?? titre}`} onMouseDown={(e) => e.target === e.currentTarget && surFermer()}
      onClick={(e) => e.stopPropagation()}>
      <div className="dlg">
        <div className="apercu-entete">
          <h2>Aperçu · {nom ?? titre}{page ? ` · page ${page}` : ''}</h2>
          <button type="button" className="btn small" onClick={surFermer} aria-label="Fermer l’aperçu"><IconX size={14} stroke={1.8} aria-hidden /></button>
        </div>
        <VueApercu source={source} page={page} surNom={setNom} />
      </div>
    </div>,
    document.body,
  );
}

/** Bouton « Aperçu » d'un fichier déposé : actif seulement quand l'antivirus l'a déclaré sain (comme le téléchargement). */
export function BoutonApercu({ chemin, statut, titre = 'fichier', page, icone }: { chemin: string; statut?: string | null; titre?: string; page?: number; icone?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const dispo = !statut || statut === 'SAIN';
  const source = useMemo(() => ({ chemin }), [chemin]);
  const libelle = `Aperçu${page ? `, page ${page}` : ''}`;
  return (
    <>
      <button type="button" className="btn small" disabled={!dispo} title={dispo ? 'Voir le fichier dans Phoenix, sans le télécharger' : 'Fichier en cours d’analyse antivirus'}
        aria-label={icone ? `${libelle} : ${titre}` : undefined} onClick={(e) => { e.stopPropagation(); setOuvert(true); }}>
        {icone ? <IconEye size={14} stroke={1.6} aria-hidden /> : 'Aperçu'}
      </button>
      {ouvert && <FenetreApercu source={source} titre={titre} page={page} surFermer={() => setOuvert(false)} />}
    </>
  );
}

/** Aperçu du fichier choisi, avant de le déposer : lu sur le PC, rien n'est envoyé. Rien si le format n'a pas d'aperçu. */
export function ApercuLocal({ fichier }: { fichier: File | null }) {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => setOuvert(false), [fichier]);
  const source = useMemo(() => (fichier ? { fichier } : null), [fichier]);
  if (!fichier || !source || !typeApercu(fichier.name, fichier.type)) return null;
  return (
    <div className={`apercu-local${ouvert ? ' ouvert' : ''}`}>
      <button type="button" className="btn small" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <IconEye size={14} stroke={1.6} aria-hidden /> {ouvert ? 'Masquer l’aperçu' : `Aperçu de « ${fichier.name} » avant dépôt`}
      </button>
      {ouvert && <VueApercu source={source} />}
    </div>
  );
}
