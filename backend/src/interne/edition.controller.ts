import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, GatewayTimeoutException, NotFoundException, Param, Post, Query, UnsupportedMediaTypeException, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Idempotent } from '../common/idempotence';
import { LimiteDebit } from '../common/limite-debit';
import { Televersement } from '../common/televersement';
import { Corps, DocCorps, Id, texte, texteOpt } from '../common/validation';
import { DbService } from '../db/db.service';
import { Editeur, EditionService } from '../edition/edition.service';
import { FichierRecu, FichiersService, typeReel } from '../fichiers/fichiers.service';
import { deposerRevision, SESSION_EDITION_SQL } from './documents.controller';

const Figer = z.object({ indice_revision: texte(1, 10), statut_doc: z.string().trim().min(1).default('IFE'), commentaire: texteOpt(800) });
const Abandon = z.object({ motif: texteOpt(500) });

/**
 * Modifier Word et Excel dans Phoenix (R-07, E-182). La base décide de tout (R-DEV-06) : périmètre (document interne,
 * Word ou Excel sain, révision en vigueur), droits (ING ou PM, droit de dépôt et habilitation), éditeur selon la
 * classification, une session ouverte par document, révision créée déclarée par phoenix.session_edition, motif
 * d'abandon. L'API insère et met à jour la session, pilote l'éditeur et relaie les refus de la base (409).
 */
@ApiTags('Interne · Édition en ligne')
@ApiBearerAuth()
@Controller('interne')
export class EditionController {
  constructor(
    private readonly db: DbService,
    private readonly droits: DroitsService,
    private readonly fichiers: FichiersService,
    private readonly edition: EditionService,
  ) {}

