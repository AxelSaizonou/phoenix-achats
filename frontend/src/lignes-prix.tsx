// Base v1.33 · ticket #109 (P1-1) : prix détaillé par ligne d'une version d'offre.
// Le fournisseur saisit ses lignes une fois par version ; montant et total sont recalculés par la base, l'écran ne fait
// qu'en montrer l'aperçu pendant la saisie. Une ligne sans composant = frais du package (transport, essais, documentation).
import { useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { api } from './api';
import { montant } from './libelles';
import { lireMontant } from './montants';
import { t } from './langue';
import { Btn, Champ, ChampMontant, ChampNombre, Confirmer, Dialogue, Notice, useAction } from './ui';

export interface LignePrix { numero: number; composant_id: number | null; tag?: string | null; reference?: string | null; libelle: string; quantite: number | string; prix_unitaire: number | string; devise: string; montant: number | string }
export interface ComposantAChiffrer { composant_id: number; reference: string; tag: string | null; designation: string }

const quantiteLisible = (q: number | string) => new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 3 }).format(Number(q));

/** Lignes déposées, chiffres alignés à droite, total calculé par la base en pied. */
export function TableLignesPrix({ lignes, total }: { lignes: LignePrix[]; total?: number | string | null }) {
  const devise = lignes[0]?.devise ?? 'EUR';
  return (
    <div style={{ overflow: 'auto' }}>
      <table className="lignes-prix">
        <thead><tr><th>{t('Ligne')}</th><th>{t('Repère Orvaine')}</th><th>{t('Désignation')}</th><th className="n">{t('Qté')}</th><th className="n">{t('Prix unitaire HT')}</th><th className="n">{t('Total HT')}</th></tr></thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.numero}>
              <td className="n">{l.numero}</td>
              <td>{l.composant_id ? (l.tag ?? l.reference ?? '—') : <span className="tag">{t('Frais du package')}</span>}</td>
              <td>{l.libelle}</td>
              <td className="n">{quantiteLisible(l.quantite)}</td>
              <td className="n">{montant(Number(l.prix_unitaire), devise)}</td>
              <td className="n">{montant(Number(l.montant), devise)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={5}>{t('Total calculé par Phoenix')}</td><td className="n"><b>{montant(Number(total ?? 0), devise)}</b></td></tr></tfoot>
      </table>
    </div>
  );
}

interface Saisie { composant: string; libelle: string; quantite: string; prix: string }
const vide = (): Saisie => ({ composant: '', libelle: '', quantite: '1', prix: '' });

