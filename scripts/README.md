# scripts

Outils de l'équipe : rejouer la CI en local, tester les migrations, installer une base de test, mesurer la charge, générer des documents. Pour les développeurs et les pôles Cloud et Cyber.

| Fichier ou dossier | Rôle |
|---|---|
| `ci-locale.sh` | Rejoue la CI (intégration continue) en local, dans un conteneur Linux jetable, sur une copie propre du dernier commit. À lancer avant chaque fusion tant que la CI de GitHub est indisponible. Mode d'emploi en tête du fichier. |
| `tester-migrations.sh` | Prouve les migrations avec un administrateur non superutilisateur, comme sur Azure : une ancienne base passe à la version courante sans perdre ses données, avec le même schéma qu'une base neuve. |
| `tester-installation-azure.sh` | Installe la base avec un administrateur non superutilisateur, comme sur Azure, et vérifie le propriétaire. |
| `installer-base-test.sh` | Installe une base de test vierge, avec les mêmes scripts et le même ordre que `compose.yaml`. |
| `charge/test-charge.mjs` | Test de charge en lecture seule, sans dépendance, sur le développement uniquement. |
| `generer_matrice_rbac.py` | Génère la matrice des droits (Excel) depuis le script complet de la base. |

Pour `ci-locale.sh` et `tester-migrations.sh`, travailler sur une copie exacte du commit (`git -c core.autocrlf=false archive HEAD`), jamais sur le dossier de travail Windows, dont les fins de ligne faussent le résultat. Les variables d'environnement attendues (hôte, port, compte, mot de passe de test) sont décrites en tête de chaque script.

Voir aussi : [README principal](../README.md), [CLAUDE.md](../CLAUDE.md), [.github/workflows/](../.github/workflows/README.md).
