// Réunit dans un seul rapport la couverture des tests unitaires et celle de l'API démarrée pendant le parcours
// de bout en bout. Node n'additionne que les mesures de son dossier temporaire (NODE_V8_COVERAGE, posé pour
// chaque fichier de test) : on y copie donc celles de l'API, sans ajouter de dépendance.
// Le nom des fichiers doit rester celui écrit par Node (coverage-pid-horodatage-n.json) : il filtre dessus.
// Sans PHOENIX_COUVERTURE_API (cas normal des tests unitaires), ce fichier ne fait rien.
import assert from 'node:assert/strict';
import { copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const source = process.env.PHOENIX_COUVERTURE_API;
const cible = process.env.NODE_V8_COVERAGE;

test('mesures de l’API ajoutées au rapport de couverture', { skip: !source && 'rapport des tests unitaires seuls' }, () => {
  const fichiers = readdirSync(source).filter((f) => f.endsWith('.json'));
  assert.ok(fichiers.length > 0, `aucune mesure de l’API dans ${source}`);
  assert.ok(cible, 'à lancer avec --experimental-test-coverage');
  for (const f of fichiers) copyFileSync(join(source, f), join(cible, f));
});