  @Get('documents/:id/sessions-edition')
  @ApiOperation({ summary: 'Sessions d’édition en ligne du document, la plus récente d’abord (la session ouverte a le statut OUVERTE)' })
  liste(@Moi() u: Utilisateur, @Param('id', Id) documentId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_LIRE', ctx.classification);
      if (role === 'SAV' && ctx.statut_validation !== 'VALIDE') throw new ForbiddenException('Accès refusé : le SAV ne voit que les documents validés.');
      const sessions = await tx.query(`${SESSION_EDITION_SQL} WHERE s.document_id = $1 ORDER BY s.session_id DESC`, [documentId]);
      return { mode: this.edition.mode, fichier_joint_au_figement: this.edition.fichierJointAuFigement, sessions };
    });
  }

  @Post('documents/:id/sessions-edition')
  @ApiOperation({ summary: 'Ouvrir une session d’édition en ligne sur la révision en vigueur (ING ou PM) : éditeur intégré (OnlyOffice), choisi par la base' })
  async ouvrir(@Moi() u: Utilisateur, @Param('id', Id) documentId: number) {
    const r = await this.db.tx(u.id, async (tx) => {
      await contexte(tx, 'document', documentId);
      const source = await tx.one(`SELECT revision_id FROM revision_document WHERE document_id = $1 AND en_vigueur`, [documentId]);
      if (!source) throw new NotFoundException('Document sans révision en vigueur : rien à modifier en ligne.');
      // document, projet, éditeur et auteur sont posés par la base (trg_session_edition, trg_auteur)
      const s = await tx.one(
        `INSERT INTO session_edition (revision_source_id, editeur, ouverte_par) VALUES ($1, 'INTEGRE', 0) RETURNING session_id, editeur`,
        [source.revision_id],
      );
      const copie = await this.edition.ouvrir(s!.session_id, s!.editeur as Editeur);
      await tx.query(`UPDATE session_edition SET reference_externe = $2 WHERE session_id = $1`, [s!.session_id, copie.reference]);
      const session = await tx.one(`${SESSION_EDITION_SQL} WHERE s.session_id = $1`, [s!.session_id]);
      return { ...session, url_edition: copie.url_edition };
    });
    return { mode: this.edition.mode, fichier_joint_au_figement: this.edition.fichierJointAuFigement, ...r };
  }

  @Get('sessions-edition/:id/editeur')
  @ApiOperation({ summary: 'Configuration signée de l’éditeur OnlyOffice pour la personne connectée (ING ou PM avec le droit de dépôt) : toutes les personnes qui ouvrent la même session modifient le même document ensemble' })
  editeur(@Moi() u: Utilisateur, @Param('id', Id) sessionId: number, @Query('langue') langue?: string) {
    if (this.edition.mode !== 'onlyoffice') throw new ConflictException('Éditeur en ligne non branché (mode simulation) : téléchargez la révision et joignez-la en figeant.');
    return this.db.tx(u.id, async (tx) => {
      const s = await tx.one(
        `SELECT s.session_id, s.document_id, s.statut, s.reference_externe, f.nom_origine, f.type_mime
           FROM session_edition s JOIN revision_document rs ON rs.revision_id = s.revision_source_id JOIN fichier f ON f.fichier_id = rs.fichier_id
          WHERE s.session_id = $1`,
        [sessionId],
      );
      if (!s) throw new NotFoundException('Session d’édition introuvable.');
      if (s.statut !== 'OUVERTE') throw new ConflictException('Session d’édition close : elle ne s’ouvre plus.');
      // La base dit qui peut modifier : ING ou PM du projet, droit de dépôt et habilitation au niveau du document
      await tx.query(`SELECT exiger_edition_document($1, 'édition en ligne')`, [s.document_id]);
      return this.edition.configuration({
        session: sessionId, cle: s.reference_externe, nom_fichier: s.nom_origine, mime: s.type_mime,
        utilisateur: { id: u.id, nom: [u.prenom, u.nom].filter(Boolean).join(' ') }, langue: langue === 'en' ? 'en' : 'fr',
      });
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('sessions-edition/:id/figer')
  @Televersement(
    {
      indice_revision: { type: 'string', obligatoire: true }, statut_doc: { type: 'string' },
      commentaire: { type: 'string', description: 'complément à la note « Modifiée en ligne (session n° …) »' },
    },
    false,
  )
  @ApiOperation({ summary: 'Figer la session en nouvelle révision (en vigueur, circuit de validation habituel) ; en mode simulation, joindre le fichier modifié (même format, contenu changé) ; avec OnlyOffice, l’API reprend le dernier état du document' })
  async figer(@Moi() u: Utilisateur, @Param('id', Id) sessionId: number, @Corps(Figer) c: z.infer<typeof Figer>, @UploadedFile() f?: FichierRecu) {
    if (this.edition.fichierJointAuFigement && !f) throw new BadRequestException('Mode simulation : joignez le fichier modifié pour figer la session.');
    if (!this.edition.fichierJointAuFigement) f = await this.dernierEtat(u, sessionId);
    const r = await this.db.tx(u.id, async (tx) => {
      const s = await tx.one(
        `SELECT s.session_id, s.document_id, s.statut, s.reference_externe, fs.type_mime, fs.empreinte_sha256
           FROM session_edition s JOIN revision_document rs ON rs.revision_id = s.revision_source_id JOIN fichier fs ON fs.fichier_id = rs.fichier_id
          WHERE s.session_id = $1`,
        [sessionId],
      );
      if (!s) throw new NotFoundException('Session d’édition introuvable.');
      if (s.statut !== 'OUVERTE') throw new ConflictException('Session d’édition déjà close : elle ne change plus.');
      // Droits demandés à la base AVANT d'écrire le fichier dans le stockage, comme les autres routes de dépôt
      // (ING ou PM du projet, droit de dépôt et habilitation au niveau du document)
      await tx.query(`SELECT exiger_edition_document($1, 'figer')`, [s.document_id]);
      const fichier = this.fichiers.verifierTaille(f);
      if (typeReel(fichier) !== s.type_mime) throw new UnsupportedMediaTypeException('Le fichier modifié doit garder le format de la révision de départ (Word reste Word, Excel reste Excel).');
      if (this.fichiers.empreinte(fichier) === s.empreinte_sha256) throw new ConflictException('Aucune modification : le fichier est identique à la révision de départ ; abandonnez la session.');
      // La révision n'est acceptée pendant la session que si elle la déclare (trg_revision_session_edition)
      await tx.query(`SELECT set_config('phoenix.session_edition', $1, true)`, [String(sessionId)]);
      const note = `Modifiée en ligne (session n° ${sessionId})${c.commentaire ? ` : ${c.commentaire}` : ''}`;
      const rv = await deposerRevision(this.fichiers, tx, s.document_id, { ...c, commentaire: note }, fichier);
      await tx.query(`SELECT set_config('phoenix.session_edition', '', true)`);
      await tx.query(`UPDATE session_edition SET statut = 'FIGEE', revision_creee_id = $2 WHERE session_id = $1`, [sessionId, rv.revision_id]);
      const session = await tx.one(`${SESSION_EDITION_SQL} WHERE s.session_id = $1`, [sessionId]);
      return { session, revision: rv, reference: s.reference_externe as string | null };
    });
    await this.edition.supprimerCopie(r.reference, sessionId);
    return { session: r.session, revision: r.revision };
  }

  /**
   * OnlyOffice : droits vérifiés par la base d'abord (transaction courte), puis dernier enregistrement demandé à
   * l'éditeur hors transaction ; le dépôt qui suit revérifie tout (statut, droits, format, contenu changé).
   */
  private async dernierEtat(u: Utilisateur, sessionId: number): Promise<FichierRecu> {
    const s = await this.db.tx(u.id, async (tx) => {
      const s = await tx.one(
        `SELECT s.document_id, s.statut, s.reference_externe, f.nom_origine
           FROM session_edition s JOIN revision_document rs ON rs.revision_id = s.revision_source_id JOIN fichier f ON f.fichier_id = rs.fichier_id
          WHERE s.session_id = $1`,
        [sessionId],
      );
      if (!s) throw new NotFoundException('Session d’édition introuvable.');
      if (s.statut !== 'OUVERTE') throw new ConflictException('Session d’édition déjà close : elle ne change plus.');
      await tx.query(`SELECT exiger_edition_document($1, 'figer')`, [s.document_id]);
      return s;
    });
    let etat;
    try {
      etat = await this.edition.dernierEtat(sessionId, s.reference_externe);
    } catch (e: any) {
      throw new GatewayTimeoutException(`L’éditeur n’a pas rendu le document (${e.message}) : réessayez dans un instant.`);
    }
    if (!etat) throw new ConflictException('Aucune modification enregistrée par l’éditeur : abandonnez la session, ou modifiez le document avant de figer.');
    return { originalname: s.nom_origine, buffer: etat.contenu, size: etat.contenu.length };
  }

  @Post('sessions-edition/:id/abandon')
  @DocCorps(Abandon)
  @ApiOperation({ summary: 'Abandonner la session sans rien déposer ; motif exigé par la base si on abandonne la session d’une autre personne' })
  async abandonner(@Moi() u: Utilisateur, @Param('id', Id) sessionId: number, @Corps(Abandon) c: z.infer<typeof Abandon>) {
    const r = await this.db.tx(u.id, async (tx) => {
      const s = await tx.one(`SELECT statut, reference_externe FROM session_edition WHERE session_id = $1`, [sessionId]);
      if (!s) throw new NotFoundException('Session d’édition introuvable.');
      if (c.motif) await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      await tx.query(`UPDATE session_edition SET statut = 'ABANDONNEE' WHERE session_id = $1`, [sessionId]);
      return { session: await tx.one(`${SESSION_EDITION_SQL} WHERE s.session_id = $1`, [sessionId]), reference: s.reference_externe as string | null };
    });
    await this.edition.supprimerCopie(r.reference, sessionId);
    return r.session;
  }
}
