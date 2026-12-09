// Grille de comparaison des offres (TanStack Table, MIT) : une ligne par offre, fournisseur figé à gauche,
// chaque colonne triable, chiffres alignés à droite. Aide à la décision : aucun choix automatique.
import { ColumnDef, flexRender, getCoreRowModel, getSortedRowModel, SortingState, useReactTable } from '@tanstack/react-table';
import { IconArrowDown, IconArrowUp, IconArrowsSort } from '@tabler/icons-react';
import { ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { delaiAffiche, meilleures } from '../comparaison';
import { CHAMP_EXTRAIT, euros, nb, STATUT_OFFRE } from '../libelles';
import { t as traduire } from '../langue';
import { Badge, BadgeTable, Btn } from '../ui';

type Offre = any;
const vide = (v: unknown) => v === null || v === undefined || v === '';

export function GrilleComparaison({ criteres, offres, budget, peutProposer, surProposer, completude }: {
  criteres: any[]; offres: Offre[]; budget: { min: number | null; max: number | null };
  peutProposer: (o: Offre) => boolean; surProposer: (o: Offre) => void; completude: (o: Offre) => ReactNode;
}) {
  const [tri, setTri] = useState<SortingState>([{ id: 'fournisseur', desc: false }]);
  const colonnes = useMemo<ColumnDef<Offre>[]>(() => [
    {
      id: 'fournisseur', header: 'Rang · fournisseur', accessorFn: (o) => o.rang ?? undefined, sortUndefined: 'last',
      cell: ({ row: { original: o } }) => <div className="flex" style={{ flexWrap: 'nowrap' }}><Badge c={o.rang === 1 ? 'green' : 'gray'}>{o.rang ? `#${o.rang}` : '—'}</Badge><strong style={{ margin: 0 }}>{o.fournisseur}</strong><span className="tag">V{o.numero}{o.est_finale ? ' finale' : ''}</span></div>,
    },
    { id: 'score', header: 'Score / 5', accessorFn: (o) => (o.notation_complete ? Number(o.score_sur_5) : undefined), sortUndefined: 'last', meta: { num: true }, cell: ({ getValue }) => (vide(getValue()) ? <span className="tag">incomplet</span> : nb(getValue() as number)) },
    { id: 'prix', header: 'Prix normalisé', accessorFn: (o) => (vide(o.prix_normalise) ? undefined : Number(o.prix_normalise)), sortUndefined: 'last', meta: { num: true }, cell: ({ getValue }) => euros(getValue() as number) },
    {
      id: 'budget', header: 'Budget', enableSorting: false,
      cell: ({ row: { original: o } }) => {
        if (vide(o.prix_normalise) || budget.max == null) return '—';
        const p = Number(o.prix_normalise);
        return p > budget.max ? <span className="ko">au-dessus</span> : budget.min != null && p < budget.min ? 'en dessous' : <span className="ok">dans la fourchette</span>;
      },
    },
    // Amélioration 9 : délai ramené en semaines par l'API (borne haute d'une fourchette), trié comme un nombre ; texte d'origine au survol
    { id: 'delai', header: 'Délai', accessorFn: (o) => (vide(o.delai_semaines) ? undefined : Number(o.delai_semaines)), sortUndefined: 'last', meta: { num: true },
      cell: ({ row: { original: o } }) => <span title={o.delai ? `Offre : ${o.delai}` : undefined}>{delaiAffiche(o.delai_semaines, o.delai)}</span> },
    {
      id: 'conformite', header: 'Conformité', accessorFn: (o) => (o.conformite?.total ? o.conformite.conformes / o.conformite.total : undefined), sortUndefined: 'last',
      cell: ({ row: { original: o } }) => (!o.conformite?.total ? '—' : (
        <Link to={`/offres/${o.offre_id}/conformite`} className={o.conformite.non_negociables_ouverts ? 'ko' : ''}>
          {o.conformite.conformes} / {o.conformite.total}{o.conformite.tolerance ? ` · ${traduire('{n} dans la tolérance', { n: o.conformite.tolerance })}` : ''}{o.conformite.non_negociables_ouverts ? ` · ${o.conformite.non_negociables_ouverts} non négociable(s)` : ''}
        </Link>
      )),
    },
    ...criteres.map((c): ColumnDef<Offre> => ({
      id: `c${c.critere_id}`, header: `${c.libelle} · ${nb(c.poids * 100, 1)} %`, meta: { num: true }, sortUndefined: 'last',
      accessorFn: (o) => (o.notes[c.critere_id] ? Number(o.notes[c.critere_id].note) : undefined),
      cell: ({ getValue, row: { original: o } }) => <span title={o.notes[c.critere_id]?.justification}>{vide(getValue()) ? '–' : nb(getValue() as number)}</span>,
    })),
    { id: 'complete', header: 'Complétude', enableSorting: false, cell: ({ row: { original: o } }) => completude(o) },
    { id: 'statut', header: 'Statut', accessorFn: (o) => o.statut, cell: ({ row: { original: o } }) => <BadgeTable t={STATUT_OFFRE} v={o.statut} /> },
    { id: 'action', header: '', enableSorting: false, cell: ({ row: { original: o } }) => (peutProposer(o) ? <Btn k={o.rang === 1 ? 'primary small' : 'small'} onClick={() => surProposer(o)}>Proposer la présélection</Btn> : null) },
  ], [criteres, budget, peutProposer, surProposer, completude]);
  const table = useReactTable({ data: offres, columns: colonnes, state: { sorting: tri }, onSortingChange: setTri, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });
  return (
    <div className="grille">
      <table>
        <thead>
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h, i) => {
                const sens = h.column.getIsSorted();
                const num = (h.column.columnDef.meta as any)?.num;
                return (
                  <th key={h.id} className={`${i === 0 ? 'fige' : ''} ${num ? 'num' : ''}`} aria-sort={sens === 'asc' ? 'ascending' : sens === 'desc' ? 'descending' : undefined}>
                    {h.column.getCanSort() ? (
                      <button type="button" onClick={h.column.getToggleSortingHandler()} title="Trier">
                        {flexRender(h.column.columnDef.header, h.getContext())}{' '}
                        {sens === 'asc' ? <IconArrowUp size={12} /> : sens === 'desc' ? <IconArrowDown size={12} /> : <IconArrowsSort size={12} opacity={0.4} />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id}>
              {r.getVisibleCells().map((c, i) => <td key={c.id} className={`${i === 0 ? 'fige' : ''} ${(c.column.columnDef.meta as any)?.num ? 'num' : ''}`}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Comparaison critère par critère (amélioration 9 du 20/11) : une ligne par critère ou information, une colonne par
 * offre. Toutes les informations lues dans les offres, les notes avec leur justification, la meilleure valeur de chaque
 * ligne marquée (prix et délai les plus bas, note la plus haute). Aide à la lecture : aucun choix automatique.
 */
export function DetailCriteres({ criteres, offres }: { criteres: any[]; offres: Offre[] }) {
  const champ = (o: Offre, c: string) => o.valeurs?.[c]?.valeur ?? null;
  type Ligne = { libelle: ReactNode; cellules: ReactNode[]; meilleures?: number[] };
  const lignes: Ligne[] = [
    { libelle: 'Score / 5', cellules: offres.map((o) => (o.notation_complete ? nb(o.score_sur_5) : <span className="tag">incomplet</span>)),
      meilleures: meilleures(offres.map((o) => (o.notation_complete ? Number(o.score_sur_5) : null)), 'max') },
    { libelle: 'Prix normalisé (EUR)', cellules: offres.map((o) => euros(o.prix_normalise)), meilleures: meilleures(offres.map((o) => o.prix_normalise), 'min') },
    { libelle: 'Délai (semaines)', cellules: offres.map((o) => <span title={o.delai ? `Offre : ${o.delai}` : undefined}>{delaiAffiche(o.delai_semaines, o.delai)}</span>),
      meilleures: meilleures(offres.map((o) => o.delai_semaines), 'min') },
    { libelle: 'Conformité technique', cellules: offres.map((o) => (o.conformite?.total ? `${o.conformite.conformes} / ${o.conformite.total}` : '—')),
      meilleures: meilleures(offres.map((o) => (o.conformite?.total ? o.conformite.conformes / o.conformite.total : null)), 'max') },
    ...['PRIX_TOTAL', 'DEVISE', 'INCOTERM', 'DELAI', 'REFERENCE', 'DATE_OFFRE'].map((c): Ligne => ({
      libelle: <>{CHAMP_EXTRAIT[c]}<small className="tag" style={{ display: 'block' }}>lu dans l’offre</small></>,
      cellules: offres.map((o) => champ(o, c) ?? <span className="tag">non trouvé</span>),
    })),
    ...criteres.map((c): Ligne => ({
      libelle: <>{c.libelle}<small className="tag" style={{ display: 'block' }}>{nb(c.poids * 100, 1)} %{c.eliminatoire ? ' · éliminatoire' : ''}</small></>,
      cellules: offres.map((o) => {
        const n = o.notes[c.critere_id];
        return n ? <><b>{nb(Number(n.note))}</b>{n.justification && <small style={{ display: 'block' }}>{n.justification}</small>}</> : <span className="tag">non noté</span>;
      }),
      meilleures: meilleures(offres.map((o) => (o.notes[c.critere_id] ? Number(o.notes[c.critere_id].note) : null)), 'max'),
    })),
  ];
  return (
    <div className="grille">
      <table>
        <thead>
          <tr><th className="fige">Critère</th>{offres.map((o) => <th key={o.offre_id}>{o.fournisseur}<small className="tag" style={{ display: 'block' }}>V{o.numero}{o.est_finale ? ' finale' : ''}</small></th>)}</tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i}>
              <th scope="row" className="fige" style={{ textAlign: 'left', fontWeight: 500 }}>{l.libelle}</th>
              {l.cellules.map((c, j) => {
                const top = l.meilleures?.includes(j);
                return <td key={j} className={top ? 'ok' : ''}>{c}{top && <span className="sr-only"> (meilleure valeur)</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tag" style={{ margin: '8px 12px' }}>En vert : la meilleure valeur de la ligne (prix et délai les plus bas, note la plus haute). Le délai d’une fourchette est sa borne haute ; le texte de l’offre s’affiche au survol.</p>
    </div>
  );
}
