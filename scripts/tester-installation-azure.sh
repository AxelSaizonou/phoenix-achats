#!/usr/bin/env bash
# Installe la base avec un administrateur NON superutilisateur, comme sur Azure, et vérifie le propriétaire (E-120).
# À lancer sur un serveur PostgreSQL 16 de test, vierge : la CI le fait à chaque demande de fusion.
# Variables : PGHOST, PGPORT, PGUSER (superutilisateur du serveur de test), PGPASSWORD.
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN=phx_essai_admin
ADMIN_MDP=essai_local_seulement

psql -v ON_ERROR_STOP=1 -q -d postgres \
  -c "CREATE ROLE $ADMIN LOGIN CREATEDB CREATEROLE PASSWORD '$ADMIN_MDP'" \
  -c "CREATE DATABASE phoenix OWNER $ADMIN"

PGUSER=$ADMIN PGPASSWORD=$ADMIN_MDP psql -v ON_ERROR_STOP=1 -q -d phoenix -f database/Phoenix_BDD_v1.41.sql >/dev/null


resultat=$(psql -v ON_ERROR_STOP=1 -At -d phoenix <<'SQL'
SELECT (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'phoenix') = 'phoenix_migration'
   AND NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'phoenix' AND tableowner <> 'phoenix_migration')
   AND (SELECT count(*) FROM phoenix.permission) = 77  -- matrice des 77 droits depuis la v1.25
   AND NOT has_schema_privilege('phoenix_api', 'phoenix', 'CREATE')
   -- E-127 : rôle de l'API fournisseur créé par le script, sans accès à la grille ni aux notes
   AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'phoenix_api_fournisseur' AND NOT rolcanlogin)
   AND has_table_privilege('phoenix_api_fournisseur', 'phoenix.offre', 'INSERT')
   AND NOT has_table_privilege('phoenix_api_fournisseur', 'phoenix.note', 'SELECT');
SQL
)
[ "$resultat" = "t" ] || { echo "ÉCHEC : propriétaire, droits ou privilèges incorrects."; exit 1; }
echo "Installation sans superutilisateur réussie : propriétaire phoenix_migration, 77 droits, API sans droit de création, rôle de l'API fournisseur limité (E-127)."
