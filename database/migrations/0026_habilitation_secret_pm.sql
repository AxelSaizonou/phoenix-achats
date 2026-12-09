-- Migration 0026 · passe une base v1.37 en v1.38 (02/12/2026). Habilitation Secret du PM (E-181, décision d'Axel du
--  02/12) : le PM, responsable de tout le projet, a le même plafond que l'ING (SECRET) sur les 18 droits où il était
--  plafonné à CONFIDENTIAL. Clôt la contradiction 8 de l'analyse d'écarts ; remplace « dépôt et export plafonnés à
--  Confidentiel » d'E-118.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';

-- Seul le plafond du rôle change. Ce que chacun voit dépend toujours aussi de son habilitation personnelle, fixée par
-- l'ADM (E-146) : un PM habilité CONFIDENTIAL reste à CONFIDENTIAL. Aucune autre donnée ne change.
UPDATE permission SET niveau_max = 'SECRET' WHERE role_code = 'PM' AND niveau_max = 'CONFIDENTIAL';

DO $$ BEGIN
  IF (SELECT count(*) FROM permission WHERE role_code = 'PM' AND niveau_max = 'CONFIDENTIAL') <> 0
     OR (SELECT count(*) FROM permission) <> 77 THEN
    RAISE EXCEPTION 'PHOENIX : migration 0026, matrice des droits inattendue';
  END IF;
END $$;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.38 (02/12/2026), script unique Phoenix_BDD_v1.38.sql';
