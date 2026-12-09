#!/usr/bin/env bash
# Prouve les migrations versionnées (E-128) avec un administrateur NON superutilisateur, comme sur Azure :
#  1. une base v1.12 passe à la version courante sans perdre ses données ;
#  2. le résultat a exactement le même schéma et les mêmes droits qu'une installation neuve ;
#  3. un fichier modifié, une migration en échec, un trou de numérotation ou un compte non autorisé sont refusés.
# À lancer sur un serveur PostgreSQL 16 de test, vierge. Variables : PGHOST, PGPORT, PGUSER (superutilisateur), PGPASSWORD.
# Prérequis : npm ci.
set -euo pipefail
cd "$(dirname "$0")/.."

ADMIN=phx_essai_migr
MDP=essai_local_seulement
BASE_DEPART=archive/database/Phoenix_BDD_v1.12.sql
BASE_COURANTE=$(ls database/Phoenix_BDD_v*.sql)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT

sql() { psql -v ON_ERROR_STOP=1 -q "$@"; }
url() { printf 'postgres://%s:%s@%s:%s/%s' "$ADMIN" "$MDP" "$PGHOST" "${PGPORT:-5432}" "$1"; }
migrer() { local base=$1; shift; MIGRATION_DATABASE_URL=$(url "$base") node backend/scripts/migrer-base.mjs "$@"; }
# Sans les lignes \restrict de pg_dump, dont le jeton change à chaque exécution, ni les options pg_attver,
# écrites par pg_dump depuis PostgreSQL 16.16 et propres à chaque base (constaté en CI le 12/11).
dump() { pg_dump "$@" | grep -vE '^\\(un)?restrict |SET \(pg_attver=[0-9]+\);$'; }
attendre_echec() {
  local motif=$1 sortie; shift
  if sortie=$("$@" 2>&1); then echo "ÉCHEC : aurait dû être refusé ($motif)"; exit 1; fi
  grep -q "$motif" <<<"$sortie" || { echo "ÉCHEC : motif « $motif » absent de : $sortie"; exit 1; }
  echo "Refus attendu : $motif"
}

sql -d postgres -c "CREATE ROLE $ADMIN LOGIN CREATEDB CREATEROLE PASSWORD '$MDP'" \
  -c "CREATE DATABASE phx_ancienne OWNER $ADMIN" -c "CREATE DATABASE phx_neuve OWNER $ADMIN"

