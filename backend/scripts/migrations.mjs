// Migrations versionnées de la base (E-128) : fichiers numérotés, appliqués dans l'ordre, inscrits dans migration_appliquee.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NOM_FICHIER = /^(\d{4})_([a-z0-9_]+)\.sql$/;
// Une migration s'exécute dans la transaction ouverte par le script : elle ne doit pas la fermer elle-même.
const CONTROLE_TRANSACTION = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK)\s*;/im;
const VERROU = 75107613; // arbitraire, propre à Phoenix : deux déploiements simultanés s'attendent

/** Empreinte du contenu, indépendante des fins de ligne (Windows et Linux donnent la même). */
export const empreinte = (texte) => createHash('sha256').update(texte.replace(/\r\n/g, '\n')).digest('hex');

/** Vérifie les noms et la numérotation (0001, 0002, … sans trou) et renvoie les migrations triées. */
export function controlerFichiers(fichiers) {
  const triees = [...fichiers].sort((a, b) => a.fichier.localeCompare(b.fichier)).map(({ fichier, sql }) => {
    const m = NOM_FICHIER.exec(fichier);
    if (!m) throw new Error(`Nom de migration invalide : ${fichier} (attendu : 0001_nom_en_minuscules.sql).`);
    if (CONTROLE_TRANSACTION.test(sql)) throw new Error(`${fichier} : pas de BEGIN, COMMIT ni ROLLBACK, le script ouvre lui-même la transaction.`);
    return { numero: Number(m[1]), nom: m[2], fichier, sql, empreinte: empreinte(sql) };
  });
  triees.forEach((m, i) => {
    if (m.numero !== i + 1) throw new Error(`Numérotation incorrecte : ${m.fichier} devrait porter le numéro ${String(i + 1).padStart(4, '0')}.`);
  });
  return triees;
}

export function lireDossier(dossier) {
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.sql')).map((fichier) => ({ fichier, sql: readFileSync(join(dossier, fichier), 'utf8') }));
  return controlerFichiers(fichiers);
}

/** Compare les fichiers à ce qui est inscrit en base et renvoie ce qui reste à appliquer. */
export function aAppliquer(migrations, appliquees) {
  const parNumero = new Map(migrations.map((m) => [m.numero, m]));
  for (const a of appliquees) {
    const m = parNumero.get(Number(a.numero));
    if (!m) throw new Error(`La migration ${a.numero} (${a.nom}) est appliquée à cette base, mais son fichier est absent.`);
    if (m.empreinte !== a.empreinte_sha256) throw new Error(`${m.fichier} a été modifiée après son application : écrire une nouvelle migration, ne jamais corriger une ancienne.`);
  }
  const faites = new Set(appliquees.map((a) => Number(a.numero)));
  const dernier = Math.max(0, ...faites);
  const restantes = migrations.filter((m) => !faites.has(m.numero));
  const enRetard = restantes.find((m) => m.numero < dernier);
  if (enRetard) throw new Error(`${enRetard.fichier} n'est pas appliquée alors qu'une migration plus récente l'est.`);
  return restantes;
}

async function lireAppliquees(client) {
  const { rows } = await client.query(`SELECT to_regclass('phoenix.migration_appliquee') AS t, to_regnamespace('phoenix') AS s`);
  if (!rows[0].s) throw new Error('Schéma phoenix absent : installer d’abord database/Phoenix_BDD_vX.Y.sql.');
  if (!rows[0].t) return []; // base v1.12 : la migration 0001 crée la table de suivi
  return (await client.query('SELECT numero, nom, empreinte_sha256 FROM migration_appliquee ORDER BY numero')).rows;
}

/**
 * Applique les migrations en attente, chacune dans sa transaction : en cas d'échec, elle est annulée
 * entièrement et les suivantes ne sont pas tentées. Avec verifierSeulement, rien n'est modifié.
 */
export async function migrer(client, dossier, { verifierSeulement = false, journal = console.log } = {}) {
  try {
    await client.query('SET ROLE phoenix_migration');
  } catch {
    throw new Error('Ce compte ne peut pas prendre le rôle phoenix_migration : utiliser le compte de déploiement.');
  }
  await client.query('SET search_path = phoenix');
  await client.query('SELECT pg_advisory_lock($1)', [VERROU]);
  try {
    const restantes = aAppliquer(lireDossier(dossier), await lireAppliquees(client));
    if (verifierSeulement) return restantes;
    for (const m of restantes) {
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO migration_appliquee (numero, nom, empreinte_sha256) VALUES ($1, $2, $3)', [m.numero, m.nom, m.empreinte]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`${m.fichier} a échoué, rien n'a été appliqué de ce fichier : ${e.message}`);
      }
      journal(`Appliquée : ${m.fichier}`);
    }
    return restantes;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [VERROU]);
  }
}
