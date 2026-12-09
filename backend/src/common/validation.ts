import { applyDecorators, BadRequestException, Body, ParseIntPipe, PipeTransform, Query } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z, ZodTypeAny } from 'zod';


class ZodPipe implements PipeTransform {
  constructor(private readonly schema: ZodTypeAny) {}
  transform(valeur: unknown) {
    const r = this.schema.safeParse(valeur ?? {});
    if (r.success) return r.data;
    const details = r.error.issues.map((i) => {
      const champ = i.path.join('.');
      return champ ? `${champ} : ${i.message}` : i.message;
    });
    throw new BadRequestException({ message: 'Données invalides — ' + details.join(' ; '), code: 'VALIDATION' });
  }
}

/** Corps de requête validé par un schéma zod, et décrit dans le contrat OpenAPI (R-DEV-13). */
export function Corps(schema: ZodTypeAny): ParameterDecorator {
  return Body(new ZodPipe(schema));
}
export function DocCorps(schema: ZodTypeAny) {
  // Conversion native de zod 4 (zod-to-json-schema ne lit pas zod 4 et produisait une documentation vide)
  let json: unknown = {};
  try { json = z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input', unrepresentable: 'any' }); } catch { /* schéma non représentable : documentation générique */ }
  return applyDecorators(ApiBody({ schema: json as any }));
}
/** Paramètres de requête (?filtre=…) validés par un schéma zod. */
export function Filtres(schema: ZodTypeAny): ParameterDecorator {
  return Query(new ZodPipe(schema));
}
export function DocFiltres(schema: z.ZodObject) {
  const champs = Object.entries(schema.shape) as [string, ZodTypeAny][];
  return applyDecorators(...champs.map(([name, s]) => ApiQuery({ name, required: !s.isOptional(), type: String })));
}

export const Id = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException({ message: 'Identifiant invalide dans l’adresse.', code: 'VALIDATION' }),
});

// Briques de schémas réutilisées
export const texte = (min = 1, max = 500) => z.string().trim().min(min, 'obligatoire').max(max, `${max} caractères au plus`);
export const texteOpt = (max = 2000) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
export const id = z.coerce.number().int().positive();
export const montant = z.coerce.number().nonnegative().max(999_999_999_999.99);
export const classification = z.enum(['PUBLIC', 'RESTRICTED', 'CONFIDENTIAL', 'SECRET']);
export const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date attendue au format AAAA-MM-JJ');
