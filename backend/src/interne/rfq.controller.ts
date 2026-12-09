import { NotFoundException, BadRequestException, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Corps, DocCorps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { DbService, Tx } from '../db/db.service';

// v1.16 : le numéro est attribué par la base (RFQ-<projet>-<package>) ; une valeur envoyée est ignorée.
const NouvelleRfq = z.object({});
const ModifRfq = z.object({ date_limite: z.string().datetime({ offset: true }).nullable().optional() });
// E-100 : phase de la pièce demandée. Seules les pièces OFFRE rendent une offre incomplète ; les pièces
// ATTRIBUTION ou COMMANDE (ex. plan GA spécifique) sont annoncées au fournisseur pour plus tard.
const Piece = z.object({
  obligatoire: z.boolean().default(true),
  formats_admis: z.array(z.string().min(3)).max(10).nullable().optional(),
  phase: z.enum(['OFFRE', 'ATTRIBUTION', 'COMMANDE']).default('OFFRE'),
});
const PieceDossier = z.object({ revision_id: id, type_piece: z.string().trim().min(1) });
const Criteres = z.object({
  criteres: z
    .array(
      z.object({
        critere_id: z.coerce.number().int().positive().optional(),   // v1.25 : critère existant, mis à jour sans perdre ses notes
        libelle: texte(2, 200),
        poids: z.coerce.number().gt(0, 'poids > 0').lte(1, 'poids ≤ 1 (100 %)'),
        eliminatoire: z.boolean().default(false),
        mode_notation: z.enum(['MANUELLE', 'PRIX_RELATIF']).default('MANUELLE'),
      }),
    )
    .min(1, 'au moins un critère')
    .max(30),
});
const Invitation = z.object({
  fournisseur_id: id,
  email: z.string().trim().toLowerCase().email('adresse e-mail invalide'),
  nom: texte(1, 120),
  prenom: texteOpt(120),
});
// v1.22 · Demande de réactivation d'un contact désactivé : mêmes champs que l'invitation qui l'a révélé
const DemandeReactivation = Invitation.pick({ fournisseur_id: true, email: true });
const Publication = z.object({ date_limite: z.string().datetime({ offset: true }), message_annonce: texteOpt(4000) });
// E-104 : publication d'une révision (motif montré aux fournisseurs, date limite au moins égale à l'actuelle)
const PublicationRevision = z.object({ motif: texte(10, 1000), date_limite: z.string().datetime({ offset: true }) });
const FiltreRfq = z.object({ statut: z.enum(['BROUILLON', 'PUBLIEE', 'CLOTUREE', 'ATTRIBUEE', 'ANNULEE']).optional() });

@ApiTags('Interne · Consultations (RFQ)')
@ApiBearerAuth()
@Controller('interne')
export class RfqController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService) {}

  @Get('rfq')
  @DocFiltres(FiltreRfq)
  @ApiOperation({ summary: 'Consultations des projets du compte (ING ou PM) ; « analyse en cours » = publiée et date limite passée (libellé calculé)' })
  liste(@Moi() u: Utilisateur, @Filtres(FiltreRfq) f: z.infer<typeof FiltreRfq>) {
    return this.db.tx(u.id, async (tx) => {
      const lignes = await tx.query(
        `SELECT r.rfq_id, r.numero_rfq, r.indice_revision, r.statut, r.date_limite, r.publiee_le, (r.statut = 'PUBLIEE' AND now() > r.date_limite) AS date_limite_passee,
                pk.package_id, pk.code_package, pk.nom AS package_nom, pk.statut AS statut_package, p.projet_id, p.code_projet, p.nom AS projet_nom, p.classification, a.role_code AS mon_role,
                (SELECT count(DISTINCT fournisseur_id) FROM invitation i WHERE i.rfq_id = r.rfq_id) AS nb_invites,
                (SELECT count(*) FROM offre o WHERE o.rfq_id = r.rfq_id) AS nb_offres
           FROM rfq r JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id
           JOIN affectation a ON a.projet_id = p.projet_id AND a.utilisateur_id = $1 AND a.actif AND a.role_code IN ('ING','PM')
          WHERE p.statut <> 'ANNULE' AND ($2::text IS NULL OR r.statut = $2) ORDER BY p.code_projet, pk.code_package`,
        [u.id, f.statut ?? null],
      );
      return this.droits.filtrer(tx, u, lignes, (l) => ({ role: l.mon_role, action: 'RFQ_CONSULTER', niveau: l.classification })); // décision de la base
    });
  }

  @Post('packages/:id/rfq')
  @DocCorps(NouvelleRfq)
  @ApiOperation({ summary: 'Préparer la RFQ du package (ING ou PM), au statut brouillon ; numéro attribué par la base : RFQ-<projet>-<package>' })
  creer(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Corps(NouvelleRfq) c: z.infer<typeof NouvelleRfq>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      void c;
      return tx.one(`INSERT INTO rfq (package_id, cree_par) VALUES ($1, 0) RETURNING rfq_id, numero_rfq, statut`, [packageId]);
    });
  }

  @Get('rfq/:id')
  @ApiOperation({ summary: 'RFQ : dossier, pièces, critères, invitations, contrôles avant publication' })
  fiche(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSULTER');
      return { ...(await this.detail(tx, rfqId)), mon_role: role };
    });
  }

  /**
   * US-31 · Lettre RFQ préremplie avec les données du package, à relire par l'ING et le PM avant publication.
   * Rien n'est inventé : chaque valeur absente est listée dans `manquants` et affichée comme telle. Les documents
   * passent par la sécurité au niveau des lignes de la base (v1.24) : un document au-dessus de l'habilitation
   * du lecteur n'apparaît pas. Lecture seule : rien n'est enregistré ; l'enregistrement en PDF se fait depuis le navigateur.
   */
  @Get('rfq/:id/lettre')
  @ApiOperation({ summary: 'Lettre RFQ préremplie (US-31) : données du package, valeurs absentes signalées, sans IA' })
  lettre(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSULTER');
      const d = await this.detail(tx, rfqId);
      const entete = await tx.one(
        `SELECT c.nom AS client,
                (SELECT trim(coalesce(x.prenom || ' ', '') || x.nom) FROM utilisateur x WHERE x.utilisateur_id = $2) AS emetteur
           FROM package pk JOIN projet p ON p.projet_id = pk.projet_id LEFT JOIN organisation c ON c.organisation_id = p.client_id
          WHERE pk.package_id = $1`,
        [d.rfq!.package_id, u.id],
      );
      const composants = await tx.query(
        `SELECT k.composant_id, k.reference, k.tag, k.designation, tc.libelle AS type_composant,
                COALESCE(json_agg(json_build_object('caracteristique', ca.libelle, 'operateur', e.operateur, 'valeur_texte', e.valeur_texte,
                  'valeur_min', e.valeur_min, 'valeur_max', e.valeur_max, 'unite', e.unite, 'critique', e.critique) ORDER BY ca.libelle)
                  FILTER (WHERE e.exigence_id IS NOT NULL), '[]') AS exigences
           FROM composant k LEFT JOIN type_composant tc ON tc.code = k.type_composant
           LEFT JOIN exigence e ON e.composant_id = k.composant_id AND e.actif
                               AND e.visible_fournisseur   -- v1.32 · ticket #109 : une exigence interne ne part jamais chez le fournisseur
           LEFT JOIN caracteristique ca ON ca.code = e.caracteristique
          WHERE k.package_id = $1 GROUP BY k.composant_id, tc.libelle ORDER BY COALESCE(k.tag, k.reference)`,
        [d.rfq!.package_id],
      );
      const manquants: string[] = [];
      if (!d.rfq!.date_limite) manquants.push('Date limite de réponse');
      if (!entete?.client) manquants.push('Client du projet');
      if (!composants.length) manquants.push('Composants du package');
      for (const k of composants) {
        if (!k.tag) manquants.push(`Tag client de ${k.reference}`);
        if (!k.exigences.length) manquants.push(`Exigences de ${k.tag ?? k.reference}`);
      }
      if (!d.pieces.some((p: any) => p.demandee && p.sens === 'DEMANDEE')) manquants.push('Pièces demandées au fournisseur');
      const actifs = d.dossier.filter((x: any) => x.remplacee_a_indice === null);
      if (!actifs.length) manquants.push('Pièces du dossier envoyé');
      return {
        // Ni critères ni poids : la lettre part chez le fournisseur, qui ne voit jamais la grille (E-08, E-127)
        // Champs choisis un par un : jamais toute la ligne de la RFQ, qui porte aussi des données internes (leçon du 17/11)
        rfq: (({ rfq_id, numero_rfq, indice_revision, statut, date_limite, package_id, code_package, package_nom, code_projet, projet_nom }) =>
          ({ rfq_id, numero_rfq, indice_revision, statut, date_limite, package_id, code_package, package_nom, code_projet, projet_nom }))(d.rfq!),
        entete, composants,
        pieces_demandees: d.pieces.filter((p: any) => p.demandee && p.sens === 'DEMANDEE'),
        dossier: actifs, manquants, genere_le: new Date().toISOString(),
      };
    });
  }

  private async detail(tx: Tx, rfqId: number) {
    const rfq = await tx.one(
      `SELECT r.*, (r.statut = 'PUBLIEE' AND now() > r.date_limite) AS date_limite_passee, pk.code_package, pk.nom AS package_nom, pk.statut AS statut_package,
              p.projet_id, p.code_projet, p.nom AS projet_nom, trim(coalesce(x.prenom || ' ', '') || x.nom) AS publiee_par_nom
         FROM rfq r JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id LEFT JOIN utilisateur x ON x.utilisateur_id = r.publiee_par
        WHERE r.rfq_id = $1`,
      [rfqId],
    );
    const pieces = await tx.query(
      `SELECT tp.type_piece, tp.libelle, tp.sens, pe.obligatoire, pe.formats_admis, pe.phase, (pe.rfq_id IS NOT NULL) AS demandee, pe.indice_rfq
         FROM type_piece tp LEFT JOIN piece_exigee pe ON pe.type_piece = tp.type_piece AND pe.rfq_id = $1 ORDER BY tp.sens DESC, tp.type_piece`,
      [rfqId],
    );
    const dossier = await tx.query(
      `SELECT rd.revision_id, rd.type_piece, rd.indice_rfq, rd.remplacee_a_indice, d.document_id, d.reference, d.titre, d.famille, rv.indice_revision, rv.statut_doc, rv.en_vigueur,
              (SELECT rv2.indice_revision FROM revision_document rv2 WHERE rv2.document_id = rv.document_id AND rv2.en_vigueur AND rv2.revision_id <> rv.revision_id) AS revision_plus_recente,
              f.type_mime, f.statut_antivirus, revision_validee(rv.revision_id) AS approuvee,
              (SELECT count(*) FROM validation v WHERE v.revision_id = rv.revision_id AND v.decision = 'APPROUVE') AS etapes_approuvees
         FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN document d ON d.document_id = rv.document_id JOIN fichier f ON f.fichier_id = rv.fichier_id
        WHERE rd.rfq_id = $1 ORDER BY rd.type_piece, rd.indice_rfq`,
      [rfqId],
    );
    const criteres = await tx.query(`SELECT critere_id, ordre, libelle, poids, eliminatoire, mode_notation FROM critere WHERE rfq_id = $1 ORDER BY ordre`, [rfqId]);
    const invitations = await tx.query(
      `SELECT i.invitation_id, i.fournisseur_id, o.nom AS fournisseur, i.email_invite, i.statut, i.invitee_le, i.utilisateur_id
         FROM invitation i JOIN organisation o ON o.organisation_id = i.fournisseur_id WHERE i.rfq_id = $1 ORDER BY o.nom`,
      [rfqId],
    );
    const panel = await tx.query(
      `SELECT pa.fournisseur_id, o.nom FROM panel pa JOIN organisation o ON o.organisation_id = pa.fournisseur_id WHERE pa.package_id = $1 ORDER BY o.nom`,
      [rfq!.package_id],
    );
    // Contrôles avant publication : mêmes règles que verifier_dossier_rfq (la base décide à la publication)
    const c = await tx.one(
      `SELECT
         (SELECT count(*) FROM piece_exigee pe JOIN type_piece tp USING (type_piece) WHERE pe.rfq_id = $1 AND pe.obligatoire AND tp.sens = 'ENVOYEE') AS envoyees_obligatoires,
         (SELECT count(*) FROM piece_exigee pe JOIN type_piece tp USING (type_piece) WHERE pe.rfq_id = $1 AND pe.obligatoire AND tp.sens = 'ENVOYEE'
             AND EXISTS (SELECT 1 FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
                          WHERE rd.rfq_id = $1 AND rd.type_piece = pe.type_piece AND rd.remplacee_a_indice IS NULL AND (pe.formats_admis IS NULL OR f.type_mime = ANY (pe.formats_admis)))) AS envoyees_fournies,
         (SELECT count(*) FROM piece_exigee pe JOIN type_piece tp USING (type_piece) WHERE pe.rfq_id = $1 AND tp.sens = 'DEMANDEE') AS demandees,
         (SELECT count(*) FROM composant k WHERE k.package_id = $2) AS composants,
         (SELECT count(*) FROM composant k WHERE k.package_id = $2 AND EXISTS (
             SELECT 1 FROM document_composant dc JOIN document d ON d.document_id = dc.document_id AND d.famille = 'DS'
               JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
              WHERE dc.composant_id = k.composant_id AND revision_validee(rv.revision_id))) AS composants_datasheet_validee,
         (SELECT count(*) FROM rfq_document rd WHERE rd.rfq_id = $1 AND rd.remplacee_a_indice IS NULL) AS pieces_dossier,
         (SELECT count(*) FROM rfq_document rd JOIN revision_document rv USING (revision_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
           WHERE rd.rfq_id = $1 AND rd.remplacee_a_indice IS NULL AND f.statut_antivirus = 'SAIN') AS pieces_saines,
         (SELECT COALESCE(sum(poids), 0) FROM critere WHERE rfq_id = $1) AS somme_poids,
         (SELECT count(*) FROM invitation WHERE rfq_id = $1) AS invitations`,
      [rfqId, rfq!.package_id],
    );
    // E-104 : indices publiés après la publication initiale (indice 0)
    const revisions = await tx.query(
      `SELECT rr.indice, rr.motif, rr.date_limite, rr.publiee_le, trim(coalesce(x.prenom || ' ', '') || x.nom) AS publiee_par_nom
         FROM rfq_revision rr JOIN utilisateur x ON x.utilisateur_id = rr.publiee_par WHERE rr.rfq_id = $1 ORDER BY rr.indice`,
      [rfqId],
    );
    return { rfq, pieces, dossier, criteres, invitations, panel, controles: c, revisions };
  }

  @Patch('rfq/:id')
  @DocCorps(ModifRfq)
  @ApiOperation({ summary: 'Modifier la date limite (ING ou PM)' })
  modifier(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(ModifRfq) c: z.infer<typeof ModifRfq>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      return tx.one(`UPDATE rfq SET date_limite = $2 WHERE rfq_id = $1 RETURNING rfq_id, date_limite`, [rfqId, c.date_limite ?? null]);
    });
  }

  @Put('rfq/:id/pieces/:type')
  @DocCorps(Piece)
  @ApiOperation({ summary: 'Ajouter ou modifier une pièce de la liste (envoyée ou demandée), avant publication ; phase OFFRE, ATTRIBUTION ou COMMANDE (E-100)' })
  piece(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Param('type') type: string, @Corps(Piece) c: z.infer<typeof Piece>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      return tx.one(
        `INSERT INTO piece_exigee (rfq_id, type_piece, obligatoire, formats_admis, phase, fixe_par) VALUES ($1, $2, $3, $4, $5, 0)
         ON CONFLICT (rfq_id, type_piece) DO UPDATE SET obligatoire = EXCLUDED.obligatoire, formats_admis = EXCLUDED.formats_admis, phase = EXCLUDED.phase
         RETURNING type_piece, obligatoire, formats_admis, phase`,
        [rfqId, type, c.obligatoire, c.formats_admis?.length ? c.formats_admis : null, c.phase],
      );
    });
  }

  @Delete('rfq/:id/pieces/:type')
  @ApiOperation({ summary: 'Retirer une pièce de la liste (avant publication)' })
  retirerPiece(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Param('type') type: string) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      return { retire: (await tx.query(`DELETE FROM piece_exigee WHERE rfq_id = $1 AND type_piece = $2 RETURNING 1`, [rfqId, type])).length === 1 };
    });
  }

  @Post('rfq/:id/dossier')
  @DocCorps(PieceDossier)
  @ApiOperation({ summary: 'Ajouter au dossier RFQ la révision en vigueur d’un document du projet' })
  ajouterDossier(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(PieceDossier) c: z.infer<typeof PieceDossier>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      return tx.one(`INSERT INTO rfq_document (rfq_id, revision_id, type_piece, ajoute_par) VALUES ($1, $2, $3, 0) RETURNING revision_id, type_piece`, [rfqId, c.revision_id, c.type_piece]);
    });
  }

  @Delete('rfq/:id/dossier/:revision')
  @ApiOperation({ summary: 'Retirer une pièce du dossier (avant publication)' })
  retirerDossier(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Param('revision', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      return { retire: (await tx.query(`DELETE FROM rfq_document WHERE rfq_id = $1 AND revision_id = $2 RETURNING 1`, [rfqId, revisionId])).length === 1 };
    });
  }

  @Put('rfq/:id/criteres')
  @DocCorps(Criteres)
  @ApiOperation({ summary: 'Enregistrer la grille de critères et leurs poids (ING ou PM), à tout moment ; un critère déjà noté ne se retire pas (base v1.25)' })
  criteres(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(Criteres) c: z.infer<typeof Criteres>) {
    const libelles = new Set(c.criteres.map((x) => x.libelle.toLowerCase()));
    if (libelles.size !== c.criteres.length) throw new BadRequestException('Deux critères ne peuvent pas avoir le même libellé.');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'POIDS_FIXER');
      // v1.25 : la grille n'est plus figée ; les critères gardés sont mis à jour (leurs notes restent attachées),
      // les retirés sont supprimés (la base refuse un critère déjà noté), les nouveaux ajoutés.
      const gardes = c.criteres.map((x) => x.critere_id).filter((x): x is number => !!x);
      await tx.query(`DELETE FROM critere WHERE rfq_id = $1 AND NOT (critere_id = ANY ($2::bigint[]))`, [rfqId, gardes]);
      // Ordres décalés d'abord : l'unicité (rfq, ordre) tient pendant le réordonnancement
      await tx.query(`UPDATE critere SET ordre = ordre + 1000 WHERE rfq_id = $1`, [rfqId]);
      for (const [i, x] of c.criteres.entries()) {
        const maj = x.critere_id
          ? await tx.one(
              `UPDATE critere SET ordre = $3, libelle = $4, poids = $5, eliminatoire = $6, mode_notation = $7
                WHERE rfq_id = $1 AND critere_id = $2 RETURNING critere_id`,
              [rfqId, x.critere_id, i + 1, x.libelle, x.poids, x.eliminatoire, x.mode_notation],
            )
          : null;
        if (x.critere_id && !maj) throw new BadRequestException(`Critère ${x.critere_id} inconnu sur cette RFQ.`);
        if (!x.critere_id) {
          await tx.query(
            `INSERT INTO critere (rfq_id, ordre, libelle, poids, eliminatoire, mode_notation, fixe_par) VALUES ($1, $2, $3, $4, $5, $6, 0)`,
            [rfqId, i + 1, x.libelle, x.poids, x.eliminatoire, x.mode_notation],
          );
        }
      }
      const s = await tx.one(`SELECT sum(poids) AS somme FROM critere WHERE rfq_id = $1`, [rfqId]);
      return { nb: c.criteres.length, somme_poids: s!.somme, complete: Number(s!.somme) === 1 };
    });
  }

  @Post('rfq/:id/invitations')
  @DocCorps(Invitation)
  @ApiOperation({
    summary: 'Inviter un contact d’un fournisseur du panel (ING ou PM) : compte fournisseur créé s’il n’existe pas (sans ADM)',
    description: 'Le compte fournisseur est créé actif, avec double facteur exigé par l’annuaire fournisseurs (Entra External ID). Aucune notification n’est envoyée par ce serveur : service de messagerie non configuré.',
  })
  inviter(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(Invitation) c: z.infer<typeof Invitation>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPTE_FOU_INVITER');
      let compte = await tx.one(`SELECT utilisateur_id, organisation_id, role_defaut, actif FROM utilisateur WHERE lower(email) = $1`, [c.email]);
      if (compte && (compte.role_defaut !== 'FOU' || compte.organisation_id !== c.fournisseur_id)) {
        throw new ForbiddenException('Cette adresse appartient déjà à un compte d’une autre organisation.');
      }
      if (compte && !compte.actif) {
        throw new ForbiddenException({ message: 'Le compte de ce contact est désactivé. Vous pouvez demander sa réactivation à l’administrateur.', code: 'COMPTE_DESACTIVE' });
      }
      compte ??= await tx.one(
        `INSERT INTO utilisateur (organisation_id, email, nom, prenom, role_defaut, mfa_active) VALUES ($1, $2, $3, $4, 'FOU', true) RETURNING utilisateur_id`,
        [c.fournisseur_id, c.email, c.nom, c.prenom ?? null],
      );
      const inv = await tx.one(
        `INSERT INTO invitation (rfq_id, fournisseur_id, email_invite, utilisateur_id, invitee_par) VALUES ($1, $2, $3, $4, 0)
         RETURNING invitation_id, statut`,
        [rfqId, c.fournisseur_id, c.email, compte!.utilisateur_id],
      );
      return { ...inv, notification: 'non envoyée : service de messagerie non configuré (transmettre le lien du portail fournisseur)' };
    });
  }

  @Post('rfq/:id/demandes-reactivation')
  @DocCorps(DemandeReactivation)
  @ApiOperation({
    summary: 'Demander à l’ADM de réactiver un contact fournisseur désactivé (ING ou PM du projet, v1.22)',
    description: 'La base crée une alerte pour chaque ADM actif, sans doublon tant qu’elle n’est pas lue. La réactivation reste à l’ADM, avec un motif.',
  })
  demanderReactivation(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(DemandeReactivation) c: z.infer<typeof DemandeReactivation>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPTE_FOU_INVITER');
      const compte = await tx.one(`SELECT utilisateur_id FROM utilisateur WHERE lower(email) = $1 AND role_defaut = 'FOU' AND organisation_id = $2`, [c.email, c.fournisseur_id]);
      if (!compte) throw new NotFoundException('Aucun compte de ce fournisseur avec cette adresse.');
      const r = await tx.one(`SELECT demander_reactivation($1, $2) AS n`, [compte.utilisateur_id, rfqId]);
      return { administrateurs_prevenus: Number(r!.n) };
    });
  }

  @Post('rfq/:id/publication')
  @DocCorps(Publication)
  @ApiOperation({ summary: 'Publier la RFQ (ING ou PM) : la base refuse si le dossier est incomplet, non approuvé ou non sain ; package « en consultation »' })
  publier(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(Publication) c: z.infer<typeof Publication>) {
    if (new Date(c.date_limite).getTime() <= Date.now()) throw new BadRequestException('La date limite doit être dans le futur.');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      const r = await tx.one(`UPDATE rfq SET statut = 'PUBLIEE', date_limite = $2 WHERE rfq_id = $1 RETURNING rfq_id, statut, date_limite, publiee_le`, [rfqId, c.date_limite]);
      if (c.message_annonce) {
        await tx.query(`INSERT INTO message (rfq_id, canal, auteur_id, contenu) VALUES ($1, 'GENERAL', 0, $2)`, [rfqId, c.message_annonce]);
      }
      return r;
    });
  }

  // ------------------------------------------------------------------ Révision d'une RFQ publiée (E-104)
  @Post('rfq/:id/revision')
  @ApiOperation({ summary: 'Ouvrir une révision de la RFQ publiée (ING ou PM, E-104) : ajouter ou remplacer des pièces, ajouter une pièce demandée ; rien n’est retiré' })
  ouvrirRevision(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      return tx.one(`UPDATE rfq SET revision_en_cours = true WHERE rfq_id = $1 RETURNING rfq_id, indice_revision, revision_en_cours`, [rfqId]);
    });
  }

  @Post('rfq/:id/dossier/:revision/remplacement')
  @ApiOperation({ summary: 'Remplacer une pièce du dossier par la révision en vigueur du même document (révision de RFQ ouverte, E-104)' })
  remplacerPiece(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Param('revision', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_CONSTITUER');
      const r = await tx.one(`SELECT remplacer_piece_rfq($1, $2) AS nouvelle`, [rfqId, revisionId]);
      return { remplacee: revisionId, nouvelle_revision_id: r!.nouvelle };
    });
  }

  @Post('rfq/:id/revision/publication')
  @DocCorps(PublicationRevision)
  @ApiOperation({ summary: 'Publier la révision (ING ou PM, E-104) : mêmes contrôles qu’une publication, motif montré aux fournisseurs, date limite au moins égale à l’actuelle, message à tous dans le canal général' })
  publierRevision(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(PublicationRevision) c: z.infer<typeof PublicationRevision>) {
    if (new Date(c.date_limite).getTime() <= Date.now()) throw new BadRequestException('La nouvelle date limite doit être dans le futur.');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      const r = await tx.one(`SELECT publier_revision_rfq($1, $2, $3) AS indice`, [rfqId, c.motif, c.date_limite]);
      return { rfq_id: rfqId, indice_revision: r!.indice };
    });
  }

  @Delete('rfq/:id/revision')
  @ApiOperation({ summary: 'Abandonner la révision non publiée (ING ou PM, E-104) : ses ajouts sont retirés, ses remplacements annulés' })
  abandonnerRevision(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      await tx.query(`SELECT abandonner_revision_rfq($1)`, [rfqId]);
      return { rfq_id: rfqId, revision_abandonnee: true };
    });
  }

  @Post('rfq/:id/annulation')
  @ApiOperation({ summary: 'Annuler la RFQ (ING ou PM) : dossier figé' })
  annuler(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      return tx.one(`UPDATE rfq SET statut = 'ANNULEE' WHERE rfq_id = $1 RETURNING rfq_id, statut`, [rfqId]);
    });
  }

  // v1.20 · Un brouillon annulé (jamais envoyé aux fournisseurs) se reprend : un package n'a qu'une RFQ (D-17)
  @Post('rfq/:id/reprise')
  @ApiOperation({ summary: 'Reprendre une RFQ annulée qui n’a jamais été publiée (ING ou PM) : elle redevient un brouillon' })
  reprendre(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'RFQ_PUBLIER');
      const r = await tx.one(`UPDATE rfq SET statut = 'BROUILLON' WHERE rfq_id = $1 AND statut = 'ANNULEE' RETURNING rfq_id, statut`, [rfqId]);
      if (!r) throw new NotFoundException('RFQ introuvable ou non annulée.');
      return r;
    });
  }
}
