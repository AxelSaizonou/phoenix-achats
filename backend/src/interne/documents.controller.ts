import { ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService, RANG } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Televersement } from '../common/televersement';
import { classification, Corps, DocCorps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { DbService, Tx } from '../db/db.service';
import { FichierRecu, FichiersService } from '../fichiers/fichiers.service';
import { LimiteDebit } from '../common/limite-debit';
import { Idempotent } from '../common/idempotence';

const listeIds = z.preprocess(
  (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(',') : []),
  z.array(z.coerce.number().int().positive()),
);
// E-97, E-125 (v1.23) : la référence (BMI-2026-001-MOT-01-007-DS, famille en fin) est toujours attribuée par la base.
// Une référence envoyée est l'ancienne référence du document : gardée en référence externe HISTORIQUE.
// La référence d'un client ou d'un EPC s'ajoute aussi en « référence externe ».
const NouveauDocument = z.object({
  reference: texte(2, 120).optional(),
  titre: texte(2, 300),
  famille: z.string().trim().min(1),
  classification: classification.default('CONFIDENTIAL'),
  origine: z.enum(['INTERNE', 'CLIENT', 'EPC']).default('INTERNE'),
  package_id: id.optional(),
  indice_revision: texte(1, 10),
  statut_doc: z.string().trim().min(1).default('IFE'),
  commentaire: texteOpt(1000),
  composant_ids: listeIds.default([]),
});
const NouvelleRevision = z.object({ indice_revision: texte(1, 10), statut_doc: z.string().trim().min(1).default('IFE'), commentaire: texteOpt(1000) });
// Décision d'Axel du 27/11 : déposer la révision corrigée depuis un commentaire, et déclarer en même temps ce commentaire
// (et d'autres commentaires ouverts du même document) corrigés par elle ; la note de la révision les cite.
const RevisionCorrigee = z.object({
  indice_revision: texte(1, 10),
  statut_doc: z.string().trim().min(1).default('IFE'),
  commentaire: texteOpt(800),
  autres_commentaires: listeIds.default([]),
});
const ModifDocument = z.object({ titre: texte(2, 300).optional(), classification: classification.optional() });
const Validation = z
  .object({ etape: z.enum(['AUTEUR', 'VERIFICATION', 'APPROBATION']), decision: z.enum(['APPROUVE', 'REFUSE']).default('APPROUVE'), commentaire: texteOpt(1000) })
  .refine((v) => v.decision === 'APPROUVE' || !!v.commentaire, { message: 'commentaire obligatoire en cas de refus', path: ['commentaire'] });
const Lien = z.object({ composant_id: id });
const Reference = z.object({ valeur: texte(1, 200), type_reference: z.enum(['CLIENT', 'EPC', 'FOURNISSEUR', 'HISTORIQUE']), organisation_id: id.optional() });
const Verification = z
  .object({ decision: z.enum(['VALIDE', 'REFUSE']), motif: texteOpt(1000) })
  .refine((v) => v.decision === 'VALIDE' || !!v.motif, { message: 'motif obligatoire pour refuser', path: ['motif'] });
const FiltreDocs = z.object({ package: id.optional(), famille: z.string().optional(), origine: z.enum(['INTERNE', 'CLIENT', 'EPC', 'FOURNISSEUR']).optional() });

@ApiTags('Interne · Documents')
@ApiBearerAuth()
@Controller('interne')
export class DocumentsController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly fichiers: FichiersService) {}

  @Get('projets/:id/documents')
  @DocFiltres(FiltreDocs)
  @ApiOperation({ summary: 'Documents du projet visibles du compte (niveau de classification couvert ; SAV : validés seulement)' })
  liste(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Filtres(FiltreDocs) f: z.infer<typeof FiltreDocs>) {
    return this.db.tx(u.id, async (tx) => {
      const role = await this.droits.exigerProjet(tx, u, projetId, 'DOCUMENT_LIRE', 'PUBLIC');
      const niveaux = await this.niveauxLisibles(tx, u, role);
      return tx.query(
        `SELECT d.document_id, d.reference, d.titre, d.famille, fd.libelle AS famille_libelle, d.classification, d.origine, d.statut_validation,
                d.package_id, pk.code_package, d.commande_id, rv.revision_id, rv.indice_revision, rv.statut_doc, f.statut_antivirus, f.motif_rejet,
                (SELECT count(*) FROM validation v WHERE v.revision_id = rv.revision_id AND v.decision = 'APPROUVE') AS etapes_approuvees,
                EXISTS (SELECT 1 FROM validation v WHERE v.revision_id = rv.revision_id AND v.decision = 'REFUSE') AS revision_refusee,
                (SELECT count(*) FROM document_composant dc WHERE dc.document_id = d.document_id) AS nb_composants,
                (SELECT o.nom FROM commande c JOIN offre x ON x.offre_id = c.offre_id JOIN organisation o ON o.organisation_id = x.fournisseur_id WHERE c.commande_id = d.commande_id) AS fournisseur
           FROM document d JOIN famille_document fd ON fd.code = d.famille
           LEFT JOIN package pk ON pk.package_id = d.package_id
           LEFT JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
           LEFT JOIN fichier f ON f.fichier_id = rv.fichier_id
          WHERE d.projet_id = $1 AND d.classification = ANY ($2) AND ($3::bigint IS NULL OR d.package_id = $3)
            AND ($4::text IS NULL OR d.famille = $4) AND ($5::text IS NULL OR d.origine = $5) AND ($6 OR d.statut_validation = 'VALIDE')
          ORDER BY d.reference`,
        [projetId, niveaux, f.package ?? null, f.famille ?? null, f.origine ?? null, role !== 'SAV'],
      );
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('projets/:id/documents')
  @Televersement({
    reference: { type: 'string', description: 'facultative : ancienne référence, gardée en référence externe historique ; la référence Phoenix est attribuée par la base (E-125)' }, titre: { type: 'string', obligatoire: true }, famille: { type: 'string', obligatoire: true },
    classification: { type: 'string' }, origine: { type: 'string' }, package_id: { type: 'integer' }, indice_revision: { type: 'string', obligatoire: true },
    statut_doc: { type: 'string' }, commentaire: { type: 'string' }, composant_ids: { type: 'string', description: 'identifiants séparés par des virgules' },
  })
  @ApiOperation({ summary: 'Déposer un document et sa première révision (ING ou PM) ; fichier rangé à l’adresse calculée par la base, en quarantaine' })
  deposer(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(NouveauDocument) c: z.infer<typeof NouveauDocument>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'DOCUMENT_DEPOSER', c.classification);
      const d = await tx.one(
        `INSERT INTO document (projet_id, package_id, reference, titre, famille, classification, origine, cree_par)
         VALUES ($1, $2, NULL, $3, $4, $5, $6, 0) RETURNING document_id, reference`,
        [projetId, c.package_id ?? null, c.titre, c.famille, c.classification, c.origine],
      );
      if (c.reference) {
        await tx.query(
          `INSERT INTO reference_externe (document_id, projet_id, valeur, type_reference, cree_par) VALUES ($1, $2, $3, 'HISTORIQUE', 0)`,
          [d!.document_id, projetId, c.reference],
        );
      }
      const rv = await this.ajouterRevision(tx, d!.document_id, c, f);
      for (const k of c.composant_ids) {
        await tx.query(`INSERT INTO document_composant (document_id, composant_id, projet_id, lie_par) VALUES ($1, $2, $3, 0)`, [d!.document_id, k, projetId]);
      }
      return { document_id: d!.document_id, reference: d!.reference, ...rv };
    });
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Document : révisions conservées, validations (cartouche), composants liés, références externes' })
  fiche(@Moi() u: Utilisateur, @Param('id', Id) documentId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_LIRE', ctx.classification);
      if (role === 'SAV' && ctx.statut_validation !== 'VALIDE') throw new ForbiddenException('Accès refusé : le SAV ne voit que les documents validés.');
      const document = await tx.one(
        `SELECT d.*, fd.libelle AS famille_libelle, p.code_projet, p.nom AS projet_nom, p.statut AS statut_projet, pk.code_package, pk.nom AS package_nom, trim(coalesce(x.prenom || ' ', '') || x.nom) AS cree_par_nom,
                trim(coalesce(vx.prenom || ' ', '') || vx.nom) AS valide_par_nom, cmd.numero_commande, org.nom AS fournisseur,
                responsable_technique_de(d.projet_id) AS responsable_technique_id,
                (SELECT trim(coalesce(rt.prenom || ' ', '') || rt.nom) FROM utilisateur rt WHERE rt.utilisateur_id = responsable_technique_de(d.projet_id)) AS responsable_technique_nom
           FROM document d JOIN famille_document fd ON fd.code = d.famille JOIN projet p USING (projet_id)
           LEFT JOIN package pk ON pk.package_id = d.package_id JOIN utilisateur x ON x.utilisateur_id = d.cree_par
           LEFT JOIN utilisateur vx ON vx.utilisateur_id = d.valide_par LEFT JOIN commande cmd ON cmd.commande_id = d.commande_id
           LEFT JOIN offre o ON o.offre_id = cmd.offre_id LEFT JOIN organisation org ON org.organisation_id = o.fournisseur_id
          WHERE d.document_id = $1`,
        [documentId],
      );
      const revisions = await tx.query(
        `SELECT rv.revision_id, rv.indice_revision, rv.statut_doc, sd.libelle AS statut_doc_libelle, rv.en_vigueur, rv.commentaire, rv.deposee_le,
                trim(coalesce(x.prenom || ' ', '') || x.nom) AS deposee_par_nom, f.fichier_id, f.nom_origine, f.type_mime, f.taille_octets,
                f.empreinte_sha256, f.chemin_stockage, f.statut_antivirus, f.motif_rejet, f.analyse_le, f.moteur_antivirus,
                revision_validee(rv.revision_id) AS approuvee,
                COALESCE((SELECT json_agg(json_build_object('etape', v.etape, 'decision', v.decision, 'commentaire', v.commentaire, 'le', v.le,
                                                            'utilisateur_id', v.utilisateur_id, 'par', trim(coalesce(vu.prenom || ' ', '') || vu.nom)) ORDER BY v.le)
                            FROM validation v JOIN utilisateur vu ON vu.utilisateur_id = v.utilisateur_id WHERE v.revision_id = rv.revision_id), '[]') AS validations
           FROM revision_document rv JOIN fichier f USING (fichier_id) JOIN utilisateur x ON x.utilisateur_id = rv.deposee_par
           JOIN statut_documentaire sd ON sd.code = rv.statut_doc
          WHERE rv.document_id = $1 ORDER BY rv.deposee_le DESC`,
        [documentId],
      );
      const composants = await tx.query(
        `SELECT k.composant_id, k.reference, k.tag, k.designation FROM document_composant dc JOIN composant k USING (composant_id)
          WHERE dc.document_id = $1 ORDER BY COALESCE(k.tag, k.reference)`,
        [documentId],
      );
      const references = await tx.query(
        `SELECT r.ref_id, r.valeur, r.type_reference, o.nom AS organisation FROM reference_externe r LEFT JOIN organisation o USING (organisation_id)
          WHERE r.document_id = $1 ORDER BY r.type_reference, r.valeur`,
        [documentId],
      );
      // E-182 : session d'édition en ligne ouverte (bandeau « en cours de modification par… »), null sinon
      const session_edition = await tx.one(`${SESSION_EDITION_SQL} WHERE s.document_id = $1 AND s.statut = 'OUVERTE'`, [documentId]);
      if (role === 'SAV') await tx.query(`SELECT journaliser_lecture('CONSULTATION', 'document', $1, $2)`, [String(documentId), ctx.projet_id]);
      return { document, mon_role: role, revisions, composants, references, session_edition: session_edition ?? null };
    });
  }

  @Patch('documents/:id')
  @DocCorps(ModifDocument)
  @ApiOperation({ summary: 'Modifier le titre ou la classification (la référence, la famille et le rattachement sont figés)' })
  modifier(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(ModifDocument) c: z.infer<typeof ModifDocument>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      // Étape 3 (R5) : le rôle doit couvrir le niveau ACTUEL et le NOUVEAU niveau. Contrôler seulement le
      // nouveau laisserait une personne habilitée CONFIDENTIAL déclasser un document SECRET, puis le lire.
      const niveaux = [ctx.classification, c.classification ?? ctx.classification];
      const plusHaut = niveaux.reduce((a, b) => ((RANG[b] ?? 99) > (RANG[a] ?? 99) ? b : a));
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_DEPOSER', plusHaut);
      return tx.one(
        `UPDATE document SET titre = COALESCE($2, titre), classification = COALESCE($3, classification) WHERE document_id = $1
         RETURNING document_id, titre, classification`,
        [documentId, c.titre ?? null, c.classification ?? null],
      );
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('documents/:id/revisions')
  @Televersement({ indice_revision: { type: 'string', obligatoire: true }, statut_doc: { type: 'string' }, commentaire: { type: 'string' } })
  @ApiOperation({ summary: 'Nouvelle révision (devient la révision en vigueur ; les précédentes sont conservées)' })
  nouvelleRevision(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(NouvelleRevision) c: z.infer<typeof NouvelleRevision>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, ctx.origine === 'FOURNISSEUR' ? 'DOC_FINAL_DEPOSER' : 'DOCUMENT_DEPOSER', ctx.classification);
      return this.ajouterRevision(tx, documentId, c, f);
    });
  }

  @LimiteDebit('depot')
  @Idempotent()
  @Post('commentaires/:id/revision-corrigee')
  @Televersement({
    indice_revision: { type: 'string', obligatoire: true }, statut_doc: { type: 'string' }, commentaire: { type: 'string', description: 'complément à la note « Corrige le commentaire n° … »' },
    autres_commentaires: { type: 'string', description: 'autres commentaires ouverts du même document corrigés par cette révision, identifiants séparés par des virgules' },
  })
  @ApiOperation({ summary: 'Déposer la révision corrigée depuis un commentaire (ING ou PM) : la révision, sa note et la déclaration « corrigé » du commentaire, et des autres cochés, d’un seul bloc ; la validation par une autre personne reste à faire' })
  revisionCorrigee(@Moi() u: Utilisateur, @Param('id', Id) commentaireId: number, @Corps(RevisionCorrigee) c: z.infer<typeof RevisionCorrigee>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const com = await contexte(tx, 'commentaire', commentaireId);
      const ctx = await contexte(tx, 'document', com.document_id);
      // Un document final appartient au fournisseur : c'est lui qui en dépose les révisions (portail fournisseur)
      if (ctx.origine === 'FOURNISSEUR') throw new ConflictException('Document du fournisseur : il en dépose lui-même la révision ; déclarez ensuite la correction.');
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_DEPOSER', ctx.classification);
      if (role !== 'ING' && role !== 'PM') throw new ForbiddenException('Accès refusé : la correction d’un commentaire est déclarée par l’ING ou le PM.');
      const ids = [commentaireId, ...c.autres_commentaires.filter((x) => x !== commentaireId)];
      // Seulement des commentaires ouverts ou répondus du même document (lus sous les droits du compte)
      const ok = await tx.query(
        `SELECT commentaire_id FROM commentaire_document WHERE commentaire_id = ANY($1::bigint[]) AND document_id = $2 AND statut IN ('OUVERT','REPONDU')`,
        [ids, com.document_id],
      );
      if (ok.length !== ids.length) throw new ConflictException('Correction : seulement des commentaires ouverts ou répondus de ce document.');
      const note = `Corrige ${ids.length > 1 ? 'les commentaires' : 'le commentaire'} n° ${ids.join(', ')}${c.commentaire ? ` : ${c.commentaire}` : ''}`;
      const rv = await this.ajouterRevision(tx, com.document_id, { ...c, commentaire: note }, f);
      // La base vérifie chaque déclaration (révision postérieure du même document, rôle) et note qui l'a faite
      for (const x of ids) {
        await tx.query(`UPDATE commentaire_document SET statut = 'CORRIGE', revision_correction_id = $2 WHERE commentaire_id = $1`, [x, rv.revision_id]);
      }
      return { ...rv, commentaires_corriges: ids, note };
    });
  }

  @Post('revisions/:id/validations')
  @DocCorps(Validation)
  @ApiOperation({ summary: 'Étape de validation : auteur (ING ou PM), vérification (responsable technique du projet), approbation (PM) — trois personnes distinctes, dans l’ordre. decision REFUSE = demande de modification (commentaire obligatoire, nouvelle révision exigée)' })
  valider(@Moi() u: Utilisateur, @Param('id', Id) revisionId: number, @Corps(Validation) c: z.infer<typeof Validation>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'revision', revisionId);
      // Une datasheet (famille DS) se valide avec le droit dédié (Droits v1.1, Cyber 7, US-29)
      await this.droits.exigerProjet(tx, u, ctx.projet_id, ctx.famille === 'DS' ? 'DATASHEET_VALIDER' : 'DOCUMENT_DEPOSER', ctx.classification);
      return tx.one(
        `INSERT INTO validation (revision_id, etape, decision, commentaire, utilisateur_id) VALUES ($1, $2, $3, $4, 0)
         RETURNING validation_id, etape, decision, le`,
        [revisionId, c.etape, c.decision, c.commentaire ?? null],
      );
    });
  }

  @Post('documents/:id/composants')
  @DocCorps(Lien)
  @ApiOperation({ summary: 'Lier le document à un composant du même projet' })
  lier(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(Lien) c: z.infer<typeof Lien>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_DEPOSER', ctx.classification);
      return tx.one(
        `INSERT INTO document_composant (document_id, composant_id, projet_id, lie_par) VALUES ($1, $2, $3, 0) RETURNING document_id, composant_id`,
        [documentId, c.composant_id, ctx.projet_id],
      );
    });
  }

  @Post('documents/:id/references')
  @DocCorps(Reference)
  @ApiOperation({ summary: 'Ajouter une référence externe (client, EPC, fournisseur, historique) au document' })
  reference(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(Reference) c: z.infer<typeof Reference>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_DEPOSER', ctx.classification);
      return tx.one(
        `INSERT INTO reference_externe (document_id, projet_id, valeur, type_reference, organisation_id, cree_par)
         VALUES ($1, $2, $3, $4, $5, 0) RETURNING ref_id, valeur, type_reference`,
        [documentId, ctx.projet_id, c.valeur, c.type_reference, c.organisation_id ?? null],
      );
    });
  }

  @Post('documents/:id/verification')
  @DocCorps(Verification)
  @ApiOperation({ summary: 'Vérifier un document final du fournisseur (ING) : validé, ou refusé avec motif envoyé dans son canal privé' })
  verifier(@Moi() u: Utilisateur, @Param('id', Id) documentId: number, @Corps(Verification) c: z.infer<typeof Verification>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'document', documentId);
      if (ctx.origine !== 'FOURNISSEUR') throw new ForbiddenException('Seuls les documents finaux des fournisseurs se vérifient ici.');
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOC_FINAL_VALIDER', ctx.classification);
      const d = await tx.one(
        `UPDATE document SET statut_validation = $2, motif_refus = $3 WHERE document_id = $1
         RETURNING document_id, reference, statut_validation, motif_refus, valide_le`,
        [documentId, c.decision, c.decision === 'REFUSE' ? c.motif : null],
      );
      if (c.decision === 'REFUSE') {
        const o = await tx.one(`SELECT o.offre_id, o.rfq_id FROM commande cmd JOIN offre o USING (offre_id) WHERE cmd.commande_id = $1`, [ctx.commande_id]);
        await tx.query(`INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu) VALUES ($1, $2, 'PRIVE', 0, $3)`, [
          o!.rfq_id,
          o!.offre_id,
          `Document final ${d!.reference} refusé : ${c.motif}. Merci de déposer une nouvelle révision.`,
        ]);
      }
      return d;
    });
  }

  // ------------------------------------------------------------------ Téléchargement (R-DEV-17)
  @Get('revisions/:id/fichier')
  @ApiOperation({ summary: 'Lien temporaire (5 min) vers le fichier d’une révision : droits, statut antivirus, journal TELECHARGEMENT' })
  fichierRevision(@Moi() u: Utilisateur, @Param('id', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'revision', revisionId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DOCUMENT_LIRE', ctx.classification);
      if (role === 'SAV' && ctx.statut_validation !== 'VALIDE') throw new ForbiddenException('Accès refusé : le SAV ne télécharge que les documents validés.');
      return this.fichiers.lien(tx, ctx.fichier_id, 'revision_document', revisionId, ctx.projet_id);
    });
  }

  @Get('projets/:projet/documents/:reference/revisions/:indice/fichier')
  @ApiOperation({ summary: 'R-DEV-17 : fichier d’un document par sa référence et son indice (ou « en-vigueur »)' })
  fichierParReference(@Moi() u: Utilisateur, @Param('projet', Id) projetId: number, @Param('reference') reference: string, @Param('indice') indice: string) {
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(
        `SELECT revision_id FROM v_revision_fichier WHERE projet_id = $1 AND reference = $2 AND (CASE WHEN $3 = 'en-vigueur' THEN en_vigueur ELSE indice_revision = $3 END)`,
        [projetId, reference, indice],
      );
      if (!r) throw new NotFoundException('Référence ou indice de révision inconnu.');
      return this.fichierRevision(u, r.revision_id);
    });
  }

  // ------------------------------------------------------------------ Outils
  // v1.24 · R-DEV-06 : niveaux lisibles décidés par la base (plafond du rôle et habilitation) ; la base masque aussi les lignes
  private async niveauxLisibles(tx: Tx, u: Utilisateur, role: string): Promise<string[]> {
    const niveaux = ['PUBLIC', 'RESTRICTED', 'CONFIDENTIAL', 'SECRET'];
    const ok = await this.droits.autorises(tx, u, niveaux.map((niveau) => ({ role, action: 'DOCUMENT_LIRE', niveau })));
    return niveaux.filter((_, i) => ok[i]);
  }

  private ajouterRevision(tx: Tx, documentId: number, c: { indice_revision: string; statut_doc: string; commentaire?: string }, f: FichierRecu) {
    return deposerRevision(this.fichiers, tx, documentId, c, f);
  }
}

