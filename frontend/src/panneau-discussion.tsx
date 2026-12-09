import { useEffect, useRef, useState } from 'react';
import { IconExternalLink, IconX } from '@tabler/icons-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formulaire } from './api';
import { type Citation, champCitations, ChargementFil, ChoixCitation, Fil, InfoFil, REGLE_CANAL, regardFil, titreFil } from './pages/messagerie';
import { useSession } from './session';
import { Btn, Champ, Charge, Notice, useAction, useDonnees } from './ui';
import { NonLus, useMarquerLu } from './non-lus';

// N32 (décision d'Axel du 18/11) : panneau latéral non bloquant, ouvert sur la bonne discussion d'une RFQ.
// Son état est dans l'adresse de la page : ?discussion=PRIVE-12 | INTERNE-12 | GENERAL, et &clarification=12 ouvre
// le formulaire de demande de clarification de l'offre 12. Un lien partagé ou une page rechargée rouvre donc le même fil.
type FilChoisi = { canal: 'GENERAL' | 'PRIVE' | 'INTERNE'; offre_id: number | null };

function lireFil(v: string | null): FilChoisi | null {
  if (!v) return null;
  const [canal, offre] = v.split('-');
  if ((canal === 'PRIVE' || canal === 'INTERNE') && Number(offre) > 0) return { canal, offre_id: Number(offre) };
  if (canal === 'GENERAL') return { canal, offre_id: null };
  return null;
}
const ecrireFil = (f: FilChoisi) => (f.offre_id ? `${f.canal}-${f.offre_id}` : f.canal);

/** Comportement commun des panneaux latéraux : le focus entre à l'ouverture et revient au bouton de départ à la
 *  fermeture ; Échap ferme ; la page garde sa place à gauche (marge du contenu). */
export function usePanneau(ouvert: boolean, fermer: () => void) {
  const titreRef = useRef<HTMLHeadingElement>(null);
  const retour = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!ouvert) return;
    retour.current = document.activeElement as HTMLElement | null;
    titreRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer(); };
    window.addEventListener('keydown', k);
    document.body.classList.add('avec-panneau');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('avec-panneau'); retour.current?.focus?.(); };
  }, [ouvert]); // eslint-disable-line react-hooks/exhaustive-deps
  return titreRef;
}

/** Ouvrir ou fermer le panneau en modifiant l'adresse (le reste de l'adresse est gardé). */
export function useDiscussion() {
  const [params, setParams] = useSearchParams();
  const ouvrir = (f: FilChoisi, clarification = false) => setParams((p) => {
    const n = new URLSearchParams(p);
    n.set('discussion', ecrireFil(f));
    if (clarification && f.offre_id) n.set('clarification', String(f.offre_id)); else n.delete('clarification');
    return n;
  });
  const fermer = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('discussion'); n.delete('clarification'); return n; });
  return { fil: lireFil(params.get('discussion')), clarification: Number(params.get('clarification')) || null, ouvrir, fermer };
}

