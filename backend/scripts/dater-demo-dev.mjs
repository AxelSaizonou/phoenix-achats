// Recale les dates du jeu de démonstration sur un calendrier de projet réaliste (DÉVELOPPEMENT uniquement).
//
// Pourquoi : la base date chaque action à l'instant réel (règle voulue, R-DEV-02) ; le jeu de démonstration se
// déroule donc en quelques minutes, et les écrans montrent des consultations bouclées en une heure. demo-mot01.mjs
// note un repère au début de chaque étape : [instant réel, début, fin], en jours avant aujourd'hui. Ce script
// transpose chaque date de la base comprise entre deux repères, proportionnellement, dans la période voulue.
//
// Comment : une transaction, en superutilisateur de la base Docker, avec session_replication_role = replica pour que
// les déclencheurs (journal non modifiable, dates imposées) ne s'appliquent pas à ce recalage. La date limite des RFQ
// devient publication + 21 jours, la date de commande suit l'enregistrement de la commande.
// Usage : node scripts/dater-demo-dev.mjs <fichier contenant la ligne « DATES [...] »>   (depuis backend/)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.PHOENIX_ENV !== 'DEV') { console.error('Refusé : réservé au développement (PHOENIX_ENV=DEV).'); process.exit(1); }
const ligne = readFileSync(process.argv[2], 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATES '));
if (!ligne) { console.error('Aucune ligne « DATES » dans la sortie du jeu de démonstration.'); process.exit(1); }
const reperes = JSON.parse(ligne.slice(6));
if (reperes.length < 2) { console.error('Moins de deux repères : rien à recaler.'); process.exit(1); }

const segments = [];
for (let i = 0; i < reperes.length - 1; i++) {
  const [r0, debut, fin] = reperes[i];
  segments.push(`('${r0}'::timestamptz, '${reperes[i + 1][0]}'::timestamptz, now() - interval '${Number(debut)} days', now() - interval '${Number(fin)} days')`);
}
const sql = `
\\set ON_ERROR_STOP 1
BEGIN;
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE seg (r0 timestamptz, r1 timestamptz, g0 timestamptz, g1 timestamptz) ON COMMIT DROP;
INSERT INTO seg VALUES ${segments.join(',\n  ')};
CREATE FUNCTION pg_temp.recaler(t timestamptz) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT g0 + (g1 - g0) * (extract(epoch FROM t - r0) / extract(epoch FROM r1 - r0))
                     FROM seg WHERE t >= r0 AND t < r1 LIMIT 1), t)
$$;
-- D'abord ce qui dépend d'une autre date, avant qu'elle ne bouge
UPDATE phoenix.rfq SET date_limite = pg_temp.recaler(publiee_le) + interval '21 days'
 WHERE publiee_le >= (SELECT min(r0) FROM seg) AND publiee_le < (SELECT max(r1) FROM seg);
UPDATE phoenix.commande SET date_commande = pg_temp.recaler(enregistree_le)::date
 WHERE enregistree_le >= (SELECT min(r0) FROM seg) AND enregistree_le < (SELECT max(r1) FROM seg);
DO $$
DECLARE c record; n bigint; total bigint := 0;
BEGIN
  FOR c IN SELECT cl.relname AS t, a.attname AS col
             FROM pg_attribute a JOIN pg_class cl ON cl.oid = a.attrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
            WHERE ns.nspname = 'phoenix' AND cl.relkind IN ('r', 'p') AND NOT cl.relispartition
              AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'timestamptz'::regtype
              AND cl.relname <> 'migration_appliquee'
              AND NOT (cl.relname IN ('rfq', 'rfq_revision') AND a.attname = 'date_limite') LOOP
    EXECUTE format('UPDATE phoenix.%I SET %I = pg_temp.recaler(%I) WHERE %I >= (SELECT min(r0) FROM seg) AND %I < (SELECT max(r1) FROM seg)',
                   c.t, c.col, c.col, c.col, c.col);
    GET DIAGNOSTICS n = ROW_COUNT;
    total := total + n;
  END LOOP;
  RAISE NOTICE 'Dates recalées : % valeurs', total;
END $$;
COMMIT;
`;
const racine = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const r = spawnSync('docker', ['compose', 'exec', '-T', 'database', 'psql', '-U', 'postgres', '-d', 'phoenix', '-q', '-f', '-'],
  { cwd: racine, input: sql, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
if (r.status !== 0) { console.error('Échec du recalage des dates :', (r.stderr || '').trim()); process.exit(1); }
console.log((r.stderr || '').split('\n').filter((l) => l.includes('Dates recalées')).map((l) => l.replace(/^.*NOTICE:\s*/, '')).join('\n') || 'Dates recalées.');
