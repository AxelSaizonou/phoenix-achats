// v1.36 · E-172 : l'IA aide à noter et explique le classement ; l'humain note et choisit.
// Notes proposées (usage 3) : affichées à côté de la note de l'ingénieur, jamais recopiées dans la note, jamais comptées.
// Classement expliqué (usage 4) : texte rédigé par l'IA sur le classement calculé par Phoenix ; dit périmé si une note a
// changé depuis. Écrans internes seulement : la base ferme ces données à l'API fournisseur (E-127).
// 01/12 (issue #139) : jamais de note proposée sans phrase de l'offre (« information absente de l'offre ») ; avantages et
// inconvénients calculés sur les notes par le service, l'IA ne rédige que le texte ; l'écran se met à jour seul.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, lireAuto } from '../api';
import { langue, t as traduire } from '../langue';
import { dateHeure, nb } from '../libelles';
import { Badge, Btn, Notice, Panel, Table, useAction } from '../ui';

type Demande = { type_travail: string; statut: string; message: string | null; termine_le: string | null };

const TYPE = { notes: 'SUGGESTION_NOTES_IA', explication: 'EXPLICATION_CLASSEMENT_IA' } as const;
const enCours = (demandes: Demande[] | undefined, type: string) =>
  !!demandes?.some((z) => z.type_travail === type && (z.statut === 'EN_ATTENTE' || z.statut === 'EN_COURS'));
/** La dernière demande de notes s'est terminée sans erreur : sur une offre lue, un critère sans proposition = information
 *  absente de l'offre. */
export const notesTerminees = (demandes: Demande[] | undefined) =>
  !!demandes?.some((z) => z.type_travail === TYPE.notes && !['EN_ATTENTE', 'EN_COURS', 'EN_ERREUR'].includes(z.statut));

function etatDemande(demandes: Demande[] | undefined, type: string) {
  const d = demandes?.find((z) => z.type_travail === type);
  if (!d) return null;
  if (d.statut === 'EN_ATTENTE' || d.statut === 'EN_COURS') return <Badge c="blue">{traduire('IA en cours : la page se met à jour toute seule')}</Badge>;
  if (d.statut === 'EN_ERREUR') return <Badge c="red">{traduire('Demande à l’IA en erreur')}</Badge>;
  return d.message ? <span className="tag">{d.message}</span> : null;
}

/** Tant qu'une demande à l'IA est en cours, relit la page toutes les 15 s sans prolonger la session (E-170) et met
 *  l'écran à jour quand elle se termine. `suivi` = la route de la page (même clé de cache que useDonnees). */
function useSuiviIA(suivi: string | undefined, type: string, actif: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!suivi || !actif) return;
    const h = window.setInterval(() => {
      lireAuto<any>(suivi).then((r) => {
        if (!enCours(r?.ia?.demandes, type)) client.setQueryData([suivi], r);
      }).catch(() => undefined); // un échec ponctuel n'interrompt rien : nouvel essai 15 s plus tard
    }, 15_000);
    return () => window.clearInterval(h);
  }, [suivi, type, actif, client]);
}

/** Bouton « Proposer des notes (IA) » ou « Expliquer le classement (IA) », avec l'état de la dernière demande. */
export function DemandeIA({ rfqId, demande, demandes, libelle, surFait, suivi }: {
  rfqId: number; demande: 'notes' | 'explication'; demandes?: Demande[]; libelle: string; surFait: () => void; suivi?: string;
}) {
  const { occupe, executer } = useAction();
  const type = TYPE[demande];
  const enCoursIci = enCours(demandes, type);
  useSuiviIA(suivi, type, enCoursIci);
  return (
    <span className="flex">
      <Btn occupe={occupe} disabled={enCoursIci} onClick={() => void executer(() => api('POST', `/interne/rfq/${rfqId}/ia/${demande}`),
        traduire('Demande envoyée à l’IA')).then((r) => r && surFait())}>{traduire(libelle)}</Btn>
      {etatDemande(demandes, type)}
    </span>
  );
}

