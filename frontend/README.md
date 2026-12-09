# frontend

L'interface web de Phoenix : React et Vite (outil de construction), en TypeScript. Elle produit deux portails distincts, l'un pour les employés (interne) et l'autre pour les fournisseurs. Pour les développeurs.

| Fichier ou dossier | Rôle |
|---|---|
| `src/pages/` | Les écrans (projets, composants, documents, RFQ, offres, messagerie, administration, connexion, confidentialité, côté fournisseur, etc.). |
| `src/` (racine) | Briques communes : session (`session.tsx`), client d'API (`api.ts`, `api-schema.d.ts` généré depuis l'OpenAPI de l'API), coque et navigation, aperçus de documents (PDF, Word, Excel, DWG), éditeur en ligne, cloche et non lus, montants, nomenclature, inactivité. |
| `src/i18n/` | Dictionnaires de langue : anglais (`en.ts`, `en-interne.ts`) ; le portail fournisseur publié remplace le dictionnaire des écrans internes par `vide.ts`. |
| `src/polices/` | Polices de l'interface (IBM Plex). |
| `src/*.css` | Styles de la maquette, palette, thème, visuels. Le guide de design est `DESIGN.md` à la racine. |
| `tests/` | Tests du portail. Voir `tests/README.md`. |
| `scripts/poids-portail.mjs` | Vérifie le budget de poids d'un portail construit : JavaScript initial et chargement initial limités. |
| `index.html`, `vite.config.ts`, `tsconfig.json`, `package.json` | Point d'entrée, configuration Vite (dont le proxy `/api` vers l'API), TypeScript et commandes npm. |

## Commandes

À la racine du dépôt (PowerShell) :

```powershell
npm run dev                                  # une API et un portail pour tous les rôles (développement)
npm run typecheck                            # vérification des types
npm run build                                # compilation
npm run build:interne -w frontend            # portail interne seul
npm run build:fournisseur -w frontend        # portail fournisseur seul
npm run poids -w frontend                    # budget de poids (après les deux builds)
```

Avec Docker, le portail des employés est sur http://localhost:5174 et celui des fournisseurs sur http://localhost:5173.

Voir aussi : [README principal](../README.md), [DESIGN.md](../DESIGN.md).

---

## Sous-dossier `frontend/tests/`



Les tests du portail, avec le lanceur de test de Node (`node --test`). Pour les développeurs, avant de dire qu'un travail est fini.

| Fichier | Ce qu'il vérifie |
|---|---|
| `espaces.build.test.mjs` | Le portail fournisseur publié ne contient aucun écran interne, et inversement (construit les deux portails). |
| `navigation.e2e.test.mjs` | Parcours dans un vrai navigateur (Edge ou Chrome déjà installé) : connexion, page d'arrivée de chaque profil, liens du menu. Les comptes viennent d'une API qui expose les deux espaces. |
| `logique.unit.test.mjs` | Logique sans écran : droits d'affichage des pages, libellés, client de l'API. |
| `nomenclature.test.mjs` | Aide à la saisie des tags : conventions de nommage. |
| `montants.test.mjs` | Montants lisibles pendant la saisie (espace des milliers, virgule décimale). |
| `formats.unit.test.mjs` | Aperçu des Word (.docx), anciens Excel (.xls) et vignettes de dessins DWG, y compris fichiers piégés. |
| `xlsx.unit.test.mjs` | Aperçu des classeurs .xlsx, y compris archives piégées. |
| `surlignage.unit.test.mjs` | Recherche dans une page PDF des valeurs préremplies par le service Python (surlignage). |
| `langue.unit.test.mjs` | Langue de l'interface et dictionnaire anglais. |

Les tests de navigation lisent la liste des comptes de tous les espaces : voir « Pièges connus » dans `CLAUDE.md`.

### Commandes

À la racine du dépôt (PowerShell) :

```powershell
npm run test:espaces -w frontend
npm run test:navigation -w frontend
npm run test:navigation:separes -w frontend
npm run test:logique -w frontend
npm run test:nomenclature -w frontend
npm run test:montants -w frontend
npm run test:formats -w frontend
npm run test:xlsx -w frontend
npm run test:surlignage -w frontend
npm run test:langue -w frontend
```

Voir aussi : [CLAUDE.md](../CLAUDE.md), backend/test (partie « Sous-dossier `backend/test/` » de [backend/README.md](../backend/README.md)).