/** Saisie des lignes d'une version, déposées en une fois (la base refuse un second dépôt sur la même version). */
export function SaisieLignesPrix({ versionId, numero, composants, devises, surFermer, surFait }: {
  versionId: number; numero: number; composants: ComposantAChiffrer[]; devises: { code: string; libelle: string }[];
  surFermer: () => void; surFait: () => void;
}) {
  // Une ligne par composant du package pour commencer, puis le transport : le fournisseur complète ou retire
  const [lignes, setLignes] = useState<Saisie[]>(() => [
    ...composants.map((k) => ({ composant: String(k.composant_id), libelle: k.designation, quantite: '1', prix: '' })),
    { composant: '', libelle: t('Transport'), quantite: '1', prix: '' },
  ]);
  const [devise, setDevise] = useState(devises.some((d) => d.code === 'EUR') ? 'EUR' : devises[0]?.code ?? 'EUR');
  const [confirmer, setConfirmer] = useState(false);
  const { occupe, executer } = useAction();
  const maj = (i: number, champ: Partial<Saisie>) => setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...champ } : l)));
  const lues = lignes.map((l) => ({ ...l, q: lireMontant(l.quantite), p: lireMontant(l.prix) }));
  const erreurs = lues.flatMap((l, i) => [
    !l.libelle.trim() ? t('ligne {n} : libellé manquant', { n: i + 1 }) : null,
    l.q == null || l.q <= 0 ? t('ligne {n} : quantité supérieure à zéro', { n: i + 1 }) : null,
    l.p == null || l.p < 0 ? t('ligne {n} : prix unitaire manquant', { n: i + 1 }) : null,
  ]).filter(Boolean) as string[];
  const apercu = lues.reduce((s, l) => s + (l.q ?? 0) * (l.p ?? 0), 0);
  const envoyer = () => void executer(
    () => api('POST', `/fournisseur/versions/${versionId}/lignes`, {
      devise,
      lignes: lues.map((l) => ({ composant_id: l.composant ? Number(l.composant) : null, libelle: l.libelle.trim(), quantite: l.q, prix_unitaire: l.p })),
    }),
    'Prix détaillé déposé : total calculé par Phoenix',
  ).then((r) => { setConfirmer(false); if (r) surFait(); });

  if (confirmer) return <Confirmer titre="Déposer le prix détaillé" libelle="Déposer le prix détaillé" occupe={occupe} surFermer={() => setConfirmer(false)} surOk={envoyer}
    texte={t('Les lignes sont déposées en une fois pour la version {n} et ne pourront plus être modifiées : pour les corriger, déposez une nouvelle version de l’offre.', { n: numero })} />;
  return (
    <Dialogue titre={t('Prix détaillé · version {n} de l’offre', { n: numero })} surFermer={surFermer} onSubmit={() => setConfirmer(true)}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !lignes.length || erreurs.length > 0}>{occupe && <span className="spin" />}{t('Vérifier et déposer')}</button></>}>
      <div className="flex">
        <Champ label="Devise (une seule pour toute l’offre)">
          <select value={devise} onChange={(e) => setDevise(e.target.value)}>{devises.map((d) => <option key={d.code} value={d.code}>{d.code} · {d.libelle}</option>)}</select>
        </Champ>
      </div>
      <div style={{ overflow: 'auto' }}>
        <table className="lignes-prix saisie">
          <thead><tr><th>{t('Ligne')}</th><th>{t('Repère Orvaine')}</th><th>{t('Désignation')}</th><th className="n">{t('Qté')}</th><th className="n">{t('Prix unitaire HT')}</th><th className="n">{t('Total HT')}</th><th /></tr></thead>
          <tbody>
            {lues.map((l, i) => (
              <tr key={i}>
                <td className="n">{i + 1}</td>
                <td><select aria-label={t('Repère Orvaine, ligne {n}', { n: i + 1 })} value={l.composant} onChange={(e) => {
                  const k = composants.find((c) => String(c.composant_id) === e.target.value);
                  maj(i, { composant: e.target.value, ...(k && !l.libelle.trim() ? { libelle: k.designation } : {}) });
                }}>
                  <option value="">{t('Frais du package')}</option>
                  {composants.map((k) => <option key={k.composant_id} value={k.composant_id}>{k.tag ?? k.reference}</option>)}
                </select></td>
                <td><input aria-label={t('Désignation, ligne {n}', { n: i + 1 })} maxLength={300} value={l.libelle} onChange={(e) => maj(i, { libelle: e.target.value })} /></td>
                <td className="n"><ChampNombre aria-label={t('Quantité, ligne {n}', { n: i + 1 })} valeur={l.quantite} surChange={(v) => maj(i, { quantite: v })} /></td>
                <td className="n"><ChampMontant aria-label={t('Prix unitaire, ligne {n}', { n: i + 1 })} valeur={l.prix} surChange={(v) => maj(i, { prix: v })} /></td>
                <td className="n">{l.q != null && l.p != null ? montant(l.q * l.p, devise) : '—'}</td>
                <td><button type="button" className="btn small icone" aria-label={t('Retirer la ligne {n}', { n: i + 1 })} onClick={() => setLignes((ls) => ls.filter((_, j) => j !== i))}><IconTrash size={14} stroke={1.6} aria-hidden /></button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={5}>{t('Total (aperçu ; Phoenix recalcule à l’enregistrement)')}</td><td className="n"><b>{montant(apercu, devise)}</b></td><td /></tr></tfoot>
        </table>
      </div>
      <div className="flex"><Btn k="small" onClick={() => setLignes((ls) => [...ls, vide()])}><IconPlus size={14} stroke={1.6} aria-hidden />{t('Ajouter une ligne')}</Btn></div>
      {erreurs.length > 0 && <Notice k="err">{erreurs.slice(0, 3).join(' · ')}{erreurs.length > 3 ? ' …' : ''}</Notice>}
      <p className="tag" style={{ margin: 0 }}>{t('Prix hors taxes. Une ligne sans repère compte comme frais du package (transport, essais, documentation). Le PDF de l’offre reste le document de référence.')}</p>
    </Dialogue>
  );
}
