// US-31 · Lettre RFQ préremplie avec les données du package. Rien n'est inventé : une valeur absente est écrite
// « [à compléter] » et listée en tête ; la liste n'est pas imprimée. L'ING et le PM relisent, puis enregistrent en PDF
// depuis le navigateur (Imprimer › Enregistrer au format PDF). Lecture seule : rien n'est enregistré dans Phoenix.
import { IconArrowLeft } from '@tabler/icons-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Coque } from '../coque';
import { date, dateHeure, nomme, pluriel } from '../libelles';
import { Btn, Charge, Notice, useDonnees } from '../ui';

const MANQUE = <span className="a-completer">[à compléter]</span>;
const nb = (v: unknown) => (v === null || v === undefined ? '' : Number(v).toLocaleString('fr-BE'));

function exigee(e: any) {
  const u = e.unite ? ` ${e.unite}` : '';
  if (e.operateur === 'MIN') return `≥ ${nb(e.valeur_min)}${u}`;
  if (e.operateur === 'MAX') return `≤ ${nb(e.valeur_max)}${u}`;
  if (e.operateur === 'PLAGE') return `${nb(e.valeur_min)} à ${nb(e.valeur_max)}${u}`;
  return e.valeur_texte ?? `${nb(e.valeur_min)}${u}`;
}

export function LettreRfq() {
  const { id } = useParams();
  const navigate = useNavigate();
  const d = useDonnees<any>(`/interne/rfq/${id}/lettre`);
  return (
    <Coque fil={<>Consultations / {d.data ? nomme(d.data.rfq.package_nom, d.data.rfq.numero_rfq, 40) : '…'} / Lettre</>}>
      <Charge d={d}>
        {(x: any) => (
          <>
            <div className="non-imprime">
              <button className="back" onClick={() => navigate(`/rfq/${id}`)}><IconArrowLeft size={14} stroke={1.6} aria-hidden />{nomme(x.rfq.package_nom, x.rfq.numero_rfq, 40)}</button>
              {x.manquants.length
                ? <Notice k="err"><b>{pluriel(x.manquants.length, 'valeur(s) absente(s)')}</b>, écrites « [à compléter] » dans la lettre : {x.manquants.join(' · ')}. Complétez-les dans Phoenix puis rechargez, ou à la main dans le PDF.</Notice>
                : <Notice k="ok">Toutes les données du package sont présentes. Relisez la lettre avant de la joindre au dossier.</Notice>}
              <div className="flex" style={{ gap: 8, margin: '12px 0' }}>
                <Btn k="primary" onClick={() => window.print()}>Enregistrer en PDF (imprimer)</Btn>
                <Btn onClick={() => d.recharger()}>Recharger les données</Btn>
              </div>
            </div>

            <article className="lettre-rfq">
              <header>
                <div><strong>{x.rfq.projet_nom}</strong><br />Projet {x.rfq.code_projet} · client {x.entete?.client ?? MANQUE}</div>
                <div style={{ textAlign: 'right' }}>Demande de prix <strong>{x.rfq.numero_rfq}</strong>, révision {x.rfq.indice_revision}<br />Établie le {date(x.genere_le)}</div>
              </header>

              <h1>Demande de prix · package {x.rfq.code_package} · {x.rfq.package_nom}</h1>
              <p>Madame, Monsieur,</p>
              <p>Dans le cadre du projet {x.rfq.projet_nom}, nous vous invitons à remettre une offre pour les équipements décrits ci-dessous, au plus tard le <strong>{x.rfq.date_limite ? dateHeure(x.rfq.date_limite) : MANQUE}</strong>, par le portail fournisseur Phoenix.</p>

              <h2>1. Équipements demandés</h2>
              {x.composants.length ? x.composants.map((k: any) => (
                <section key={k.composant_id}>
                  <h3>{k.tag ?? MANQUE} · {k.designation} <small>({k.reference}{k.type_composant ? ` · ${k.type_composant}` : ''})</small></h3>
                  {k.exigences.length ? (
                    <table><thead><tr><th>Caractéristique</th><th>Valeur exigée</th><th>Non négociable</th></tr></thead>
                      <tbody>{k.exigences.map((e: any, i: number) => <tr key={i}><td>{e.caracteristique}</td><td>{exigee(e)}</td><td>{e.critique ? 'oui' : 'non'}</td></tr>)}</tbody></table>
                  ) : <p>Exigences : {MANQUE}</p>}
                </section>
              )) : <p>{MANQUE}</p>}

              <h2>2. Documents joints</h2>
              {x.dossier.length ? <ul>{x.dossier.map((p: any) => <li key={p.revision_id}>{p.reference} · {p.titre}, révision {p.indice_revision}</li>)}</ul> : <p>{MANQUE}</p>}

              <h2>3. Pièces à remettre avec l'offre</h2>
              {x.pieces_demandees.length ? <ul>{x.pieces_demandees.map((p: any) => <li key={p.type_piece}>{p.libelle}{p.obligatoire ? ' (obligatoire)' : ''}{p.formats_admis?.length ? ` · formats : ${p.formats_admis.map((f: string) => f.split('/').pop()).join(', ')}` : ''}</li>)}</ul> : <p>{MANQUE}</p>}

              {/* Jamais de critères ni de poids dans la lettre : la grille est interne (E-08, E-127) */}
              <p>Les questions sont posées par la messagerie du portail ; les réponses d'intérêt général sont publiées à tous les fournisseurs consultés.</p>
              <p>Nous vous prions d'agréer, Madame, Monsieur, nos salutations distinguées.</p>
              <p><strong>{x.entete?.emetteur ?? MANQUE}</strong></p>
              <footer>Document préparé par Phoenix à partir des données du package, sans IA ; relu par l'émetteur avant envoi.</footer>
            </article>
          </>
        )}
      </Charge>
    </Coque>
  );
}
