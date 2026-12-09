import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { config } from '../config';

/**
 * Réception d'un fichier (champ « fichier ») en mémoire : l'empreinte SHA-256 est calculée avant
 * tout envoi au stockage. Taille maximale [H : 50 Mo], un seul fichier par requête.
 */
export function Televersement(champs: Record<string, { type: string; description?: string; obligatoire?: boolean }> = {}, fichierObligatoire = true) {
  return applyDecorators(
    UseInterceptors(FileInterceptor('fichier', { storage: memoryStorage(), limits: { fileSize: config.FICHIER_TAILLE_MAX_MO * 1024 * 1024, files: 1, fields: 30 } })),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: [...(fichierObligatoire ? ['fichier'] : []), ...Object.entries(champs).filter(([, v]) => v.obligatoire).map(([k]) => k)],
        properties: {
          fichier: { type: 'string', format: 'binary', description: 'PDF, XLSX, XLS, DOCX ou DWG' },
          ...Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, { type: v.type, description: v.description }])),
        },
      },
    }),
  );
}
