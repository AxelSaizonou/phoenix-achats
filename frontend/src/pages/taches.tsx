// Mes tâches (amélioration 11 du 20/11) : tout ce qui attend le compte, rangé par projet. La liste vient de l'API
// (même requête que « À votre attention » de la vue d'ensemble) : une tâche n'apparaît que sur les projets où le
// compte a le rôle que la base exige pour la faire. Les filtres sont propres à l'écran (aucun appel de plus).
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Coque } from '../coque';
import { dateHeure, pluriel } from '../libelles';
import { Badge, Btn, Charge, Panel, Titre, useDonnees } from '../ui';
import { t as traduire } from '../langue';

import { FAMILLES, grouperTaches, type Tache } from '../taches';

export function MesTaches() {
  const d = useDonnees<Tache[]>('/interne/taches');
  const navigate = useNavigate();
  const [projet, setProjet] = useState('');
  // Adresse filtrée (?famille=OFFRES) : gardée pour les liens directs
  const [params] = useSearchParams();
  const [famille, setFamille] = useState(() => (FAMILLES.some(([k]) => k === params.get('famille')) ? params.get('famille')! : ''));
  return (
    <Coque fil="Mes tâches">
      <Charge d={d}>
        {(liste) => {
          const projets = [...new Map(liste.map((t) => [t.projet_id, t])).values()].sort((a, b) => a.code_projet.localeCompare(b.code_projet));
          const groupes = grouperTaches(liste, projet, famille);
          const n = groupes.reduce((s, g) => s + g.taches.length, 0);
          return (
            <>
              <Titre titre="Mes tâches" sous={liste.length ? traduire('{n} action(s) vous attendent, sur {p} projet(s).', { n: liste.length, p: projets.length }) : 'Rien n’attend votre action.'} />
              <div className="picker">
                <label className="picker-champ"><span>Projet</span><select value={projet} onChange={(e) => setProjet(e.target.value)}>
                  <option value="">{traduire('Tous les projets')}</option>
                  {projets.map((p) => <option key={p.projet_id} value={p.projet_id}>{p.code_projet} · {p.projet_nom}</option>)}
                </select></label>
              </div>
              {/* 23/11 (N36, décision d'Axel) : les pastilles d'actions quittent la vue d'ensemble (doublon avec « À votre attention »)
                  et deviennent ici le filtre par type, à la place de la liste déroulante : un clic, compteurs visibles. */}
              {liste.length > 0 && (
                <div className="actions-liste filtre-taches" role="group" aria-label={traduire('Filtrer par type')} data-visite="actions">
                  {[['', traduire('Toutes les tâches'), FAMILLES.flatMap(([, , ty]) => ty)] as [string, string, string[]], ...FAMILLES.map(([k, l, ty]) => [k, traduire(l), ty] as [string, string, string[]])].map(([k, l, types]) => {
                    const c = liste.filter((t) => (k === '' || types.includes(t.type)) && (!projet || String(t.projet_id) === projet)).length;
                    if (k !== '' && c === 0 && famille !== k) return null;
                    return (
                      <button key={k || 'toutes'} type="button" className="action-rapide" aria-pressed={famille === k} onClick={() => setFamille(k)}>
                        <span>{l}</span><span className="compteur">{c}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {liste.length > 0 && n === 0 && <div className="etat vide">Aucune tâche pour ce filtre.</div>}
              {liste.length === 0 && <div className="etat vide">Rien n’attend votre action. Les tâches apparaissent ici quand une offre, un document, un commentaire ou une décision attend votre rôle sur l’un de vos projets.</div>}
              {groupes.map((g) => (
                <Panel key={g.code} titre={`${g.code} · ${g.nom}`} droite={<Badge c="amber">{pluriel(g.taches.length, 'action(s)')}</Badge>}>
                  {g.taches.map((t, i) => (
                    <div className="task" key={i}>
                      <span className="dot" />
                      <div>{t.titre}<small className="tag" style={{ display: 'block', marginTop: 5 }}>{t.detail}{t.le ? ` · ${dateHeure(t.le)}` : ''}</small></div>
                      <Btn onClick={() => navigate(t.lien)}>Ouvrir</Btn>
                    </div>
                  ))}
                </Panel>
              ))}
            </>
          );
        }}
      </Charge>
    </Coque>
  );
}
