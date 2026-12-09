# .github

Automatisation de GitHub pour Phoenix : les workflows (GitHub Actions) qui vérifient le code à chaque modification.

| Fichier ou dossier | Rôle |
|---|---|
| `workflows/ci.yml` | Intégration continue (CI) : à chaque push et demande de fusion, rien ne fusionne si le code ne compile pas, si une route perd sa garde, si un jeton de l'autre annuaire ou sans seconde authentification passe, ou si un secret est poussé dans le dépôt. Elle rejoue aussi les tests de la base, des API, du portail et du service Python. |

Si la CI de GitHub est indisponible, on la rejoue en local avec `scripts/ci-locale.sh` (mode d'emploi en tête du fichier) avant chaque fusion.

Voir aussi : [scripts/](../scripts/README.md), [README principal](../README.md), [CLAUDE.md](../CLAUDE.md).
