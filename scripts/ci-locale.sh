#!/usr/bin/env bash
# Rejoue localement la CI de Phoenix (tâches « règles de la base et parcours de bout en bout » et « sécurité de l'API »)
# dans un conteneur Linux jetable, sur une copie propre de HEAD (git archive), avec les valeurs de test de la CI.
# Sert tant que la CI de GitHub est bloquée (quota épuisé jusqu'au 1/12, décision d'Axel du 18/11 de ne pas payer).
# Ne couvre pas : migrations et installation Azure (scripts/tester-migrations.sh, scripts/tester-installation-azure.sh),
# navigation Playwright, poids des portails, Schemathesis, gitleaks, Squawk, tbls.
# Lancer depuis la racine du dépôt, sous Git Bash (D = dossier de travail hors du dépôt) :
#   git -c core.autocrlf=false archive -o "$D/depot.tar" HEAD && cp scripts/ci-locale.sh "$D/"
#   (sans -c core.autocrlf=false, Git met des fins de ligne Windows dans l archive et l étape des types échoue à tort)
#   S=<nom de la session>   (un conteneur et un réseau par session : le 30/11, deux CI lancées en même temps sur le
#   même conteneur phx-ci-db ont effacé la base l'une de l'autre ; regarder docker ps avant de lancer)
#   docker network create phx-ci-$S
#   docker run -d --name phx-ci-db-$S --network phx-ci-$S --network-alias phx-ci-db -e POSTGRES_PASSWORD=ci_seulement postgres:16
#   MSYS_NO_PATHCONV=1 docker run --rm --network phx-ci-$S -v "$(cygpath -w "$D"):/ci" node:24-bookworm bash /ci/ci-locale.sh
#   docker rm -f phx-ci-db-$S; docker network rm phx-ci-$S
#   (le script joint la base sous le nom phx-ci-db, que --network-alias donne à chaque conteneur dans son seul réseau)
set -uo pipefail
export PGHOST=phx-ci-db PGPORT=5432 PGUSER=postgres PGPASSWORD=ci_seulement
export PHX_API_MDP=api_ci_seulement PHX_TRAITEMENT_MDP=traitement_ci_seulement
export DATABASE_URL=postgres://phx_api_dev:api_ci_seulement@phx-ci-db:5432/phoenix
export TRAITEMENT_DATABASE_URL=postgres://phx_traitement_dev:traitement_ci_seulement@phx-ci-db:5432/phoenix
export LINK_SECRET=cle_de_liens_pour_la_ci_seulement_0123456789 DEV_JWT_SECRET=secret_de_dev_pour_la_ci_seulement_0123456789
export AUTH_MODE=dev PHOENIX_ENV=DEV ANTIVIRUS_MODE=dev-controles-locaux STORAGE_MODE=local
BILAN=()
etape() { local nom=$1; shift; echo; echo "===== $nom"; if "$@"; then BILAN+=("OK      $nom"); else BILAN+=("ÉCHEC   $nom"); fi; }

apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq postgresql-client python3-venv jq >/dev/null 2>&1
mkdir /d && tar -xf /ci/depot.tar -C /d && cd /d
until pg_isready -q; do sleep 1; done

