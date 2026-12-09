// L'identité posée par le service de transaction reste limitée à la transaction, même quand la
// connexion est réutilisée par le pool (R-DEV-02). Utilise le DbService compilé (npm run build).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

process.env.DATABASE_POOL_MAX = '1'; // une seule connexion : chaque transaction réutilise la même
const require = createRequire(import.meta.url);
const { DbService } = require('../dist/db/db.service.js');

test('identité limitée à la transaction, connexion réutilisée par le pool', async () => {
  const db = new DbService();
  try {
    const [pm] = await db.lectureSansUtilisateur((tx) => tx.query(`SELECT utilisateur_id FROM utilisateur WHERE role_defaut = 'PM' AND actif ORDER BY 1 LIMIT 1`));
    const dans = await db.tx(pm.utilisateur_id, (tx) => tx.one(`SELECT utilisateur_courant() AS u, pg_backend_pid() AS pid`));
    assert.equal(dans.u, pm.utilisateur_id);
    const apres = await db.lectureSansUtilisateur((tx) => tx.one(`SELECT utilisateur_courant() AS u, pg_backend_pid() AS pid`));
    assert.equal(apres.pid, dans.pid, 'même connexion physique');
    assert.equal(apres.u, null, 'aucune identité héritée de la transaction précédente');

    await assert.rejects(
      db.tx(pm.utilisateur_id, async (tx) => {
        await tx.query(`SELECT 1`);
        throw new Error('échec métier simulé');
      }),
      /échec métier simulé/,
    );
    const apresEchec = await db.lectureSansUtilisateur((tx) => tx.one(`SELECT utilisateur_courant() AS u`));
    assert.equal(apresEchec.u, null, 'ROLLBACK : identité effacée');

    await assert.rejects(db.tx(0, async () => 1), /sans utilisateur/, 'transaction sans utilisateur refusée par le service');
    await assert.rejects(
      db.lectureSansUtilisateur((tx) => tx.query(`INSERT INTO organisation (nom, type_organisation) VALUES ('interdit', 'CLIENT')`)),
      /read-only|lecture seule/i,
      'lecture sans utilisateur : aucune écriture possible',
    );
    const role = await db.lectureSansUtilisateur((tx) => tx.one(`SELECT current_user AS u, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS su, pg_has_role(current_user, 'phoenix_api', 'MEMBER') AS api`));
    assert.equal(role.su, false, 'compte de l’API non superutilisateur');
    assert.equal(role.api, true, 'compte membre de phoenix_api');
  } finally {
    await db.onModuleDestroy();
  }
});