/** Session d'édition en ligne lue sous les droits du compte (E-182) ; compléter par WHERE … */
export const SESSION_EDITION_SQL = `
  SELECT s.session_id, s.document_id, s.revision_source_id, rs.indice_revision AS indice_source, s.editeur, s.statut,
         s.reference_externe, s.ouverte_par, trim(coalesce(o.prenom || ' ', '') || o.nom) AS ouverte_par_nom, s.ouverte_le,
         s.fermee_par, trim(coalesce(x.prenom || ' ', '') || x.nom) AS fermee_par_nom, s.fermee_le, s.motif_abandon,
         s.revision_creee_id, rc.indice_revision AS indice_cree
    FROM session_edition s JOIN utilisateur o ON o.utilisateur_id = s.ouverte_par
    JOIN revision_document rs ON rs.revision_id = s.revision_source_id
    LEFT JOIN utilisateur x ON x.utilisateur_id = s.fermee_par
    LEFT JOIN revision_document rc ON rc.revision_id = s.revision_creee_id`;

/** Dépôt d'une révision (empreinte, quarantaine, antivirus) : commun au dépôt direct et au figement d'une session (E-182). */
export async function deposerRevision(
  fichiers: FichiersService,
  tx: Tx,
  documentId: number,
  c: { indice_revision: string; statut_doc: string; commentaire?: string },
  f: FichierRecu,
) {
  const fic = await fichiers.deposer(tx, f, 'chemin_revision($1, $2, $3, $4)', [documentId, c.indice_revision]);
  const rv = await tx.one(
    `INSERT INTO revision_document (document_id, indice_revision, statut_doc, fichier_id, commentaire, deposee_par)
     VALUES ($1, $2, $3, $4, $5, 0) RETURNING revision_id, indice_revision`,
    [documentId, c.indice_revision, c.statut_doc, fic.fichier_id, c.commentaire ?? null],
  );
  return { ...rv!, fichier_id: fic.fichier_id, chemin_stockage: fic.chemin, statut_antivirus: 'EN_ATTENTE' };
}
