#!/usr/bin/env bash
# Installe une base Phoenix de TEST vierge : base v1.41 (script unique), comptes de connexion de dev.
# Mêmes scripts, même ordre que compose.yaml : la CI teste exactement la base livrée.
# Variables : PGHOST, PGPORT, PGUSER (superutilisateur), PGPASSWORD ; PHX_API_MDP, PHX_TRAITEMENT_MDP.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PHX_API_MDP:?PHX_API_MDP manquant}" "${PHX_TRAITEMENT_MDP:?PHX_TRAITEMENT_MDP manquant}"
psql -v ON_ERROR_STOP=1 -q -d postgres -c 'CREATE DATABASE phoenix'
psql -v ON_ERROR_STOP=1 -q -d phoenix -f database/Phoenix_BDD_v1.41.sql >/dev/null
psql -v ON_ERROR_STOP=1 -q -d phoenix -v api_mdp="$PHX_API_MDP" -v traitement_mdp="$PHX_TRAITEMENT_MDP" \
  -f database/Phoenix_Comptes_Connexion_DEV_v1.2.sql >/dev/null
echo "Base de test installée (base v1.41)."