# 1. Base v1.12 installée, puis mise à jour
PGUSER=$ADMIN PGPASSWORD=$MDP sql -d phx_ancienne -f "$BASE_DEPART" >/dev/null
# v1.23 (migration 0011) : la matrice des droits et les paramètres changent à dessein (comparés à une base neuve au
# point 2) ; le journal ne fait que grandir (la migration y trace ses propres écritures)
VOULU="--exclude-table=phoenix.permission --exclude-table=phoenix.parametre --exclude-table=phoenix.journal*"
# v1.32 (migration 0020) : exigence gagne deux colonnes, l'en-tête de son contenu change à dessein. Ses lignes sont
# comparées sur les colonnes d'avant, et les nouvelles colonnes doivent garder leur valeur par défaut.
VOULU="$VOULU --exclude-table=phoenix.exigence"
COLS_EXIGENCE="exigence_id, composant_id, projet_id, caracteristique, operateur, valeur_texte, valeur_min, valeur_max, unite, critique, source_revision_id, methode, actif, cree_par, cree_le"
exigences() { psql -At -d phx_ancienne -c "SELECT $COLS_EXIGENCE FROM phoenix.exigence ORDER BY exigence_id"; }
exigences > "$T/exigences_avant.txt"
# v1.34 (migration 0022) : valeur_extraite gagne quatre colonnes ; ses lignes sont comparées sur les colonnes d'avant,
# et chaque extraction existante doit rester « PYTHON », sans contrôle ni citation de l'IA.
VOULU="$VOULU --exclude-table=phoenix.valeur_extraite"
COLS_VALEUR="valeur_id, version_id, champ, trouve, valeur_brute, page_source, valeur_validee, statut, validee_par, validee_le, extrait_le"
valeurs() { psql -At -d phx_ancienne -c "SELECT $COLS_VALEUR FROM phoenix.valeur_extraite ORDER BY valeur_id"; }
valeurs > "$T/valeurs_avant.txt"
# v1.36 (migration 0024) : travail gagne la colonne rfq_id ; ses lignes sont comparées sur les colonnes d'avant,
# et chaque travail existant doit garder rfq_id vide (il porte sur un fichier ou un projet, E-172).
VOULU="$VOULU --exclude-table=phoenix.travail"
COLS_TRAVAIL="travail_id, type_travail, fichier_id, projet_id, statut, nb_essais, executant, cree_le, pris_le, termine_le, message"
travaux() { psql -At -d phx_ancienne -c "SELECT $COLS_TRAVAIL FROM phoenix.travail ORDER BY travail_id"; }
travaux > "$T/travaux_avant.txt"
# v1.37 (migration 0025) : affectation gagne la colonne responsable_technique ; ses lignes sont comparées sur les colonnes
# d'avant, et aucune affectation existante ne doit devenir responsable technique (le PM le désigne, N58).
VOULU="$VOULU --exclude-table=phoenix.affectation"
COLS_AFFECTATION="projet_id, utilisateur_id, role_code, actif, affecte_par, affecte_le"
affectations() { psql -At -d phx_ancienne -c "SELECT $COLS_AFFECTATION FROM phoenix.affectation ORDER BY projet_id, utilisateur_id"; }
affectations > "$T/affectations_avant.txt"
dump --data-only $VOULU -d phx_ancienne > "$T/donnees_avant.sql"
dump --data-only --table='phoenix.journal*' -d phx_ancienne > "$T/journal_avant.sql"
set +e; migrer phx_ancienne --verifier; code=$?; set -e
# v1.21 (E-127) : la migration 0009 exige le rôle de l'API fournisseur, créé d'abord par l'administrateur du serveur
attendre_echec "créer d'abord le rôle" migrer phx_ancienne
sql -d postgres -c "CREATE ROLE phoenix_api_fournisseur NOLOGIN"
[ "$code" = 2 ] || { echo "ÉCHEC : --verifier devait signaler une migration en attente (code $code)"; exit 1; }
migrer phx_ancienne
migrer phx_ancienne | grep -q "aucune migration" || { echo "ÉCHEC : la seconde exécution devait ne rien faire"; exit 1; }
migrer phx_ancienne --verifier

# Les tables créées par une migration, avec leur liste de départ, n'existaient pas avant : comparées à une base neuve au point 2.
# v1.35 (migration 0023) : session_activite, table neuve et vide après la migration (E-170).
# v1.36 (migration 0024) : suggestion_note_ia et explication_ia, tables neuves et vides après la migration (E-172).
# v1.40 (migration 0028) : session_edition, table neuve et vide après la migration (E-182).
dump --data-only $VOULU --exclude-table=phoenix.migration_appliquee --exclude-table=phoenix.type_composant_caracteristique --exclude-table=phoenix.notification --exclude-table=phoenix.cle_idempotence --exclude-table=phoenix.habilitation --exclude-table=phoenix.categorie_journal --exclude-table=phoenix.annotation_journal --exclude-table='phoenix.import_liste*' --exclude-table=phoenix.citation_document --exclude-table=phoenix.commentaire_document --exclude-table=phoenix.reponse_commentaire --exclude-table=phoenix.lecture_fil --exclude-table=phoenix.ligne_prix --exclude-table=phoenix.analyse_ia --exclude-table=phoenix.ecart_ia --exclude-table=phoenix.session_activite --exclude-table=phoenix.suggestion_note_ia --exclude-table=phoenix.explication_ia --exclude-table=phoenix.session_edition -d phx_ancienne > "$T/donnees_apres.sql"
diff "$T/donnees_avant.sql" "$T/donnees_apres.sql" || { echo "ÉCHEC : les données ont changé pendant la migration"; exit 1; }
exigences | diff "$T/exigences_avant.txt" - || { echo "ÉCHEC : des exigences ont changé pendant la migration"; exit 1; }
valeurs | diff "$T/valeurs_avant.txt" - || { echo "ÉCHEC : des valeurs extraites ont changé pendant la migration"; exit 1; }
travaux | diff "$T/travaux_avant.txt" - || { echo "ÉCHEC : des travaux ont changé pendant la migration"; exit 1; }
affectations | diff "$T/affectations_avant.txt" - || { echo "ÉCHEC : des affectations ont changé pendant la migration"; exit 1; }
[ "$(psql -At -d phx_ancienne -c 'SELECT count(*) FROM phoenix.affectation WHERE responsable_technique')" = 0 ] \
  || { echo "ÉCHEC : une affectation existante est devenue responsable technique"; exit 1; }
