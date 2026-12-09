import { BadRequestException, Controller, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Corps, DocCorps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { LimiteDebit } from '../common/limite-debit';
import { DbService, Tx } from '../db/db.service';

// Base v1.28 · R-08 étape 2 · E-155 : commentaires sur les documents, liés aux révisions.
// La base décide de tout (rôles, niveau de lecture, transitions, quatre yeux, révision qui corrige) ; l'API relaie.
// Base v1.31 · N49 option A, E-158 : un commentaire est INTERNE (jamais vu d'un fournisseur) ou FOURNISSEUR (vu par ce seul
// fournisseur, sur une révision qu'il voit déjà) ; la base vérifie le fournisseur et fixe la visibilité pour toujours.
const NouveauCommentaire = z
  .object({
    revision_id: id,
    page: z.coerce.number().int().positive().optional(),
    section: texteOpt(200),
    texte: texte(1, 4000),
    visibilite: z.enum(['INTERNE', 'FOURNISSEUR']).default('INTERNE'),
    fournisseur_id: id.optional(),
  })
  .refine((c) => (c.visibilite === 'FOURNISSEUR') === (c.fournisseur_id !== undefined), {
    message: 'fournisseur_id : obligatoire pour un commentaire ouvert au fournisseur, absent pour un commentaire interne',
    path: ['fournisseur_id'],
  });
const Reponse = z.object({ texte: texte(1, 4000) });
const Correction = z.object({ revision_id: id });
const Motif = z.object({ motif: texte(5, 500) });
const FiltreCommentaires = z.object({ statut: z.enum(['ouverts', 'tous']).optional() });

const NOM = (alias: string) => `trim(coalesce(${alias}.prenom || ' ', '') || ${alias}.nom)`;

@ApiTags('Interne · Commentaires sur les documents')
@ApiBearerAuth()
@Controller('interne')
export class CommentairesController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService) {}

  @Get('documents/:id/commentaires')
  @DocFiltres(FiltreCommentaires)
  @ApiOperation({ summary: 'Commentaires d’un document, avec leurs réponses ; « à vérifier » quand une révision plus récente est en vigueur (base v1.28, E-155)' })
  liste(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Filtres(FiltreCommentaires) f: z.infer<typeof FiltreCommentaires>) {
    return this.db.tx(u.id, async (tx) => {
      await this.exigerDocument(tx, u, documentId);
      return tx.query(
        `SELECT v.commentaire_id, v.document_id, v.revision_id, v.indice_commente, v.page, v.section, v.texte, v.statut,
                v.ouvert_par, ${NOM('o')} AS ouvert_par_nom, v.ouvert_le,
                v.revision_correction_id, v.indice_correction, v.corrige_par, ${NOM('c')} AS corrige_par_nom, v.corrige_le,
                v.valide_par, ${NOM('va')} AS valide_par_nom, v.valide_le,
                v.motif_cloture, v.clos_par, ${NOM('cl')} AS clos_par_nom, v.clos_le,
                v.revision_en_vigueur_id, v.indice_en_vigueur, v.a_verifier,
                v.visibilite, v.fournisseur_id, fo.nom AS fournisseur_nom,
                COALESCE((SELECT json_agg(json_build_object('reponse_id', r.reponse_id, 'texte', r.texte, 'auteur_id', r.auteur_id,
                                                            'auteur', ${NOM('ra')}, 'auteur_fournisseur', ra.role_defaut = 'FOU',
                                                            'envoye_le', r.envoye_le) ORDER BY r.envoye_le, r.reponse_id)
                            FROM reponse_commentaire r JOIN utilisateur ra ON ra.utilisateur_id = r.auteur_id
                           WHERE r.commentaire_id = v.commentaire_id), '[]') AS reponses
           FROM v_commentaires_document v
           JOIN utilisateur o ON o.utilisateur_id = v.ouvert_par
           LEFT JOIN utilisateur c ON c.utilisateur_id = v.corrige_par
           LEFT JOIN utilisateur va ON va.utilisateur_id = v.valide_par
           LEFT JOIN utilisateur cl ON cl.utilisateur_id = v.clos_par
           LEFT JOIN organisation fo ON fo.organisation_id = v.fournisseur_id
          WHERE v.document_id = $1 AND ($2::text IS DISTINCT FROM 'ouverts' OR v.statut IN ('OUVERT','REPONDU','CORRIGE'))
          ORDER BY v.ouvert_le DESC, v.commentaire_id DESC`,
        [documentId, f.statut ?? 'tous'],
      );
    });
  }

  @LimiteDebit('message')
  @Post('documents/:id/commentaires')
  @DocCorps(NouveauCommentaire)
  @ApiOperation({ summary: 'Ouvrir un commentaire sur une révision du document, avec si besoin une page et une section (ING, PM ; SAV sur un document validé) ; visibilité FOURNISSEUR : ING ou PM, pour un fournisseur qui voit la révision (base v1.31, E-158)' })
  ouvrir(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(NouveauCommentaire) c: z.infer<typeof NouveauCommentaire>) {
    return this.db.tx(u.id, async (tx) => {
      await this.exigerDocument(tx, u, documentId);
      const rv = await tx.one(`SELECT 1 AS ok FROM revision_document WHERE revision_id = $1 AND document_id = $2`, [c.revision_id, documentId]);
      if (!rv) throw new BadRequestException('Cette révision n’appartient pas au document.');
      return tx.one(
        `INSERT INTO commentaire_document (revision_id, page, section, texte, ouvert_par, visibilite, fournisseur_id) VALUES ($1, $2, $3, $4, 0, $5, $6)
         RETURNING commentaire_id, statut, ouvert_le, visibilite, fournisseur_id`,
        [c.revision_id, c.page ?? null, c.section ?? null, c.texte, c.visibilite, c.fournisseur_id ?? null],
      );
    });
  }

  @Get('revisions/:id/fournisseurs')
  @ApiOperation({ summary: 'Fournisseurs à qui un commentaire peut être ouvert sur cette révision : ceux qui la voient dans leur portail (dossier publié de leur consultation, document de leur commande ; base v1.31, E-158)' })
  fournisseurs(@Moi() u: Utilisateur, @Param('id', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'revision', revisionId);
      // Un fil ouvert au fournisseur est tenu par l'ING et le PM (règle de la base) : le SAV n'a pas à choisir de fournisseur
      if ((await this.verifier(tx, u, ctx)) === 'SAV') throw new ForbiddenException('Accès refusé : un commentaire ouvert au fournisseur est tenu par l’ING ou le PM.');
      return tx.query(`SELECT fournisseur_id, nom FROM fournisseurs_de_revision($1)`, [revisionId]);
    });
  }

  @LimiteDebit('message')
  @Post('commentaires/:id/reponses')
  @DocCorps(Reponse)
  @ApiOperation({ summary: 'Répondre à un commentaire ouvert ; une réponse d’une autre personne que l’auteur le fait passer à « répondu »' })
  repondre(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(Reponse) c: z.infer<typeof Reponse>) {
    return this.db.tx(u.id, async (tx) => {
      await this.exigerCommentaire(tx, u, commentaireId);
      return tx.one(
        `INSERT INTO reponse_commentaire (commentaire_id, projet_id, texte, auteur_id) VALUES ($1, 0, $2, 0) RETURNING reponse_id, envoye_le`,
        [commentaireId, c.texte],
      );
    });
  }

  @Post('commentaires/:id/correction')
  @DocCorps(Correction)
  @ApiOperation({ summary: 'Déclarer le commentaire corrigé par une révision postérieure du même document (ING ou PM)' })
  corriger(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(Correction) c: z.infer<typeof Correction>) {
    return this.suite(u, commentaireId, `UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = $2 WHERE commentaire_id = $1`, [c.revision_id]);
  }

  @Post('commentaires/:id/validation')
  @ApiOperation({ summary: 'Valider la correction et clore le commentaire : par une autre personne que celle qui l’a déclarée (quatre yeux)' })
  valider(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number) {
    return this.suite(u, commentaireId, `UPDATE commentaire_document SET statut = 'VALIDE' WHERE commentaire_id = $1`, []);
  }

  @Post('commentaires/:id/cloture')
  @DocCorps(Motif)
  @ApiOperation({ summary: 'Clore le commentaire sans suite, avec un motif (ING ou PM)' })
  clore(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(Motif) c: z.infer<typeof Motif>) {
    return this.suite(u, commentaireId, `UPDATE commentaire_document SET statut = 'CLOS_SANS_SUITE', motif_cloture = $2 WHERE commentaire_id = $1`, [c.motif]);
  }

  @Post('commentaires/:id/reouverture')
  @DocCorps(Motif)
  @ApiOperation({ summary: 'Refuser la correction : le commentaire redevient « ouvert », la base écrit la révision refusée et le motif dans le fil' })
  rouvrir(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(Motif) c: z.infer<typeof Motif>) {
    return this.db.tx(u.id, async (tx) => {
      await this.exigerCommentaire(tx, u, commentaireId);
      await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      return tx.one(`UPDATE commentaire_document SET statut = 'OUVERT' WHERE commentaire_id = $1 RETURNING commentaire_id, statut`, [commentaireId]);
    });
  }

  // ------------------------------------------------------------------ Outils
  private suite(u: Utilisateur, commentaireId: number, sql: string, valeurs: unknown[]) {
    return this.db.tx(u.id, async (tx) => {
      await this.exigerCommentaire(tx, u, commentaireId);
      return tx.one(`${sql} RETURNING commentaire_id, statut`, [commentaireId, ...valeurs]);
    });
  }

  /** Lecture du document (affectation, plafond du rôle, habilitation : décidés par la base) ; le SAV ne voit que les documents validés. */
  private async exigerDocument(tx: Tx, u: Utilisateur, documentId: number) {
    const ctx = await contexte(tx, 'document', documentId);
    await this.verifier(tx, u, ctx);
  }

  private async exigerCommentaire(tx: Tx, u: Utilisateur, commentaireId: number) {
    const ctx = await contexte(tx, 'commentaire', commentaireId);
    await this.verifier(tx, u, ctx);
  }

  private async verifier(tx: Tx, u: Utilisateur, ctx: Record<string, any> & { projet_id: number }) {
    const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_LIRE', ctx.classification);
    if (role === 'SAV' && ctx.statut_validation !== 'VALIDE') throw new ForbiddenException('Accès refusé : le SAV ne voit que les documents validés.');
    return role;
  }
}
