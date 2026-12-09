# Phoenix — guide de design

Version 1.1 du 12/11/2026 (v1.1 : contrôle automatique de l'accessibilité dans les tests navigateur ; étiquette de chaque champ reliée au champ). Le brief de design de l'application : à lire avant de toucher un écran, par une personne ou par un agent. Il prime sur les skills de design de `.claude/skills/`.

## 1. Ce qu'est Phoenix à l'écran

Un **outil de travail** pour ingénieurs, chefs de projet et SAV qui achètent des équipements industriels, et un portail pour leurs fournisseurs. On y lit des tableaux de chiffres, des références et des statuts, toute la journée. L'écran doit être **dense, net et calme**, et dire clairement ce qui attend une action.

Ce que Phoenix n'est pas : une page de vente. Pas de grand titre centré, pas de cartes de fonctionnalités, pas de compteurs animés, pas d'émojis.

## 2. Couleurs : le phénix

L'identité vient du nom : **la braise, la flamme et l'or sur la cendre**. Les couleurs vives servent à l'action et à l'identité ; les états (conforme, en retard) gardent leurs couleurs habituelles pour rester lisibles.

| Rôle | Nom | Valeur | Usage |
|---|---|---|---|
| Action principale | Braise | `#A93A1B` | Bouton principal, lien actif, onglet sélectionné |
| Action au survol | Braise sombre | `#8C2E14` | Survol et appui du bouton principal |
| Accent | Flamme | `#E0661F` | Repère du menu actif, logo, focus clavier |
| Valeur | Or | `#C99A2E` | Logo, montant retenu, moment de réussite (commande enregistrée) |
| Menu | Cendre | `#1D1B1A` | Barre de navigation |
| Texte | Encre | `#1F2326` | Texte courant |
| Texte secondaire | Fumée | `#5E6568` | Libellés, aides |
| Fond | Gris clair neutre | `#F3F3F2` | Fond de page (pas de crème : c'est un signe « généré par IA ») |
| Traits | Gris | `#D9DCDD` | Bordures, séparateurs |

États : vert `#17553F` (conforme, attribué), ambre `#7D5310` (à vérifier), rouge `#8D3520` (non conforme, refus), bleu `#2C5283` (information), gris `#4F5B60` (inactif).

Contraste : tout texte respecte WCAG AA (4,5:1). Mesuré le 11/11 : blanc sur Braise 6,35:1, Braise sur fond 5,72:1, texte secondaire 5,94:1, libellés du menu 4,74:1.

Interdits : dégradés violets, néon, motifs décoratifs (bois, tissu) qui gênent la lecture des chiffres, une couleur d'état utilisée pour décorer.

## 3. Typographie

- **IBM Plex Sans** pour l'interface (400, 500, 600), **IBM Plex Mono** pour les références, codes et montants (400, 500). Fichiers servis par Phoenix (`frontend/src/polices/`), aucune police chargée depuis l'extérieur.
- Tailles : 13 px le texte courant, 12 px les tableaux et aides, 14 px les titres de bloc, 21 px le titre de page. Jamais moins de 11 px.
- Chiffres alignés (`tabular-nums`), montants alignés à droite dans les tableaux.
- Pas de capitales espacées : ni au-dessus des titres, ni dans les en-têtes de tableau.

## 4. Composants

- **Tableaux** : lignes serrées (8 px), en-tête discret, survol léger, première colonne figée dans les grilles larges.
- **Boutons** : un seul bouton principal (Braise) par zone ; les autres sont blancs à bord gris ; un bouton dangereux est rouge, sur fond blanc.
- **Statuts** : étiquettes rectangulaires (angles de 2 px), texte de couleur pleine sur fond pâle.
- **Encadrés d'information** : bordure fine sur tout le tour, jamais une barre épaisse sur un seul côté.
- **Angles** : 3 px pour les blocs, 4 px pour les fenêtres. Pas de coins très arrondis.
- **Icônes** : Tabler Icons (trait de 1,6), 16 à 17 px. Pas de caractères Unicode en guise d'icônes.

## 5. Animations

Règle d'Emil Kowalski, adaptée à un outil utilisé toute la journée : **plus une action est fréquente, moins elle s'anime.**

| Fréquence | Exemple dans Phoenix | Animation |
|---|---|---|
| Des centaines de fois par jour | Navigation, onglets, saisie, raccourcis | Aucune |
| Des dizaines de fois | Survol des lignes, des boutons | Changement de couleur seulement, 120 ms |
| De temps en temps | Fenêtres, notifications, menus | Apparition 180 à 220 ms, `ease-out` |
| Rarement | Commande enregistrée (fin du parcours) | Un seul moment de réussite, discret, en or |

- Appui sur un bouton : `scale(0.97)` pendant 120 ms, pour sentir que l'écran a entendu.
- Courbe : `cubic-bezier(0.23, 1, 0.32, 1)` ; jamais `ease-in` ; jamais d'apparition depuis `scale(0)`.
- On n'anime que `transform` et `opacity`.
- `prefers-reduced-motion` : plus de mouvement, seulement des fondus courts.
- Pas d'haptique : Phoenix se travaille sur ordinateur.

## 6. Contrôle

- Avant une demande de fusion qui touche un écran : capture de l'écran, puis relecture avec la liste des défauts d'Impeccable (barre latérale épaisse, libellés en capitales au-dessus des titres, crème, dégradés, cartes dans des cartes).
- Les tests navigateur (`frontend/tests/navigation.e2e.test.mjs`) vérifient que chaque page a un titre et ne montre aucune erreur.
- **Accessibilité** : les mêmes tests passent axe-core (WCAG 2.1 A et AA) sur chaque page visitée et sur une fenêtre de saisie ; un seul défaut fait échouer la CI. Une partie seulement des critères WCAG se vérifie automatiquement : ce contrôle ne remplace ni la navigation au clavier, ni un lecteur d'écran, à essayer avant la démonstration.
- Un champ de formulaire passe toujours par `Champ` (`frontend/src/ui.tsx`), qui relie l'étiquette et l'aide au champ. Un bouton qui affiche du texte n'a pas d'`aria-label` différent de ce texte (WCAG 2.5.3) ; un complément pour les lecteurs d'écran va dans un `<span className="sr-only">`.