[ "$(psql -At -d phx_ancienne -c 'SELECT count(*) FROM phoenix.travail WHERE rfq_id IS NOT NULL')" = 0 ] \
  || { echo "ÉCHEC : un travail existant a reçu une RFQ"; exit 1; }
[ "$(psql -At -d phx_ancienne -c "SELECT count(*) FROM phoenix.valeur_extraite WHERE source <> 'PYTHON' OR controle IS NOT NULL OR valeur_python IS NOT NULL OR citation IS NOT NULL")" = 0 ] \
  || { echo "ÉCHEC : une valeur extraite existante est devenue une valeur de l'IA"; exit 1; }
[ "$(psql -At -d phx_ancienne -c 'SELECT count(*) FROM phoenix.exigence WHERE tolerance_pct IS NOT NULL OR NOT visible_fournisseur')" = 0 ] \
  || { echo "ÉCHEC : une exigence existante a reçu une tolérance ou est devenue interne"; exit 1; }
# v1.41 (migration 0029) : aucune exigence existante ne devient une exigence de l'IA (E-172, usage 2)
[ "$(psql -At -d phx_ancienne -c "SELECT count(*) FROM phoenix.exigence WHERE methode = 'IMPORT_IA' OR ia_hebergement IS NOT NULL OR ia_citation IS NOT NULL OR ia_verifiee_le IS NOT NULL")" = 0 ] \
  || { echo "ÉCHEC : une exigence existante est devenue une exigence de l'IA"; exit 1; }
dump --data-only --table='phoenix.journal*' -d phx_ancienne > "$T/journal_apres.sql"
# Seule la position de la séquence du journal peut changer ; aucune entrée retirée ni modifiée
if diff "$T/journal_avant.sql" "$T/journal_apres.sql" | grep '^<' | grep -v "setval('phoenix.journal_journal_id_seq'"; then
  echo "ÉCHEC : une entrée du journal a été retirée ou modifiée pendant la migration"; exit 1
fi

