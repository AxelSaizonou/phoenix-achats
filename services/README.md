# services

Services qui tournent à côté des API, hors de Node.js. Pour l'instant, un seul : le service de traitement en Python. Pour les développeurs et le pôle Cloud.

| Fichier ou dossier | Rôle |
|---|---|
| `traitement/` | Service Python de traitement : analyse antivirus des fichiers déposés, puis extraction des informations des offres (et lecture des datasheets), à partir de la file de travaux de la base. Mode d'emploi complet dans `traitement/README.md`. |

Le service ne reçoit aucune requête du réseau : il lit la table de travaux de la base avec un compte à droits limités (`phoenix_traitement`), jamais celui de l'API.

Voir aussi : [traitement/README.md](traitement/README.md), [README principal](../README.md).
