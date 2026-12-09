import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Readable } from 'node:stream';
import { Public } from '../auth/auth.types';
import { lienParApi } from '../config';
import { StockageService } from './stockage.service';

@ApiTags('Fichiers')
@Controller('fichiers')
export class TelechargementController {
  constructor(private readonly stockage: StockageService) {}

  @Public()
  @Get('telechargement/:jeton')
  @ApiOperation({
    summary: 'Téléchargement par lien temporaire signé (servi par l’API)',
    description:
      'Lien délivré par une route de téléchargement après contrôle des droits et journalisation ; valable 5 minutes, lecture seule, nom d’origine imposé. ' +
      'Utilisé en développement (stockage local) et par l’API fournisseur en production : le stockage Azure n’a pas d’accès public, l’API lit le fichier par identité managée (E-94). ' +
      'Avec LIEN_MODE=sas (API interne, réseau privé), le lien est une SAS Azure Blob et cette route répond 404.',
  })
  async telecharger(@Param('jeton') jeton: string, @Res() res: Response) {
    if (!lienParApi) throw new NotFoundException();
    const f = await this.stockage.lireLien(jeton);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (f.contenu instanceof Readable) {
      if (f.taille !== undefined) res.setHeader('Content-Length', String(f.taille));
      f.contenu.on('error', () => res.destroy());
      f.contenu.pipe(res);
      return;
    }
    res.send(f.contenu);
  }
}
