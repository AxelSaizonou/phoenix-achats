// Contrat de l'API, déduit de sa documentation (types générés par openapi-typescript, MIT).
// Régénérer après un changement de route ou de schéma : npm run types:api -w frontend (API ESPACE=tous démarrée).
// La CI refuse un fichier api-schema.d.ts qui ne correspond plus à l'API.
import type { paths } from './api-schema';

type Methode = 'post' | 'put' | 'patch';
/** Corps JSON attendu par une route : une faute de nom de champ ou de valeur se voit à la compilation. */
export type Corps<C extends keyof paths, M extends Methode> =
  paths[C][M] extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never;

/** Type d'un champ du corps attendu, par exemple la liste fermée des valeurs admises : `ChampDe<'/api/…', 'post', 'role_code'>`. */
export type ChampDe<C extends keyof paths, M extends Methode, K extends keyof Corps<C, M>> = NonNullable<Corps<C, M>[K]>;

/** Corps JSON vérifié à la compilation contre le contrat de l'API (2.8) : `api('POST', url, corpsVerifie<'/api/…', 'post'>({ … }))`. */
export const corpsVerifie = <C extends keyof paths, M extends Methode>(c: Corps<C, M>): Corps<C, M> => c;
