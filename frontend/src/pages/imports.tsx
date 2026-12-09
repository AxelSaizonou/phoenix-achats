// Imports Excel d’Orvaine (US-03, base v1.25). Les règles sont dans la base ; l'écran demande, montre l'aperçu, puis confirme.
//  - Liste de composants : antivirus, lecture par le service Python dans un aperçu, création par l'ING ou le PM.
//  - Exigences d'une datasheet : lecture demandée sur une révision Excel ; une exigence déjà saisie n'est jamais écrasée.
//    v1.41 · E-172, usage 2 : une datasheet PDF est lue par l'IA ; exigences proposées, à vérifier avant la publication.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, formulaire, lireAuto } from '../api';
import { clientDonnees } from '../donnees';
import { ApercuLocal } from '../apercu';
import { t } from '../langue';
import { dateHeure, pluriel } from '../libelles';
import { Badge, Btn, Champ, Dialogue, Notice, Table, useAction } from '../ui';

const ETAT: Record<string, ['green' | 'amber' | 'blue' | 'gray' | 'red', string]> = {
  EN_ATTENTE: ['amber', 'Analyse en cours'], LU: ['blue', 'Aperçu prêt'], ERREUR: ['red', 'Illisible'],
  APPLIQUE: ['green', 'Composants créés'], ABANDONNE: ['gray', 'Abandonné'],
};

export function ImportListe({ packageId, recharger }: { packageId: number; recharger: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [fichier, setFichier] = useState<File | null>(null);
  const { occupe, executer } = useAction();
  const cle = `/interne/packages/${packageId}/imports-liste`;
  const q = useQuery<any[]>({
    queryKey: [cle], enabled: ouvert, queryFn: () => lireAuto<any[]>(cle), // relu par l'écran : ne prolonge pas la session (E-170)
    // relu toutes les 5 s tant que l'antivirus ou la lecture n'ont pas fini
    refetchInterval: (r) => (r.state.data?.[0]?.statut === 'EN_ATTENTE' && r.state.data[0].statut_antivirus !== 'REJETE' ? 5000 : false),
  });
  const dernier = q.data?.[0];
  const actif = dernier && ['EN_ATTENTE', 'LU', 'ERREUR'].includes(dernier.statut) ? dernier : null;
  const relire = () => void clientDonnees.invalidateQueries({ queryKey: [cle] });
  const valides = actif?.lignes.filter((l: any) => !l.erreur).length ?? 0;
  return (
    <>
      <Btn onClick={() => setOuvert(true)}>Importer une liste (Excel)</Btn>
      {ouvert && (
        <Dialogue titre="Importer une liste de composants (Excel)" surFermer={() => setOuvert(false)}
          actions={<>
            <Btn onClick={() => setOuvert(false)}>Fermer</Btn>
            {actif?.statut === 'LU' && <Btn occupe={occupe} onClick={() => void executer(() => api('POST', `/interne/imports-liste/${actif.import_id}/abandon`), 'Import abandonné').then((r) => r && relire())}>Abandonner</Btn>}
            {actif?.statut === 'LU' && <Btn k="primary" occupe={occupe} disabled={!valides}
              onClick={() => void executer(() => api('POST', `/interne/imports-liste/${actif.import_id}/application`), (r: any) => `${pluriel(r.crees, 'composant(s) créé(s)')}`).then((r) => { if (r) { relire(); recharger(); } })}>Créer {pluriel(valides, 'composant(s)')}</Btn>}
            {!actif && <Btn k="primary" occupe={occupe} disabled={!fichier}
              onClick={() => void executer(() => api('POST', cle, formulaire({}, fichier)), 'Fichier déposé : antivirus puis lecture').then((r) => { if (r) { setFichier(null); relire(); } })}>Déposer le fichier</Btn>}
          </>}>
          <Notice>Le fichier doit avoir une ligne d’en-tête avec les colonnes <b>Tag</b>, <b>Désignation</b> et <b>Type</b> (libellé ou code, parmi les types admis pour ce package). Rien n’est créé avant votre confirmation ; la référence de chaque composant est attribuée par Phoenix.</Notice>
          {!actif && <Champ label="Fichier (.xlsx · 50 Mo au plus)"><input className="fichier-input" type="file" accept=".xlsx" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} /></Champ>}
          {!actif && <ApercuLocal fichier={fichier} />}
          {actif && (
            <>
              <p className="flex" style={{ gap: 8 }}><Badge c={ETAT[actif.statut][0]}>{ETAT[actif.statut][1]}</Badge>{actif.nom_origine} · déposé le {dateHeure(actif.demande_le)} par {actif.demande_par_nom}</p>
              {actif.statut_antivirus === 'REJETE' && <Notice k="err">Fichier rejeté par l’antivirus ({actif.motif_rejet}) : abandonnez puis déposez un autre fichier.</Notice>}
              {actif.statut === 'EN_ATTENTE' && actif.statut_antivirus !== 'REJETE' && <Notice>Antivirus puis lecture par le service Python : l’aperçu s’affiche ici dans la minute.</Notice>}
              {actif.message && <Notice k={actif.statut === 'ERREUR' ? 'err' : ''}>{actif.message}</Notice>}
              {actif.statut === 'LU' && (
                <Table entetes={['Ligne', 'Tag', 'Désignation', 'Type', 'État']} lignes={actif.lignes} cle={(l: any) => l.numero}
                  rendu={(l: any) => [l.source, l.tag ?? '—', l.designation ?? '—', l.type_composant ?? '—', l.erreur ? <Badge c="red">{l.erreur}</Badge> : <Badge c="green">À créer</Badge>]} />
              )}
            </>
          )}
        </Dialogue>
      )}
    </>
  );
}

