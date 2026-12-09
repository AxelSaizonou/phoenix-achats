import { Body, Controller, Get, Headers, HttpCode, Logger, NotFoundException, Param, Post, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/auth.types';
import { DbService } from '../db/db.service';
import { StockageService } from '../fichiers/stockage.service';
import { EditionService } from './edition.service';

/**
 * Routes appelées par OnlyOffice, pas par un navigateur (R-07, E-182). Sans jeton de connexion : la preuve est le lien
 * signé que Phoenix a donné à l'éditeur (session, personne, usage, durée), et pour les rappels le JWT du secret
 * partagé. Chaque lecture se fait au nom de la personne du lien : la base applique ses droits (lecture du document,
 * session ouverte). L'API interne seule les sert (réseau privé, jamais sur Internet).
 */
@ApiExcludeController()
@Controller('edition')
export class EditeurController {
  private readonly log = new Logger('Editeur');

  constructor(
    private readonly db: DbService,
    private readonly stockage: StockageService,
    private readonly edition: EditionService,
  ) {}

  /** Révision de départ de la session, lue par OnlyOffice à l'ouverture du document. */
  @Public()
  @Get('fichier/:jeton')
  async fichier(@Param('jeton') jeton: string, @Res() res: Response) {
    const l = await this.edition.lireLien(jeton, 'fichier');
    const f = await this.db.tx(l.utilisateur, async (tx) => {
      const s = await tx.one(
        `SELECT s.statut, s.projet_id, s.revision_source_id, f.chemin_stockage, f.nom_origine, f.type_mime, f.statut_antivirus
           FROM session_edition s JOIN revision_document rs ON rs.revision_id = s.revision_source_id JOIN fichier f ON f.fichier_id = rs.fichier_id
          WHERE s.session_id = $1`,
        [l.session],
      );
      if (!s || s.statut !== 'OUVERTE' || s.statut_antivirus !== 'SAIN') throw new NotFoundException('Session d’édition introuvable ou close.');
      await tx.query(`SELECT journaliser_lecture('TELECHARGEMENT', 'revision_document', $1, $2)`, [String(s.revision_source_id), s.projet_id]);
      return s;
    });
    const contenu = await this.stockage.lireSain(f.chemin_stockage);
    res.setHeader('Content-Type', f.type_mime);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(contenu);
  }

  /**
   * Rappel d'OnlyOffice. États : 1 en cours, 2 prêt (tout le monde est sorti), 4 fermé sans changement, 6 enregistrement
   * demandé, 3 et 7 erreurs. En 2 et 6, le document enregistré devient le brouillon de la session. OnlyOffice attend
   * { error: 0 } ; toute autre réponse lui fait signaler l'échec à l'utilisateur.
   */
  @Public()
  @Post('rappel/:jeton')
  @HttpCode(200)
  async rappel(@Param('jeton') jeton: string, @Headers('authorization') autorisation: string | undefined, @Body() corps: unknown) {
    const l = await this.edition.lireLien(jeton, 'rappel');
    const r = await this.edition.verifierRappel(autorisation, corps);
    const s = await this.db.tx(l.utilisateur, (tx) => tx.one(`SELECT statut, reference_externe FROM session_edition WHERE session_id = $1`, [l.session]));
    if (!s || s.reference_externe !== r.key) throw new NotFoundException('Session d’édition introuvable.');
    if (s.statut !== 'OUVERTE') return { error: 0 }; // session close : Phoenix fait foi, l'enregistrement est ignoré
    if ((r.status === 2 || r.status === 6) && r.url) {
      try {
        await this.edition.enregistrerBrouillon(l.session, r.url);
      } catch (e: any) {
        this.log.error(`session ${l.session} : brouillon non enregistré (${e.message})`);
        return { error: 1 };
      }
    } else if (r.status === 3 || r.status === 7) {
      this.log.warn(`session ${l.session} : OnlyOffice signale une erreur d’enregistrement (état ${r.status})`);
    }
    return { error: 0 };
  }
}
