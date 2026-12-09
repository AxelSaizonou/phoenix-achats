# Phoenix (vitrine publique) : instructions pour Claude Code

Version 1.0 du 09/12/2026. Ce dépôt est la vitrine publique de Phoenix (décision E-189 du dépôt privé `AxelSaizonou/phoenix-v2`, qui reste la source). Il ne contient que du fictif : le client s'appelle Orvaine Industrie, le client final Marsa, les fournisseurs sont inventés.

## Règles propres à la vitrine

- **Rien de réel n'entre ici** : ni nom du client d'origine, ni nom de personne côté client, ni identifiant Azure, adresse IP, URL déployée ou document remis au client. Avant chaque commit : la recherche des noms réels (motif gardé dans le dépôt privé, tâche DB-8) doit être vide, et gitleaks doit passer.
- Une évolution du code se fait d'abord dans le dépôt privé ; on la reporte ici en anonymisant.
- Pas de licence ouverte tant que l'équipe n'a pas donné son accord écrit (`LICENSE`).
- Publication (dépôt GitHub public) seulement avec l'accord explicite d'Axel.

## Carte du dépôt

Voir la partie « Carte du dépôt » du `README.md`.

## Fini quand

`npm run typecheck`, `npm run build`, les tests de la base (`database/Phoenix_BDD_Tests_v1.41.sql` sur une base vide), `scripts/tester-migrations.sh`, puis `scripts/ci-locale.sh` sur une copie exacte du commit (`git -c core.autocrlf=false archive HEAD`, mode d'emploi en tête du script), et la recherche des noms réels vide.

## Pièges connus (Windows)

- Docker Desktop ne démarre pas tout seul : le lancer avant `docker compose`.
- Git Bash transforme les chemins `/database/...` : préfixer par `MSYS_NO_PATHCONV=1`.
- `npm test -w backend` : l'API `ESPACE=tous` tourne à part (port 3002, `PHOENIX_API_URL`) et il faut `docker compose stop traitement`.
- Tests de navigation : démarrer une API `ESPACE=tous` à part (`cd backend && ESPACE=tous PORT=3002 node dist/main.js`, après `npm run build -w backend`) et la passer en `PHOENIX_API=http://127.0.0.1:3002/api`.
- Lancer `tester-migrations.sh` et `ci-locale.sh` sur une archive du commit, jamais sur le dossier de travail (fins de ligne Windows).