# 2. Même résultat qu'une installation neuve
PGUSER=$ADMIN PGPASSWORD=$MDP sql -d phx_neuve -f "$BASE_COURANTE" >/dev/null
dump --schema-only -d phx_ancienne > "$T/schema_migre.sql"
dump --schema-only -d phx_neuve > "$T/schema_neuf.sql"
diff "$T/schema_migre.sql" "$T/schema_neuf.sql" || { echo "ÉCHEC : base migrée et base neuve diffèrent"; exit 1; }
inscrites() { psql -At -d "$1" -c 'SELECT numero, nom, empreinte_sha256 FROM phoenix.migration_appliquee ORDER BY numero'; }
[ "$(inscrites phx_ancienne)" = "$(inscrites phx_neuve)" ] || { echo "ÉCHEC : suivi des migrations différent"; exit 1; }
proposees() { psql -At -d "$1" -c 'SELECT type_composant, caracteristique FROM phoenix.type_composant_caracteristique ORDER BY 1, 2'; }
[ "$(proposees phx_ancienne)" = "$(proposees phx_neuve)" ] || { echo "ÉCHEC : caractéristiques proposées différentes"; exit 1; }
# v1.23 · Listes changées ou créées par une migration : même contenu qu'une installation neuve
for requete in 'SELECT role_code, action, niveau_max FROM phoenix.permission ORDER BY 1, 2' \
               'SELECT code, valeur, libelle FROM phoenix.parametre ORDER BY 1' \
               'SELECT objet_type, action, categorie FROM phoenix.categorie_journal ORDER BY 1, 2'; do
  [ "$(psql -At -d phx_ancienne -c "$requete")" = "$(psql -At -d phx_neuve -c "$requete")" ] || { echo "ÉCHEC : contenu différent d'une base neuve : $requete"; exit 1; }
done
migrer phx_neuve --verifier

# 3. Une vraie évolution, puis les refus
export MIGRATIONS_DOSSIER="$T/migrations"
mkdir "$MIGRATIONS_DOSSIER"
cp database/migrations/*.sql "$MIGRATIONS_DOSSIER"
N=$(ls "$MIGRATIONS_DOSSIER" | wc -l)
num() { printf '%04d' $((N + $1)); }
avant=$(psql -At -d phx_ancienne -c 'SELECT count(*) FROM phoenix.unite')
echo "ALTER TABLE unite ADD COLUMN essai text NOT NULL DEFAULT 'x';" > "$MIGRATIONS_DOSSIER/$(num 1)_essai.sql"
migrer phx_ancienne
[ "$(psql -At -d phx_ancienne -c "SELECT count(*) FROM phoenix.unite WHERE essai = 'x'")" = "$avant" ] || { echo "ÉCHEC : lignes perdues"; exit 1; }

cp "$MIGRATIONS_DOSSIER/$(num 1)_essai.sql" "$T/copie.sql"
echo "-- retouche" >> "$MIGRATIONS_DOSSIER/$(num 1)_essai.sql"
attendre_echec "modifiée après son application" migrer phx_ancienne
cp "$T/copie.sql" "$MIGRATIONS_DOSSIER/$(num 1)_essai.sql"

printf 'CREATE TABLE essai_echec (i int);\nSELECT 1/0;\n' > "$MIGRATIONS_DOSSIER/$(num 2)_echec.sql"
attendre_echec "rien n'a été appliqué" migrer phx_ancienne
[ -z "$(psql -At -d phx_ancienne -c "SELECT to_regclass('phoenix.essai_echec')")" ] || { echo "ÉCHEC : migration partiellement appliquée"; exit 1; }
[ "$(psql -At -d phx_ancienne -c 'SELECT max(numero) FROM phoenix.migration_appliquee')" = "$((N + 1))" ] || { echo "ÉCHEC : migration en échec inscrite"; exit 1; }
rm "$MIGRATIONS_DOSSIER/$(num 2)_echec.sql"

echo "SELECT 1;" > "$MIGRATIONS_DOSSIER/$(num 4)_trou.sql"
attendre_echec "Numérotation incorrecte" migrer phx_ancienne
rm "$MIGRATIONS_DOSSIER/$(num 4)_trou.sql"

sql -d postgres -c "CREATE ROLE phx_essai_sans LOGIN PASSWORD '$MDP'"
url_sans="postgres://phx_essai_sans:$MDP@$PGHOST:${PGPORT:-5432}/phx_ancienne"
attendre_echec "phoenix_migration" env MIGRATION_DATABASE_URL="$url_sans" node backend/scripts/migrer-base.mjs

echo "Migrations prouvées : v1.12 mise à jour sans perte, schéma identique à une base neuve, refus attendus."