etape "Tests Python du service de traitement" bash -o pipefail -c 'python3 -m venv services/traitement/.venv && services/traitement/.venv/bin/pip install -q -r services/traitement/requirements.txt && cd services/traitement && .venv/bin/python -m unittest discover -s tests 2>&1 | tail -3'
etape "Règles de la base v1.41 (base vide, transaction annulée)" bash -o pipefail -c "psql -v ON_ERROR_STOP=1 -q -d postgres -c 'CREATE DATABASE phx_regles' && psql -v ON_ERROR_STOP=1 -q -d phx_regles -f database/Phoenix_BDD_v1.41.sql >/dev/null && psql -v ON_ERROR_STOP=1 -d phx_regles -f database/Phoenix_BDD_Tests_v1.41.sql | tail -2"
etape "npm ci" bash -o pipefail -c 'npm ci --no-audit --no-fund >/tmp/npm.log 2>&1 || { tail -20 /tmp/npm.log; exit 1; }'
# MS-36 (analyse de risques v1.4) : aucune faille connue de niveau élevé dans ce qui est livré (pypdf 5.9.0 en avait 48, R17)
etape "Audit des dépendances livrées (npm et pip)" bash -o pipefail -c 'npm audit --omit=dev --audit-level=high && services/traitement/.venv/bin/pip install -q pip-audit && services/traitement/.venv/bin/pip-audit -r services/traitement/requirements.txt'
etape "Typecheck" npm run typecheck --silent
etape "Base de test (scripts livrés)" ./scripts/installer-base-test.sh
etape "Construction de l'API" bash -o pipefail -c 'npm run build -w backend >/tmp/build.log 2>&1 || { tail -20 /tmp/build.log; exit 1; }'
etape "Amorçage (comptes et organisations fictifs)" bash -o pipefail -c 'npm run amorcer -w backend >/tmp/amorcer.log 2>&1 || { tail -20 /tmp/amorcer.log; exit 1; }'
etape "Tests unitaires de l'API" bash -o pipefail -c 'cd backend && node --test test/annuaire.test.mjs test/*.unit.test.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)"'
etape "Transactions" bash -o pipefail -c 'node --test --test-concurrency=1 backend/test/transaction.test.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖" | head -12'

# API des deux espaces, puis API fournisseur sur son propre rôle (E-127)
(cd backend && ESPACE=tous PORT=3000 nohup node dist/main.js > /tmp/api.log 2>&1 &)
for i in $(seq 1 60); do curl -sf http://127.0.0.1:3000/api/health >/dev/null && break; sleep 1; done
(cd backend && ESPACE=fournisseur PORT=3003 DATABASE_URL=postgres://phx_api_fou_dev:api_ci_seulement@phx-ci-db:5432/phoenix nohup node dist/main.js > /tmp/api-fou.log 2>&1 &)
for i in $(seq 1 60); do curl -sf http://127.0.0.1:3003/api/health >/dev/null && break; sleep 1; done

etape "Sécurité de l'API (routes, journal, fichiers, cloisonnement, base sans API)" bash -o pipefail -c 'PHOENIX_API_URL=http://127.0.0.1:3000/api npm run test:securite -w backend 2>&1 | tee /tmp/secu.log | grep -E "^ℹ (tests|pass|fail)|^✖|not ok" | head -20; grep -qE "^ℹ fail 0" /tmp/secu.log'
etape "Parcours de bout en bout (npm test)" bash -o pipefail -c 'PHOENIX_API_URL=http://127.0.0.1:3000/api PHOENIX_API_FOURNISSEUR_URL=http://127.0.0.1:3003/api npm test -w backend 2>&1 | tee /tmp/e2e.log | grep -E "^ℹ (tests|pass|fail)|^✖|not ok|Error" | head -25; grep -qE "^ℹ fail 0" /tmp/e2e.log'
etape "Types de l'API à jour (openapi-typescript)" bash -o pipefail -c 'cd frontend && npx --yes openapi-typescript http://127.0.0.1:3000/api/docs/openapi.json -o /tmp/api-schema.d.ts >/dev/null 2>&1 && cp /tmp/api-schema.d.ts /ci/api-schema.d.ts && diff -q src/api-schema.d.ts /tmp/api-schema.d.ts'
etape "Construction des deux portails" bash -o pipefail -c 'VITE_ESPACE=interne npm run build:interne -w frontend >/tmp/f1.log 2>&1 && VITE_ESPACE=fournisseur npm run build:fournisseur -w frontend >/tmp/f2.log 2>&1 || { tail -15 /tmp/f1.log /tmp/f2.log; exit 1; }'

for t in espaces nomenclature montants logique xlsx formats surlignage langue; do etape "Portail : test:$t" bash -o pipefail -c "npm run test:$t -w frontend 2>&1 | tail -4"; done
echo; echo "===== BILAN"; printf '%s\n' "${BILAN[@]}"
cp /tmp/e2e.log /tmp/secu.log /ci/ 2>/dev/null || true
