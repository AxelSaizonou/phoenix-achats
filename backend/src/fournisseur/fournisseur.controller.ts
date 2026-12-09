import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { Televersement } from '../common/televersement';
import { Corps, DocCorps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { DbService, Tx } from '../db/db.service';
import { FichierRecu, FichiersService } from '../fichiers/fichiers.service';
import { Citations, DOC_CITATIONS, envoyerMessage, lireFil, marquerLu } from '../interne/messages.controller';
import { LimiteDebit } from '../common/limite-debit';
import { Idempotent } from '../common/idempotence';
import { DepotLignesPrix, LIGNES_DE_VERSION, deposerLignesPrix } from '../common/lignes-prix';

const NouvelleVersion = z.object({ est_finale: z.preprocess((v) => v === true || v === 'true', z.boolean()).default(false) });
const NouvellePiece = z.object({ type_piece: z.string().trim().min(1) });
const FiltreFil = z.object({ canal: z.enum(['GENERAL', 'PRIVE']) });
// Lot C (amélioration 13 du 20/11) : pièces obligatoires de la phase « offre » absentes de la dernière version. Seulement les
// pièces demandées dans le dossier publié : jamais la complétude interne d’Orvaine (écarts techniques, E-08).
const PIECES_MANQUANTES = `(CASE WHEN o.offre_id IS NULL THEN NULL ELSE (SELECT count(*) FROM v_piece_exigee_publiee pe JOIN type_piece tp USING (type_piece)
    WHERE pe.rfq_id = r.rfq_id AND tp.sens = 'DEMANDEE' AND pe.type_piece <> 'OFFRE' AND pe.obligatoire AND COALESCE(pe.phase, 'OFFRE') = 'OFFRE'
      AND NOT EXISTS (SELECT 1 FROM piece_offre po WHERE po.version_id = derniere_version(o.offre_id) AND po.type_piece = pe.type_piece)) END)`;

/** Accusé de dépôt (lot C) : ce que la base a enregistré, rien de plus (nom, taille, empreinte, date, consultation). */
async function accuseDepot(tx: Tx, fichierId: number, rfqId: number) {
  return tx.one(
    `SELECT f.nom_origine, f.taille_octets, f.empreinte_sha256, f.depose_le, f.statut_antivirus, r.numero_rfq
       FROM fichier f, rfq r WHERE f.fichier_id = $1 AND r.rfq_id = $2`,
    [fichierId, rfqId],
  );
}

const LectureFil = z.object({ canal: z.enum(['GENERAL', 'PRIVE']) });
const Message = z.object({ contenu: texte(1, 8000), citations: Citations });
// E-97 : référence générée par la base si le fournisseur n'en donne pas (sa propre référence reste acceptée)
const DocumentFinal = z.object({ reference: texte(2, 120).optional(), titre: texte(2, 300), famille: z.string().trim().min(1), indice_revision: texte(1, 10), commentaire: texteOpt(1000) });
const Revision = z.object({ indice_revision: texte(1, 10), commentaire: texteOpt(1000) });
// Base v1.31 · N49 option A, E-158 : commentaires du fournisseur sur une pièce qu'il voit déjà ; la base impose la visibilité
const CommentaireFournisseur = z.object({ revision_id: id, page: z.coerce.number().int().positive().optional(), section: texteOpt(200), texte: texte(1, 4000) });
const ReponseFournisseur = z.object({ texte: texte(1, 4000) });
// N61 (Axel, 27/11) : révision corrigée de son document final, déposée depuis un fil de commentaire
const RevisionCorrigeeFou = z.object({ indice_revision: texte(1, 10), commentaire: texteOpt(800) });
/** Commentaires du fournisseur sur un document (sous-requête) : la base ne lui laisse lire que les siens (sécurité au niveau
 *  des lignes) ; le filtre sur la visibilité et l'organisation est répété ici, au cas où l'API tournerait sous un autre rôle. */
const NB_COMMENTAIRES = (doc: string, fou: string) =>
  `(SELECT count(*) FROM v_commentaires_document vc WHERE vc.document_id = ${doc} AND vc.visibilite = 'FOURNISSEUR' AND vc.fournisseur_id = ${fou})`;
/** Nom montré au fournisseur : ses collègues par leur nom, Orvaine sous son nom d'entreprise (jamais le nom d'un employé). */
const AUTEUR_VU = (alias: string, fou: string) =>
  `CASE WHEN ${alias}.organisation_id = ${fou} THEN trim(coalesce(${alias}.prenom || ' ', '') || ${alias}.nom) ELSE 'Orvaine Industrie' END`;

/**
 * Portail fournisseur (E-08, R-DEV-05). Un fournisseur ne voit que les consultations où son compte
 * est invité, son offre, son canal privé, le canal général (lecture), sa commande et ses documents
 * finaux : jamais les offres concurrentes, la grille, les notes, ni le canal interne.
 */
@ApiTags('Fournisseur · Portail')
@ApiBearerAuth()
@Controller('fournisseur')
export class FournisseurController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly fichiers: FichiersService) {}

  /** Invitation activée du compte sur une RFQ publiée ; contrôle de la matrice au niveau du projet. */
  private async acces(tx: Tx, u: Utilisateur, rfqId: number, action: string, exigerActivee = true) {
    const i = await tx.one(
      `SELECT i.invitation_id, i.statut, i.fournisseur_id, r.statut AS statut_rfq, r.date_limite, r.package_id, pk.projet_id, p.classification
         FROM invitation i JOIN rfq r USING (rfq_id) JOIN package pk ON pk.package_id = r.package_id JOIN projet p ON p.projet_id = pk.projet_id
        WHERE i.rfq_id = $1 AND i.utilisateur_id = $2 ORDER BY (i.statut = 'ACTIVEE') DESC LIMIT 1`,
      [rfqId, u.id],
    );
    if (!i || i.statut_rfq === 'BROUILLON') throw new NotFoundException('Consultation introuvable.');
    if (i.fournisseur_id !== u.organisationId) throw new ForbiddenException('Accès refusé.');
    if (exigerActivee && i.statut !== 'ACTIVEE') throw new ForbiddenException('Invitation non activée : activez d’abord votre accès à cette consultation.');
    if (!(await this.droits.autorises(tx, u, [{ role: 'FOU', action, niveau: i.classification }]))[0]) throw new ForbiddenException('Accès refusé : niveau de confidentialité du projet non couvert.');
    return i;
  }

  private async offreDe(tx: Tx, u: Utilisateur, rfqId: number) {
    return tx.one(`SELECT offre_id, statut FROM offre WHERE rfq_id = $1 AND fournisseur_id = $2`, [rfqId, u.organisationId]);
  }

  @Get('consultations')
  @ApiOperation({ summary: 'Consultations publiées auxquelles le compte est invité, avec l’état de son offre' })
  consultations(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => {
      const lignes = await tx.query(
        `SELECT i.invitation_id, i.statut AS statut_invitation, r.rfq_id, r.numero_rfq, r.statut AS statut_rfq, r.date_limite, (now() > r.date_limite) AS date_limite_passee,
                pk.nom AS package_nom, pk.code_package, 'Orvaine Industrie' AS acheteur,
                (SELECT count(*) FROM v_dossier_rfq_publie rd WHERE rd.rfq_id = r.rfq_id) AS nb_pieces,
                o.offre_id, CASE WHEN o.statut = 'NON_RETENUE' AND r.statut <> 'ATTRIBUEE' THEN 'DEPOSEE' ELSE o.statut END AS statut_offre,
                (SELECT max(numero) FROM version_offre v WHERE v.offre_id = o.offre_id) AS derniere_version,
                (SELECT count(*) FROM message m WHERE m.offre_id = o.offre_id AND m.canal = 'PRIVE') AS nb_messages_prives,
                CASE WHEN o.offre_id IS NULL THEN 0 ELSE messages_non_lus(r.rfq_id, 'PRIVE', o.offre_id) END AS non_lus_prive,
                messages_non_lus(r.rfq_id, 'GENERAL', NULL) AS non_lus_general,
                (SELECT c.commande_id FROM commande c WHERE c.offre_id = o.offre_id) AS commande_id,
                ${PIECES_MANQUANTES} AS nb_pieces_manquantes
           FROM invitation i JOIN rfq r USING (rfq_id) JOIN package pk ON pk.package_id = r.package_id
           LEFT JOIN offre o ON o.rfq_id = r.rfq_id AND o.fournisseur_id = i.fournisseur_id
          WHERE i.utilisateur_id = $1 AND r.statut <> 'BROUILLON' AND i.statut <> 'DECLINEE'
          ORDER BY r.date_limite`,
        [u.id],
      );
      const org = await tx.one(`SELECT nom FROM organisation WHERE organisation_id = $1`, [u.organisationId]);
      return { organisation: org?.nom, consultations: lignes };
    });
  }

  @Get('invitations/:id')
  @ApiOperation({ summary: 'Invitation du compte (écran d’activation)' })
  invitation(@Moi() u: Utilisateur, @Param('id', Id) invitationId: number) {
    return this.db.tx(u.id, async (tx) => {
      const i = await tx.one(
        `SELECT i.invitation_id, i.statut, r.rfq_id, r.numero_rfq, r.statut AS statut_rfq, r.date_limite, pk.nom AS package_nom, pk.code_package, o.nom AS organisation
           FROM invitation i JOIN rfq r USING (rfq_id) JOIN package pk ON pk.package_id = r.package_id JOIN organisation o ON o.organisation_id = i.fournisseur_id
          WHERE i.invitation_id = $1 AND i.utilisateur_id = $2`,
        [invitationId, u.id],
      );
      if (!i || i.statut_rfq === 'BROUILLON') throw new NotFoundException('Invitation introuvable.');
      const m = await tx.one(`SELECT mfa_active FROM utilisateur WHERE utilisateur_id = $1`, [u.id]);
      return { ...i, mfa_active: m?.mfa_active };
    });
  }

  @LimiteDebit('activation')
  @Post('invitations/:id/activation')
  @ApiOperation({ summary: 'Activer l’invitation (compte invité lui-même) : accès au dossier et dépôt d’offre' })
  activer(@Moi() u: Utilisateur, @Param('id', Id) invitationId: number) {
    return this.changerInvitation(u, invitationId, 'ACTIVEE');
  }

  @LimiteDebit('activation')
  @Post('invitations/:id/declin')
  @ApiOperation({ summary: 'Décliner l’invitation' })
  decliner(@Moi() u: Utilisateur, @Param('id', Id) invitationId: number) {
    return this.changerInvitation(u, invitationId, 'DECLINEE');
  }

  private changerInvitation(u: Utilisateur, invitationId: number, statut: string) {
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(
        `UPDATE invitation SET statut = $3 WHERE invitation_id = $1 AND utilisateur_id = $2
            AND (SELECT statut FROM rfq WHERE rfq_id = invitation.rfq_id) <> 'BROUILLON' RETURNING invitation_id, statut, rfq_id`,
        [invitationId, u.id, statut],
      );
      if (!r) throw new NotFoundException('Invitation introuvable.');
      return r;
    });
  }

  @Get('consultations/:id')
  @ApiOperation({ summary: 'Dossier de consultation, pièces demandées, offre du fournisseur (versions, pièces, pièces manquantes)' })
  consultation(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const acces = await this.acces(tx, u, rfqId, 'RFQ_CONSULTER');
      const rfq = await tx.one(
        `SELECT r.rfq_id, r.numero_rfq, r.indice_revision, r.statut, r.date_limite, (now() > r.date_limite) AS date_limite_passee, pk.nom AS package_nom, pk.code_package
           FROM rfq r JOIN package pk USING (package_id) WHERE r.rfq_id = $1`,
        [rfqId],
      );
      const dossier = await tx.query(
        `SELECT rd.revision_id, rd.type_piece, tp.libelle, d.document_id, d.reference, d.titre, rv.indice_revision, f.nom_origine, f.type_mime, f.statut_antivirus,
                ${NB_COMMENTAIRES('d.document_id', '$2')} AS nb_commentaires
           FROM v_dossier_rfq_publie rd JOIN type_piece tp USING (type_piece) JOIN revision_document rv USING (revision_id)
           JOIN document d ON d.document_id = rv.document_id JOIN fichier f ON f.fichier_id = rv.fichier_id
          WHERE rd.rfq_id = $1 ORDER BY tp.libelle`,
        [rfqId, u.organisationId],
      );
      const demandees = await tx.query(
        `SELECT pe.type_piece, tp.libelle, pe.obligatoire, pe.formats_admis, pe.phase FROM v_piece_exigee_publiee pe JOIN type_piece tp USING (type_piece)
          WHERE pe.rfq_id = $1 AND tp.sens = 'DEMANDEE'
          ORDER BY CASE pe.phase WHEN 'OFFRE' THEN 1 WHEN 'ATTRIBUTION' THEN 2 ELSE 3 END, pe.obligatoire DESC, tp.libelle`,
        [rfqId],
      );
      const offre = await this.offreDe(tx, u, rfqId);
      let versions: any[] = [];
      if (offre) {
        versions = await tx.query(
          `SELECT v.version_id, v.numero, v.est_finale, v.deposee_le, v.indice_rfq, f.fichier_id, f.nom_origine, f.statut_antivirus, f.motif_rejet,
                  f.empreinte_sha256, f.taille_octets,
                  COALESCE((SELECT json_agg(json_build_object('fichier_id', pf.fichier_id, 'type_piece', po.type_piece, 'nom', pf.nom_origine, 'statut_antivirus', pf.statut_antivirus, 'motif_rejet', pf.motif_rejet,
                                                              'empreinte_sha256', pf.empreinte_sha256, 'taille_octets', pf.taille_octets, 'depose_le', pf.depose_le))
                              FROM piece_offre po JOIN fichier pf ON pf.fichier_id = po.fichier_id WHERE po.version_id = v.version_id), '[]') AS pieces,
                  -- v1.33 · ticket #109 : prix détaillé de la version, total calculé par la base (lignes cloisonnées par fournisseur)
                  ${LIGNES_DE_VERSION('v.version_id', '$2')} AS lignes,
                  (SELECT t.total FROM v_total_offre t WHERE t.version_id = v.version_id) AS total_lignes
             FROM version_offre v JOIN fichier f USING (fichier_id) WHERE v.offre_id = $1 ORDER BY v.numero DESC`,
          [offre.offre_id, rfqId],
        );
      }
      // Statut « non retenue » montré seulement après l'attribution (libellés, alignement maquette partie 4)
      const statut = offre && offre.statut === 'NON_RETENUE' && rfq!.statut !== 'ATTRIBUEE' ? 'DEPOSEE' : offre?.statut;
      // E-104 : révisions publiées de la RFQ (motif, date limite), sans le nom de l'auteur interne
      const revisions = await tx.query(`SELECT indice, motif, date_limite, publiee_le FROM rfq_revision WHERE rfq_id = $1 ORDER BY indice`, [rfqId]);
      // v1.33 · composants à chiffrer : ce que la lettre RFQ donne déjà (référence, tag, désignation), par la vue de la base
      const composants = await tx.query(
        `SELECT composant_id, reference, tag, designation FROM v_composant_a_chiffrer WHERE rfq_id = $1 ORDER BY COALESCE(tag, reference)`,
        [rfqId],
      );
      const devises = await tx.query(`SELECT code, libelle FROM devise WHERE actif ORDER BY code`);
      return { rfq, invitation: { statut: acces.statut }, dossier, demandees, offre: offre ? { ...offre, statut } : null, versions, revisions, composants, devises };
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('consultations/:id/versions')
  @Televersement({ est_finale: { type: 'boolean', description: 'version finale (offre en négociation uniquement)' } })
  @ApiOperation({ summary: 'Déposer l’offre (PDF principal) ou une nouvelle version ; l’offre est créée au premier dépôt' })
  deposerVersion(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(NouvelleVersion) c: z.infer<typeof NouvelleVersion>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      await this.acces(tx, u, rfqId, 'OFFRE_DEPOSER');
      let offre = await this.offreDe(tx, u, rfqId);
      offre ??= await tx.one(`INSERT INTO offre (rfq_id, fournisseur_id, cree_par) VALUES ($1, $2, 0) RETURNING offre_id, statut`, [rfqId, u.organisationId]);
      const fic = await this.fichiers.deposer(tx, f, 'chemin_offre($1, prochain_numero_version($1), $2, $3)', [offre!.offre_id]);
      const v = await tx.one(
        `INSERT INTO version_offre (offre_id, numero, fichier_id, est_finale, deposee_par) VALUES ($1, 0, $2, $3, 0) RETURNING version_id, numero, est_finale`,
        [offre!.offre_id, fic.fichier_id, c.est_finale],
      );
      return { ...v, accuse: await accuseDepot(tx, fic.fichier_id, rfqId) };
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('versions/:id/pieces')
  @Televersement({ type_piece: { type: 'string', obligatoire: true } })
  @ApiOperation({ summary: 'Ajouter une pièce demandée (datasheet remplie, ITP annoté…) à la dernière version de l’offre' })
  deposerPiece(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(NouvellePiece) c: z.infer<typeof NouvellePiece>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const v = await this.maVersion(tx, u, versionId);
      await this.acces(tx, u, v.rfq_id, 'OFFRE_DEPOSER');
      const fic = await this.fichiers.deposer(tx, f, 'chemin_offre($1, $2, $3, $4)', [v.offre_id, v.numero]);
      const p = await tx.one(`INSERT INTO piece_offre (version_id, fichier_id, type_piece, deposee_par) VALUES ($1, $2, $3, 0) RETURNING version_id, fichier_id, type_piece`, [
        versionId,
        fic.fichier_id,
        c.type_piece,
      ]);
      return { ...p, numero: v.numero, accuse: await accuseDepot(tx, fic.fichier_id, v.rfq_id) };
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('versions/:id/lignes')
  @ApiOperation({ summary: 'Prix détaillé par ligne de la dernière version (une fois par version) ; total calculé par la base' })
  deposerLignes(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(DepotLignesPrix) c: DepotLignesPrix) {
    return this.db.tx(u.id, async (tx) => {
      const v = await this.maVersion(tx, u, versionId);
      await this.acces(tx, u, v.rfq_id, 'OFFRE_DEPOSER');
      return { numero: v.numero, total: await deposerLignesPrix(tx, versionId, c) };
    });
  }

  private async maVersion(tx: Tx, u: Utilisateur, versionId: number) {
    const v = await tx.one(
      `SELECT v.version_id, v.offre_id, v.numero, v.fichier_id, o.rfq_id FROM version_offre v JOIN offre o USING (offre_id) WHERE v.version_id = $1 AND o.fournisseur_id = $2`,
      [versionId, u.organisationId],
    );
    if (!v) throw new NotFoundException('Version introuvable.');
    return v;
  }

  // ------------------------------------------------------------------ Échanges
  @Get('consultations/:id/messages')
  @DocFiltres(FiltreFil)
  @ApiOperation({ summary: 'Canal général (lecture) ou canal privé du fournisseur' })
  messages(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Filtres(FiltreFil) f: z.infer<typeof FiltreFil>) {
    return this.db.tx(u.id, async (tx) => {
      await this.acces(tx, u, rfqId, f.canal === 'PRIVE' ? 'MSG_PRIVE' : 'RFQ_CONSULTER');
      // v1.30 · non_lus : messages d’Orvaine pas encore lus par ce compte (le portail marque ensuite le fil lu)
      const nonLus = async (canal: string, offre: number | null) => Number((await tx.one(`SELECT messages_non_lus($1, $2, $3) AS n`, [rfqId, canal, offre]))!.n);
      if (f.canal === 'GENERAL') return { messages: await lireFil(tx, rfqId, 'GENERAL', null), ecriture: false, non_lus: await nonLus('GENERAL', null) };
      const offre = await this.offreDe(tx, u, rfqId);
      if (!offre) return { messages: [], ecriture: false, non_lus: 0, info: 'Le canal privé s’ouvre avec le dépôt de votre offre.' };
      return { messages: await lireFil(tx, rfqId, 'PRIVE', offre.offre_id), ecriture: true, offre_id: offre.offre_id, non_lus: await nonLus('PRIVE', offre.offre_id) };
    });
  }

  @Post('consultations/:id/messages/lecture')
  @ApiOperation({ summary: 'Marquer le canal général ou son canal privé comme lu jusqu’au dernier message (base v1.30)' })
  lireFil(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(LectureFil) c: z.infer<typeof LectureFil>) {
    return this.db.tx(u.id, async (tx) => {
      await this.acces(tx, u, rfqId, c.canal === 'PRIVE' ? 'MSG_PRIVE' : 'RFQ_CONSULTER');
      if (c.canal === 'GENERAL') return marquerLu(tx, rfqId, 'GENERAL', null);
      const offre = await this.offreDe(tx, u, rfqId);
      if (!offre) return { marques_lus: 0 };
      return marquerLu(tx, rfqId, 'PRIVE', offre.offre_id);
    });
  }

  @Get('consultations/:id/citables')
  @ApiOperation({ summary: 'Pièces du dossier de consultation publié que le fournisseur peut citer dans son canal privé (base v1.27, E-154)' })
  citables(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      await this.acces(tx, u, rfqId, 'MSG_PRIVE');
      // La base ne propose au fournisseur que le dossier publié ; on ne renvoie que ce qu'il voit déjà dans le dossier
      return tx.query(`SELECT revision_id, reference, titre, indice_revision, nom_origine, type_mime, statut_antivirus FROM revisions_citables($1, 'PRIVE')`, [rfqId]);
    });
  }

  @LimiteDebit('message')
  @Idempotent()
  @Post('consultations/:id/messages')
  @Televersement({ contenu: { type: 'string', obligatoire: true }, citations: DOC_CITATIONS }, false)
  @ApiOperation({ summary: 'Écrire dans son canal privé (pièce jointe et pièces du dossier citées facultatives) ; le canal général est en lecture seule' })
  ecrire(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(Message) c: z.infer<typeof Message>, @UploadedFile() f?: FichierRecu) {
    return this.db.tx(u.id, async (tx) => {
      await this.acces(tx, u, rfqId, 'MSG_PRIVE');
      const offre = await this.offreDe(tx, u, rfqId);
      if (!offre) throw new BadRequestException('Déposez d’abord votre offre : le canal privé est rattaché à l’offre.');
      return envoyerMessage(tx, this.fichiers, rfqId, 'PRIVE', offre.offre_id, c.contenu, f, c.citations);
    });
  }

  // ------------------------------------------------------------------ Commande et documents finaux
  @Get('commandes')
  @ApiOperation({ summary: 'Commandes reçues par l’organisation sur les consultations du compte, avec les documents finaux déposés' })
  commandes(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => {
      const cmds = await tx.query(
        `SELECT c.commande_id, c.numero_commande, c.montant, c.devise, c.date_commande, c.fichier_id, r.rfq_id, r.numero_rfq, pk.nom AS package_nom, p.classification
           FROM commande c JOIN offre o USING (offre_id) JOIN rfq r ON r.rfq_id = o.rfq_id JOIN package pk ON pk.package_id = r.package_id JOIN projet p ON p.projet_id = pk.projet_id
          WHERE o.fournisseur_id = $2 AND EXISTS (SELECT 1 FROM invitation i WHERE i.rfq_id = r.rfq_id AND i.utilisateur_id = $1 AND i.statut = 'ACTIVEE')
          ORDER BY c.date_commande DESC`,
        [u.id, u.organisationId],
      );
      for (const c of cmds) {
        c.documents = await tx.query(
          `SELECT d.document_id, d.reference, d.titre, d.famille, fd.libelle AS famille_libelle, d.statut_validation, d.motif_refus, rv.revision_id, rv.indice_revision, f.statut_antivirus, f.motif_rejet,
                  ${NB_COMMENTAIRES('d.document_id', '$2')} AS nb_commentaires
             FROM document d JOIN famille_document fd ON fd.code = d.famille LEFT JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
             LEFT JOIN fichier f ON f.fichier_id = rv.fichier_id WHERE d.commande_id = $1 ORDER BY d.reference`,
          [c.commande_id, u.organisationId],
        );
      }
      return this.droits.filtrer(tx, u, cmds, (c) => ({ role: 'FOU', action: 'COMMANDE_LIRE', niveau: c.classification })); // décision de la base
    });
  }

  private async maCommande(tx: Tx, u: Utilisateur, commandeId: number) {
    const c = await tx.one(
      `SELECT c.commande_id, c.offre_id, c.fichier_id, o.rfq_id, pk.projet_id, pk.package_id FROM commande c JOIN offre o USING (offre_id)
         JOIN rfq r ON r.rfq_id = o.rfq_id JOIN package pk ON pk.package_id = r.package_id WHERE c.commande_id = $1 AND o.fournisseur_id = $2`,
      [commandeId, u.organisationId],
    );
    if (!c) throw new NotFoundException('Commande introuvable.');
    await this.acces(tx, u, c.rfq_id, 'COMMANDE_LIRE');
    return c;
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('commandes/:id/documents')
  @Televersement({ reference: { type: 'string', description: 'facultative : générée par la base si absente (E-97)' }, titre: { type: 'string', obligatoire: true }, famille: { type: 'string', obligatoire: true }, indice_revision: { type: 'string', obligatoire: true }, commentaire: { type: 'string' } })
  @ApiOperation({ summary: 'Déposer un document final (manuel O&M, certificats, plans…) : « à vérifier » par l’ingénieur Orvaine' })
  documentFinal(@Moi() u: Utilisateur, @Param('id', Id) commandeId: number, @Corps(DocumentFinal) c: z.infer<typeof DocumentFinal>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const cmd = await this.maCommande(tx, u, commandeId);
      await this.acces(tx, u, cmd.rfq_id, 'DOC_FINAL_DEPOSER');
      const d = await tx.one(
        `INSERT INTO document (projet_id, package_id, reference, titre, famille, classification, origine, commande_id, cree_par)
         VALUES ($1, $2, $3, $4, $5, 'CONFIDENTIAL', 'FOURNISSEUR', $6, 0) RETURNING document_id`,
        [cmd.projet_id, cmd.package_id, c.reference ?? null, c.titre, c.famille, commandeId],
      );
      return { document_id: d!.document_id, ...(await this.revision(tx, d!.document_id, c, f)) };
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('documents/:id/revisions')
  @Televersement({ indice_revision: { type: 'string', obligatoire: true }, commentaire: { type: 'string' } })
  @ApiOperation({ summary: 'Nouvelle révision d’un document final (par exemple après un refus)' })
  revisionFinale(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(Revision) c: z.infer<typeof Revision>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const d = await tx.one(`SELECT document_id, commande_id FROM document WHERE document_id = $1 AND origine = 'FOURNISSEUR'`, [documentId]);
      if (!d) throw new NotFoundException('Document introuvable.');
      const cmd = await this.maCommande(tx, u, d.commande_id);
      await this.acces(tx, u, cmd.rfq_id, 'DOC_FINAL_DEPOSER');
      return this.revision(tx, documentId, c, f);
    });
  }

  private async revision(tx: Tx, documentId: number, c: { indice_revision: string; commentaire?: string }, f: FichierRecu) {
    const fic = await this.fichiers.deposer(tx, f, 'chemin_revision($1, $2, $3, $4)', [documentId, c.indice_revision]);
    return tx.one(
      `INSERT INTO revision_document (document_id, indice_revision, statut_doc, fichier_id, commentaire, deposee_par) VALUES ($1, $2, 'FIN', $3, $4, 0)
       RETURNING revision_id, indice_revision`,
      [documentId, c.indice_revision, fic.fichier_id, c.commentaire ?? null],
    );
  }

  // ------------------------------------------------------------------ Commentaires sur les documents (base v1.31, N49, E-158)
  /**
   * Document que le fournisseur voit dans son portail : une révision au moins du dossier publié d'une consultation où son
   * compte est invité, ou de son document final de commande (règle de la base revision_vue_par_fournisseur). Sinon 404 :
   * le document n'existe pas pour lui. Renvoie la consultation, pour le contrôle de la matrice des droits.
   */
  private async monDocument(tx: Tx, u: Utilisateur, documentId: number) {
    const d = await tx.one(
      `SELECT COALESCE(
                (SELECT rd.rfq_id FROM v_dossier_rfq_publie rd JOIN revision_document rv USING (revision_id)
                  WHERE rv.document_id = $1 AND revision_vue_par_fournisseur(rv.revision_id, $3)
                    AND rd.rfq_id IN (SELECT rfq_id FROM invitation WHERE utilisateur_id = $2 AND statut = 'ACTIVEE') ORDER BY rd.rfq_id LIMIT 1),
                (SELECT o.rfq_id FROM document dc JOIN commande c ON c.commande_id = dc.commande_id JOIN offre o ON o.offre_id = c.offre_id
                  WHERE dc.document_id = $1 AND dc.origine = 'FOURNISSEUR' AND o.fournisseur_id = $3
                    AND EXISTS (SELECT 1 FROM revision_document rv WHERE rv.document_id = $1 AND revision_vue_par_fournisseur(rv.revision_id, $3)))
              ) AS rfq_id`,
      [documentId, u.id, u.organisationId],
    );
    if (!d?.rfq_id) throw new NotFoundException('Document introuvable.');
    await this.acces(tx, u, d.rfq_id, 'DOCUMENT_LIRE');
    return d;
  }

  @Get('documents/:id/commentaires')
  @ApiOperation({ summary: 'Commentaires du fournisseur sur un document de son portail, avec leurs réponses ; ni les commentaires internes d’Orvaine, ni ceux d’un autre fournisseur' })
  commentaires(@Moi() u: Utilisateur, @Param('id', Id) documentId: number) {
    return this.db.tx(u.id, async (tx) => {
      await this.monDocument(tx, u, documentId);
      // Champs choisis un à un : ni nom d'employé, ni révision en vigueur interne, ni motif de clôture, ni suite de la correction
      const commentaires = await tx.query(
        `SELECT v.commentaire_id, v.revision_id, v.indice_commente, v.page, v.section, v.texte, v.statut, v.ouvert_le,
                ${AUTEUR_VU('o', '$2')} AS ouvert_par_nom, (o.organisation_id = $2) AS ouvert_par_vous,
                COALESCE((SELECT json_agg(json_build_object('reponse_id', r.reponse_id, 'texte', r.texte, 'auteur', ${AUTEUR_VU('ra', '$2')},
                                                            'de_vous', ra.organisation_id = $2, 'envoye_le', r.envoye_le) ORDER BY r.envoye_le, r.reponse_id)
                            FROM reponse_commentaire r LEFT JOIN utilisateur ra ON ra.utilisateur_id = r.auteur_id
                           WHERE r.commentaire_id = v.commentaire_id), '[]') AS reponses
           FROM v_commentaires_document v LEFT JOIN utilisateur o ON o.utilisateur_id = v.ouvert_par
          WHERE v.document_id = $1 AND v.visibilite = 'FOURNISSEUR' AND v.fournisseur_id = $2
          ORDER BY v.ouvert_le DESC, v.commentaire_id DESC`,
        [documentId, u.organisationId],
      );
      // Révisions du document qu'il peut commenter : celles qu'il voit, et seulement elles
      const revisions = await tx.query(
        `SELECT rv.revision_id, rv.indice_revision FROM revision_document rv
          WHERE rv.document_id = $1 AND revision_vue_par_fournisseur(rv.revision_id, $2) ORDER BY rv.revision_id DESC`,
        [documentId, u.organisationId],
      );
      return { commentaires, revisions };
    });
  }

  @LimiteDebit('message')
  @Idempotent()
  @Post('documents/:id/commentaires')
  @DocCorps(CommentaireFournisseur)
  @ApiOperation({ summary: 'Ouvrir un commentaire sur une révision qu’il voit (pièce du dossier de sa consultation, document de sa commande) ; lu par Orvaine et lui seul' })
  commenter(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(CommentaireFournisseur) c: z.infer<typeof CommentaireFournisseur>) {
    return this.db.tx(u.id, async (tx) => {
      await this.monDocument(tx, u, documentId);
      const rv = await tx.one(`SELECT 1 AS ok FROM revision_document WHERE revision_id = $1 AND document_id = $2`, [c.revision_id, documentId]);
      if (!rv) throw new BadRequestException('Cette révision n’appartient pas au document.');
      // La base impose la visibilité FOURNISSEUR et l'organisation du compte, et refuse une révision qu'il ne voit pas
      return tx.one(
        `INSERT INTO commentaire_document (revision_id, page, section, texte, ouvert_par) VALUES ($1, $2, $3, $4, 0)
         RETURNING commentaire_id, statut, ouvert_le`,
        [c.revision_id, c.page ?? null, c.section ?? null, c.texte],
      );
    });
  }

  @LimiteDebit('message')
  @Idempotent()
  @Post('commentaires/:id/reponses')
  @DocCorps(ReponseFournisseur)
  @ApiOperation({ summary: 'Répondre dans un de ses fils de commentaires ; la correction, la validation et la clôture restent à Orvaine' })
  repondreCommentaire(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(ReponseFournisseur) c: z.infer<typeof ReponseFournisseur>) {
    return this.db.tx(u.id, async (tx) => {
      const com = await tx.one(
        `SELECT document_id FROM commentaire_document WHERE commentaire_id = $1 AND visibilite = 'FOURNISSEUR' AND fournisseur_id = $2`,
        [commentaireId, u.organisationId],
      );
      if (!com) throw new NotFoundException('Commentaire introuvable.');
      await this.monDocument(tx, u, com.document_id);
      return tx.one(
        `INSERT INTO reponse_commentaire (commentaire_id, projet_id, texte, auteur_id) VALUES ($1, 0, $2, 0) RETURNING reponse_id, envoye_le`,
        [commentaireId, c.texte],
      );
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('commentaires/:id/revision-corrigee')
  @Televersement({ indice_revision: { type: 'string', obligatoire: true }, commentaire: { type: 'string', description: 'complément à la note « Corrige le commentaire n° … »' } })
  @ApiOperation({ summary: 'Déposer, depuis un fil de commentaire, la révision corrigée de son document final : la note de la révision cite le commentaire, une réponse le signale à Orvaine, qui déclare et valide la correction' })
  revisionCorrigee(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(RevisionCorrigeeFou) c: z.infer<typeof RevisionCorrigeeFou>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const com = await tx.one(
        `SELECT c.commentaire_id, c.statut, d.document_id, d.commande_id FROM commentaire_document c JOIN document d USING (document_id)
          WHERE c.commentaire_id = $1 AND c.visibilite = 'FOURNISSEUR' AND c.fournisseur_id = $2`,
        [commentaireId, u.organisationId],
      );
      if (!com) throw new NotFoundException('Commentaire introuvable.');
      // Seulement sur ses propres documents finaux : les pièces du dossier RFQ appartiennent à Orvaine
      if (!com.commande_id) throw new ForbiddenException('Révision réservée à vos documents finaux : les pièces du dossier appartiennent à Orvaine.');
      if (!['OUVERT', 'REPONDU'].includes(com.statut)) throw new ConflictException('Commentaire déjà traité ou clos par Orvaine.');
      const cmd = await this.maCommande(tx, u, com.commande_id);
      await this.acces(tx, u, cmd.rfq_id, 'DOC_FINAL_DEPOSER');
      const note = `Corrige le commentaire n° ${commentaireId}${c.commentaire ? ` : ${c.commentaire}` : ''}`;
      const rv = await this.revision(tx, com.document_id, { indice_revision: c.indice_revision, commentaire: note }, f);
      // La réponse arrive dans « Mes tâches » de l'ING et du PM ; la déclaration « corrigé » reste à Orvaine (règle de la base)
      await tx.query(`INSERT INTO reponse_commentaire (commentaire_id, projet_id, texte, auteur_id) VALUES ($1, 0, $2, 0)`,
        [commentaireId, `Révision ${rv!.indice_revision} déposée pour corriger ce commentaire${c.commentaire ? ` : ${c.commentaire}` : ''}. À confirmer par Orvaine.`]);
      return { ...rv, note };
    });
  }

  @Get('referentiels')
  @ApiOperation({ summary: 'Listes utiles au fournisseur : familles de documents et types de pièces' })
  referentiels(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => ({
      famille_document: await tx.query(`SELECT code, libelle FROM famille_document WHERE actif ORDER BY libelle`),
      type_piece: await tx.query(`SELECT type_piece AS code, libelle, sens FROM type_piece WHERE sens = 'DEMANDEE' ORDER BY libelle`),
    }));
  }

  // ------------------------------------------------------------------ Téléchargements (droits, antivirus, journal)
  @Get('dossier/:revision/fichier')
  @ApiOperation({ summary: 'Pièce du dossier de consultation' })
  fichierDossier(@Moi() u: Utilisateur, @Param('revision', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const rd = await tx.query(
        `SELECT rd.rfq_id, rv.fichier_id FROM v_dossier_rfq_publie rd JOIN revision_document rv USING (revision_id)
          WHERE rd.revision_id = $1 AND rd.rfq_id IN (SELECT rfq_id FROM invitation WHERE utilisateur_id = $2 AND statut = 'ACTIVEE')`,
        [revisionId, u.id],
      );
      if (!rd.length) throw new NotFoundException('Pièce introuvable.');
      const a = await this.acces(tx, u, rd[0].rfq_id, 'DOCUMENT_LIRE');
      return this.fichiers.lien(tx, rd[0].fichier_id, 'revision_document', revisionId, a.projet_id);
    });
  }

  @Get('versions/:id/fichier')
  @ApiOperation({ summary: 'PDF principal d’une version de son offre' })
  fichierVersion(@Moi() u: Utilisateur, @Param('id', Id) versionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const v = await this.maVersion(tx, u, versionId);
      const a = await this.acces(tx, u, v.rfq_id, 'OFFRE_LIRE');
      return this.fichiers.lien(tx, v.fichier_id, 'version_offre', versionId, a.projet_id);
    });
  }

  @Get('pieces-offre/:fichier/fichier')
  @ApiOperation({ summary: 'Pièce de son offre' })
  fichierPiece(@Moi() u: Utilisateur, @Param('fichier', Id) fichierId: number) {
    return this.db.tx(u.id, async (tx) => {
      const p = await tx.one(`SELECT version_id FROM piece_offre WHERE fichier_id = $1`, [fichierId]);
      if (!p) throw new NotFoundException('Pièce introuvable.');
      const v = await this.maVersion(tx, u, p.version_id);
      const a = await this.acces(tx, u, v.rfq_id, 'OFFRE_LIRE');
      return this.fichiers.lien(tx, fichierId, 'piece_offre', fichierId, a.projet_id);
    });
  }

  @Get('commandes/:id/fichier')
  @ApiOperation({ summary: 'Bon de commande' })
  fichierCommande(@Moi() u: Utilisateur, @Param('id', Id) commandeId: number) {
    return this.db.tx(u.id, async (tx) => {
      const c = await this.maCommande(tx, u, commandeId);
      return this.fichiers.lien(tx, c.fichier_id, 'commande', commandeId, c.projet_id);
    });
  }

  @Get('revisions/:id/fichier')
  @ApiOperation({ summary: 'Révision d’un de ses documents finaux' })
  fichierRevision(@Moi() u: Utilisateur, @Param('id', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(
        `SELECT rv.fichier_id, d.commande_id FROM revision_document rv JOIN document d USING (document_id) WHERE rv.revision_id = $1 AND d.origine = 'FOURNISSEUR'`,
        [revisionId],
      );
      if (!r) throw new NotFoundException('Révision introuvable.');
      const c = await this.maCommande(tx, u, r.commande_id);
      return this.fichiers.lien(tx, r.fichier_id, 'revision_document', revisionId, c.projet_id);
    });
  }

  @Get('pieces-jointes/:fichier/fichier')
  @ApiOperation({ summary: 'Pièce jointe d’un message de son canal privé ou du canal général' })
  fichierPieceJointe(@Moi() u: Utilisateur, @Param('fichier', Id) fichierId: number) {
    return this.db.tx(u.id, async (tx) => {
      const m = await tx.one(`SELECT m.message_id, m.rfq_id, m.canal, m.offre_id FROM piece_jointe pj JOIN message m USING (message_id) WHERE pj.fichier_id = $1`, [fichierId]);
      if (!m || m.canal === 'INTERNE') throw new NotFoundException('Pièce jointe introuvable.');
      const a = await this.acces(tx, u, m.rfq_id, 'RFQ_CONSULTER');
      if (m.canal === 'PRIVE') {
        const offre = await this.offreDe(tx, u, m.rfq_id);
        if (!offre || offre.offre_id !== m.offre_id) throw new NotFoundException('Pièce jointe introuvable.');
      }
      return this.fichiers.lien(tx, fichierId, 'piece_jointe', m.message_id, a.projet_id);
    });
  }
}
