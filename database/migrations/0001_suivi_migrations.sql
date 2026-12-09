-- Migration 0001 · passe une base v1.12 en v1.13 (E-128, 08/11/2026).
-- Crée la table de suivi : chaque migration appliquée y est inscrite, avec l'empreinte de son fichier.
-- Exécutée par backend/scripts/migrer-base.mjs, dans une transaction, sous le rôle phoenix_migration.

CREATE TABLE migration_appliquee (
  numero           integer PRIMARY KEY CHECK (numero > 0),
  nom              text NOT NULL,
  empreinte_sha256 text NOT NULL CHECK (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  appliquee_le     timestamptz NOT NULL DEFAULT now(),
  appliquee_par    text NOT NULL DEFAULT session_user
);

COMMENT ON TABLE migration_appliquee IS 'Migrations appliquées à cette base ; fichiers dans database/migrations (E-128)';

-- L'API et le traitement n'y ont aucun accès ; la lecture sert au diagnostic.
GRANT SELECT ON migration_appliquee TO phoenix_lecture;

COMMENT ON SCHEMA phoenix IS 'Phoenix · base v1.13 (08/11/2026), script unique Phoenix_BDD_v1.13.sql';