/** Note proposée par l'IA pour une case de la grille : petite, sous la note de l'ingénieur, jamais à sa place. */
export function NoteProposee({ s, absente }: { s?: { note: number | string; justification: string }; absente?: boolean }) {
  if (!s) {
    return absente
      ? <small className="muted" style={{ display: 'block' }} title={traduire('Information absente de l’offre : l’IA ne propose pas de note.')}>{traduire('IA')} : —</small>
      : null;
  }
  return <small className="muted" style={{ display: 'block' }} title={s.justification}>{traduire('IA')} : {nb(Number(s.note))}</small>;
}

/** Bloc de la fenêtre de note : la proposition de l'IA et son appui, à vérifier ; la note reste à saisir. */
export function PropositionDansLaSaisie({ s, absente }: {
  s?: { note: number | string; justification: string; citation: string | null; page: number | null }; absente?: boolean;
}) {
  if (!s) return absente ? <Notice>{traduire('L’IA n’a trouvé dans l’offre aucune phrase sur ce critère : pas de note proposée.')}</Notice> : null;
  return (
    <Notice>
      <b>{traduire('Proposition de l’IA, à vérifier')} : {nb(Number(s.note))} / 5.</b> {s.justification}
      {s.citation && <> « {s.citation} »{s.page ? ` (p. ${s.page})` : ''}</>}
      <div className="tag">{traduire('Seule la note que vous saisissez compte dans le score.')}</div>
      {langue === 'en' && <div className="tag">{traduire('Texte rédigé en français par l’IA.')}</div>}
    </Notice>
  );
}

/** Panneau « Classement expliqué par l'IA » de la comparaison. */
export function ExplicationIA({ rfqId, ia, peutDemander, surFait, suivi }: {
  rfqId: number; ia?: { explication: any; demandes: Demande[] }; peutDemander: boolean; surFait: () => void; suivi?: string;
}) {
  const e = ia?.explication;
  const redaction = enCours(ia?.demandes, TYPE.explication);
  return (
    <Panel titre={traduire('Classement expliqué par l’IA')}
      droite={peutDemander ? <DemandeIA rfqId={rfqId} demande="explication" demandes={ia?.demandes} libelle={e ? 'Réexpliquer le classement (IA)' : 'Expliquer le classement (IA)'} surFait={surFait} suivi={suivi} /> : undefined}>
      {!e ? (
        <div className="etat vide">{redaction
          ? traduire('L’IA rédige l’explication : elle s’affichera ici dans quelques minutes.')
          : traduire('Pas encore d’explication. Elle se demande une fois au moins une offre entièrement notée.')}</div>
      ) : (
        <>
          {!e.a_jour && <Notice k="err">{traduire('Périmée : une note a changé depuis cette explication. Redemandez-la.')}</Notice>}
          <p>{e.texte}</p>
          <Table entetes={['Rang', 'Fournisseur', 'Avantages', 'Inconvénients']} lignes={e.tableau} cle={(l: any) => l.fournisseur}
            rendu={(l: any) => [l.rang, l.fournisseur,
              l.avantages.length ? <ul>{l.avantages.map((a: string) => <li key={a}>{a}</li>)}</ul> : '—',
              l.inconvenients.length ? <ul>{l.inconvenients.map((a: string) => <li key={a}>{a}</li>)}</ul> : '—']} />
          <div className="tag">
            {traduire('Texte rédigé par l’IA, à vérifier ; avantages et inconvénients calculés sur les notes de l’ingénieur. L’IA ne modifie pas le classement et ne choisit pas.')}
            {langue === 'en' && <> {traduire('Texte rédigé en français par l’IA.')}</>}
            {' '}<Badge c="blue">{e.hebergement === 'UE' ? 'Azure UE' : 'Modèle local'}</Badge> {e.modele} · {dateHeure(e.explique_le)}
          </div>
        </>
      )}
    </Panel>
  );
}