export function ImportDatasheet({ packageId, recharger }: { packageId: number; recharger: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const { occupe, executer } = useAction();
  const cle = `/interne/packages/${packageId}/datasheets-excel`;
  const q = useQuery<any[]>({
    queryKey: [cle], enabled: ouvert, queryFn: () => lireAuto<any[]>(cle), // relu par l'écran : ne prolonge pas la session (E-170)
    refetchInterval: (r) => (r.state.data?.some((x) => ['EN_ATTENTE', 'EN_COURS'].includes(x.import_statut)) ? 5000 : false),
  });
  const relire = () => { void clientDonnees.invalidateQueries({ queryKey: [cle] }); recharger(); };
  return (
    <>
      <Btn onClick={() => setOuvert(true)}>Importer de la datasheet</Btn>
      {ouvert && (
        <Dialogue titre="Lire les exigences d’une datasheet (Excel ou PDF)" surFermer={() => { setOuvert(false); recharger(); }} actions={<Btn onClick={() => { setOuvert(false); recharger(); }}>Fermer</Btn>}>
          <Notice>Phoenix lit, pour chaque composant lié à la datasheet, les caractéristiques de son type : une ligne avec le nom de la caractéristique, la valeur dans la cellule à sa droite. Une exigence déjà saisie n’est jamais remplacée. Relisez ensuite le tableau des exigences (colonne « Source »).</Notice>
          <Notice>{t('Datasheet PDF : l’IA propose les exigences, chacune avec la phrase lue et sa page ; Phoenix garde seulement celles dont la valeur figure dans cette phrase. Chacune reste « à vérifier » par l’ING ou le PM, et la RFQ ne se publie pas avant.')}</Notice>
          <Table entetes={['Datasheet', 'Révision', 'Composants liés', 'Import', '']} lignes={q.data ?? []} cle={(x: any) => x.revision_id}
            vide="Aucune datasheet Excel (.xlsx) ou PDF en vigueur sur ce package : déposez-la dans Documents (famille DS) et liez-la aux composants."
            rendu={(x: any) => [
              <><strong className="mono">{x.reference}</strong> {x.pdf ? <Badge c="blue">{t('PDF · lu par l’IA')}</Badge> : <Badge>Excel</Badge>}<br /><small>{x.titre}</small></>, x.indice_revision, x.nb_composants,
              x.import_statut ? <><Badge c={x.import_statut === 'TERMINE' ? 'green' : x.import_statut === 'EN_ERREUR' ? 'red' : 'amber'}>{x.import_statut === 'TERMINE' ? 'Fait' : x.import_statut === 'EN_ERREUR' ? 'En erreur' : 'En cours'}</Badge>{x.import_message && <><br /><small>{x.import_message}</small></>}</>
                : x.statut_antivirus !== 'SAIN' ? <Badge c="amber">Antivirus : {x.statut_antivirus.toLowerCase()}</Badge> : '—',
              !x.import_statut && <Btn k="small primary" occupe={occupe} disabled={x.statut_antivirus !== 'SAIN' || !x.nb_composants}
                onClick={() => void executer(() => api('POST', `/interne/revisions/${x.revision_id}/import-exigences`), 'Lecture demandée : résultat dans la minute').then((r) => r && relire())}>Lire les exigences</Btn>,
            ]} />
        </Dialogue>
      )}
    </>
  );
}