/** Panneau de discussion d'une RFQ ; `surChangement` recharge la page derrière (statut de l'offre après une demande). */
export function PanneauDiscussion({ rfqId, surChangement }: { rfqId: number | string; surChangement?: () => void }) {
  const { fil, clarification, ouvrir, fermer } = useDiscussion();
  const fils = useDonnees<any>(fil ? `/interne/rfq/${rfqId}/fils` : null);
  const chemin = fil ? `/interne/rfq/${rfqId}/messages?canal=${fil.canal}${fil.offre_id ? `&offre=${fil.offre_id}` : ''}` : null;
  const messages = useDonnees<any[]>(chemin);
  const { session } = useSession();
  const { occupe, executer } = useAction();
  const [question, setQuestion] = useState('');
  const [citations, setCitations] = useState<Citation[]>([]);
  const [choix, setChoix] = useState(false);
  const [envoyee, setEnvoyee] = useState<string | null>(null);
  const titreRef = usePanneau(!!fil, fermer);
  useEffect(() => { setQuestion(''); setCitations([]); setEnvoyee(null); }, [clarification]);
  const liste: any[] = fils.data?.fils ?? [];
  const actuel = fil ? liste.find((f) => f.canal === fil.canal && f.offre_id === fil.offre_id) : undefined;
  // v1.30 · Le fil affiché est marqué lu (avant le retour anticipé : les hooks restent dans le même ordre)
  useMarquerLu(fil ? `/interne/rfq/${rfqId}/fils/lecture` : null, fil ? { canal: fil.canal, ...(fil.offre_id ? { offre_id: fil.offre_id } : {}) } : null,
    Number(actuel?.non_lus ?? 0), messages.data ? messages.data.length : null, fils.recharger);

  if (!fil) return null;
  // Ouvert sur une offre : onglets Privé, Interne (le fil interne est propre à chaque offre) et Général.
  // Ouvert sur le fil général (en-tête de la RFQ) : une liste pour choisir n'importe quel fil de la consultation.
  const offre = fil.offre_id;
  const onglets: [FilChoisi, string][] = offre
    ? [[{ canal: 'PRIVE', offre_id: offre }, 'Privé'], [{ canal: 'INTERNE', offre_id: offre }, 'Interne'], [{ canal: 'GENERAL', offre_id: null }, 'Général']]
    : [];
  const prive = liste.find((f) => f.canal === 'PRIVE' && f.offre_id === offre);
  const versMessagerie = `/messagerie?rfq=${rfqId}&canal=${fil.canal}${fil.offre_id ? `&offre=${fil.offre_id}` : ''}`;
  const demande = clarification && fil.canal === 'PRIVE' && fil.offre_id === clarification && !envoyee;
  const regard = regardFil(actuel, fils.data?.rfq);

  const envoyerDemande = () => void executer(
    () => api('POST', `/interne/offres/${clarification}/clarification`, { question, citations: citations.map(({ revision_id, page, section }) => ({ revision_id, page, section })) }),
    'Demande de clarification envoyée',
  ).then((r) => {
    if (!r) return;
    setEnvoyee(prive?.titre?.replace(/^Privé · /, '') ?? 'le fournisseur');
    messages.recharger(); fils.recharger(); surChangement?.();
  });

  return (
    <div className="panneau" role="dialog" aria-modal="false" aria-labelledby="panneau-titre">
      <div className="panneau-tete">
        <h2 id="panneau-titre" ref={titreRef} tabIndex={-1}>{actuel ? titreFil(actuel) : 'Discussion'}</h2>
        <div className="flex">
          <Link className="btn small" to={versMessagerie}><IconExternalLink size={14} stroke={1.6} aria-hidden />Ouvrir dans la messagerie</Link>
          <button type="button" className="btn small icone" aria-label="Fermer le panneau" onClick={fermer}><IconX size={16} stroke={1.8} aria-hidden /></button>
        </div>
      </div>
      {onglets.length > 0 ? (
        <div className="tabs" role="tablist">
          {onglets.map(([f, libelle]) => {
            const choisi = f.canal === fil.canal && f.offre_id === fil.offre_id;
            const n = liste.find((x) => x.canal === f.canal && x.offre_id === f.offre_id)?.non_lus;
            return <button key={libelle} role="tab" aria-selected={choisi} className={choisi ? 'active' : ''} onClick={() => ouvrir(f)}>{libelle}<NonLus n={n} /></button>;
          })}
        </div>
      ) : (
        <div className="pad-sm">
          <label className="picker-champ"><span>Fil de la consultation</span>
            <select value={ecrireFil(fil)} onChange={(e) => { const f = lireFil(e.target.value); if (f) ouvrir(f); }}>
              {liste.map((f) => <option key={`${f.canal}-${f.offre_id}`} value={ecrireFil(f)}>{f.titre}{Number(f.non_lus) ? ` · ${f.non_lus} non lu${Number(f.non_lus) > 1 ? 's' : ''}` : ''}</option>)}
            </select>
          </label>
        </div>
      )}
      <div className="panneau-corps">
        {envoyee && (
          <div className="pad-sm">
            <Notice k="ok">Demande envoyée à {envoyee}. Le fournisseur la lit dans son fil privé et peut déposer une révision de son offre.</Notice>
            <div className="flex">
              <Btn k="primary" onClick={fermer}>Fermer le panneau</Btn>
              <Btn onClick={() => { setEnvoyee(null); ouvrir(fil); }}>Continuer la discussion</Btn>
            </div>
          </div>
        )}
        {demande && (
          <form className="pad-sm demande-clarification" onSubmit={(e) => { e.preventDefault(); envoyerDemande(); }}>
            <h3>Demande de clarification</h3>
            <Champ label="Question au fournisseur" aide="Obligatoire : elle part dans son fil privé, et l’offre passe « en clarification ».">
              <textarea rows={4} required value={question} onChange={(e) => setQuestion(e.target.value)} />
            </Champ>
            {citations.length > 0 && (
              <div className="chips" style={{ marginTop: 8 }}>
                {citations.map((c, i) => <span className="chip flex" key={i}>{c.libelle}<button type="button" className="btn small icone" aria-label={`Retirer ${c.libelle}`} onClick={() => setCitations(citations.filter((_, j) => j !== i))}><IconX size={12} stroke={1.8} aria-hidden /></button></span>)}
              </div>
            )}
            <div className="flex" style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <Btn onClick={() => setChoix(true)} disabled={citations.length >= 10}>Citer un document Phoenix</Btn>
              <div className="flex">
              <Btn onClick={fermer}>Annuler</Btn>
              <button className="btn primary" type="submit" disabled={occupe || !question.trim()}>{occupe && <span className="spin" />}Envoyer la demande</button>
              </div>
            </div>
            {choix && <ChoixCitation chemin={`/interne/rfq/${rfqId}/citables?canal=PRIVE`} surFermer={() => setChoix(false)} surChoix={(c) => { setCitations([...citations, c]); setChoix(false); }} />}
          </form>
        )}
        <div className={regard.interne ? 'fil-interne' : ''}>
        <InfoFil>{REGLE_CANAL[fil.canal]}</InfoFil>
        <Charge d={messages} attente={<ChargementFil />}>
          {(lst) => (
            <Fil messages={lst} moiId={session?.compte.id} ecriture={!demande && !!actuel?.ouvert} visibilite={regard.visibilite} libelleEnvoi={regard.envoi} ferme={demande ? undefined : regard.ferme}
              telechargement={(f) => `/interne/pieces-jointes/${f}/fichier`}
              citables={`/interne/rfq/${rfqId}/citables?canal=${fil.canal}`} telechargementCitation={(r) => `/interne/revisions/${r}/fichier`}
              envoyer={async (contenu, fichier, cites) => { const r = await api('POST', `/interne/rfq/${rfqId}/messages`, formulaire({ canal: fil.canal, offre_id: fil.offre_id, contenu, citations: champCitations(cites) }, fichier)); messages.recharger(); fils.recharger(); return r; }} />
          )}
        </Charge>
        </div>
      </div>
    </div>
  );
}
