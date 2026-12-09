import { BadRequestException, Controller, ForbiddenException, Get, Header, Param, Post, Put, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { exigerSecondeAuthentification } from '../auth/seconde-authentification';
import { documentCsv } from '../common/csv';
import { delaiEnSemaines } from '../common/delais';
import { contexte } from '../common/contexte';
import { Televersement } from '../common/televersement';
import { Corps, dateIso, DocCorps, id, Id, texte, texteOpt } from '../common/validation';
import { DbService, Tx } from '../db/db.service';
import { FichierRecu, FichiersService } from '../fichiers/fichiers.service';
import { LimiteDebit } from '../common/limite-debit';
import { Idempotent } from '../common/idempotence';

import { Citations } from './messages.controller';
import { LIGNES_DE_VERSION } from '../common/lignes-prix';
const CHAMPS = ['FOURNISSEUR', 'REFERENCE', 'DATE_OFFRE', 'PRIX_TOTAL', 'DEVISE', 'INCOTERM', 'DELAI'] as const;
// N32 (18/11) : « en clarification » ne passe plus par cette route ; la demande porte sa question (route clarification)
const StatutOffre = z.object({ statut: z.enum(['DEPOSEE', 'EN_NEGOCIATION']) });
const DemandeClarification = z.object({ question: z.string().trim().min(1).max(4000), citations: Citations });
const ValeursExtraites = z.object({
  valeurs: z.array(z.object({ champ: z.enum(CHAMPS), valeur_validee: z.string().trim().max(300).nullable().optional(), statut: z.enum(['VALIDEE', 'CORRIGEE']) })).min(1),
});
const PrixNormalise = z.object({ montant_eur: z.coerce.number().positive('montant > 0'), justification: texte(3, 2000) });
const ValeurOfferte = z.object({
  exigence_id: id,
  trouve: z.boolean().default(true),
  valeur_texte: texteOpt(200),
  valeur_num: z.coerce.number().optional(),
  unite: z.string().optional(),
  source: texteOpt(200),
});
const ValidationValeur = z.object({ statut: z.enum(['VALIDEE', 'CORRIGEE']), valeur_validee_texte: texteOpt(200), valeur_validee_num: z.coerce.number().optional() });
const NouvelEcart = z.object({ exigence_id: id.optional(), clause: texte(2, 200), description: texte(2, 2000), gravite: z.enum(['BLOQUANT', 'MAJEUR', 'MINEUR']) });
const ClotureEcart = z.object({ statut: z.enum(['LEVE', 'ACCEPTE', 'REFUSE']), commentaire: texte(2, 2000) });
const NoteSaisie = z.object({ note: z.coerce.number().min(0).max(5), justification: texte(2, 2000) });
const NouvelleDecision = z.object({
  offre_id: id,
  type_decision: z.enum(['PRESELECTION', 'ATTRIBUTION']),
  justification: texte(3, 4000),
  derogation_incompletude: texteOpt(4000),
});
const ActionDecision = z.object({
  action: z.enum(['VALIDATION_ING', 'VALIDATION_PM', 'REVISION', 'ABANDON', 'NOUVELLE_PROPOSITION']),
  commentaire: texteOpt(4000),
});
const Commande = z.object({
  numero_commande: texte(2, 60),
  montant: z.coerce.number().positive('montant > 0'),
  devise: z.string().trim().length(3).toUpperCase().default('EUR'),
  date_commande: dateIso,
});

@ApiTags('Interne · Offres, analyse et décision')
@ApiBearerAuth()
@Controller('interne')
export class OffresController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly fichiers: FichiersService) {}

  @Get('rfq/:id/offres')
  @ApiOperation({ summary: 'Offres reçues : dernière version, complétude, valeurs à valider, prix normalisé, notes' })
  offres(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_LIRE');
      const offres = await tx.query(
        `SELECT o.offre_id, o.fournisseur_id, org.nom AS fournisseur, o.statut, v.version_id, v.numero, v.est_finale, v.deposee_le, v.indice_rfq, f.statut_antivirus,
                co.manques, co.complete, pn.montant_eur AS prix_normalise, tl.total AS total_lignes, tl.devise AS devise_lignes,
                (SELECT count(*) FROM valeur_extraite ve WHERE ve.version_id = v.version_id AND ve.statut = 'A_VALIDER') AS valeurs_a_valider,
                (SELECT count(*) FROM valeur_extraite ve WHERE ve.version_id = v.version_id) AS valeurs_extraites,
                (SELECT count(*) FROM note n WHERE n.version_id = v.version_id) AS nb_notes,
                (SELECT statut FROM travail t WHERE t.fichier_id = v.fichier_id AND t.type_travail = 'EXTRACTION_OFFRE' ORDER BY travail_id DESC LIMIT 1) AS extraction
           FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id
           LEFT JOIN version_offre v ON v.version_id = derniere_version(o.offre_id)
           LEFT JOIN fichier f ON f.fichier_id = v.fichier_id
           LEFT JOIN v_completude_offre co ON co.offre_id = o.offre_id
           LEFT JOIN prix_normalise pn ON pn.version_id = v.version_id
           LEFT JOIN v_total_offre tl ON tl.version_id = v.version_id   -- v1.33 · ticket #109 : total des lignes du fournisseur
          WHERE o.rfq_id = $1 ORDER BY org.nom`,
        [rfqId],
      );
      const rfq = await tx.one(
        `SELECT r.rfq_id, r.numero_rfq, r.statut, r.date_limite, (r.statut = 'PUBLIEE' AND now() > r.date_limite) AS date_limite_passee, r.poids_verrouilles_le,
                pk.code_package, pk.nom AS package_nom, pk.statut AS statut_package, (SELECT count(DISTINCT fournisseur_id) FROM invitation WHERE rfq_id = r.rfq_id) AS nb_invites,
                (SELECT count(*) FROM critere WHERE rfq_id = r.rfq_id) AS nb_criteres
           FROM rfq r JOIN package pk USING (package_id) WHERE r.rfq_id = $1`,
        [rfqId],
      );
      return { rfq, offres };
    });
  }

  @Get('offres/:id')
  @ApiOperation({ summary: 'Offre : versions et pièces, valeurs extraites, prix normalisé, complétude, conformité, écarts' })
  offre(@Moi() u: Utilisateur, @Param('id', Id) offreId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'offre', offreId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_LIRE');
      const offre = await tx.one(
        `SELECT o.offre_id, o.rfq_id, o.statut, o.fournisseur_id, org.nom AS fournisseur, r.numero_rfq, r.statut AS statut_rfq, r.date_limite, pk.package_id, pk.code_package
           FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id JOIN rfq r USING (rfq_id) JOIN package pk ON pk.package_id = r.package_id
          WHERE o.offre_id = $1`,
        [offreId],
      );
      const versions = await tx.query(
        `SELECT v.version_id, v.numero, v.est_finale, v.deposee_le, v.indice_rfq, trim(coalesce(x.prenom || ' ', '') || x.nom) AS deposee_par_nom,
                f.fichier_id, f.nom_origine, f.taille_octets, f.statut_antivirus, f.motif_rejet, f.moteur_antivirus, f.analyse_le, f.empreinte_sha256,
                COALESCE((SELECT json_agg(json_build_object('fichier_id', pf.fichier_id, 'type_piece', po.type_piece, 'nom', pf.nom_origine, 'statut_antivirus', pf.statut_antivirus) ORDER BY po.type_piece)
                            FROM piece_offre po JOIN fichier pf ON pf.fichier_id = po.fichier_id WHERE po.version_id = v.version_id), '[]') AS pieces,
                manques_version(v.version_id) AS manques,
                -- v1.33 · ticket #109 : prix détaillé par ligne et total calculé par la base
                ${LIGNES_DE_VERSION('v.version_id', '(SELECT o.rfq_id FROM offre o WHERE o.offre_id = $1)')} AS lignes,
                (SELECT row_to_json(t) FROM (SELECT tl.devise, tl.nb_lignes, tl.total FROM v_total_offre tl WHERE tl.version_id = v.version_id) t) AS total_lignes
           FROM version_offre v JOIN fichier f USING (fichier_id) JOIN utilisateur x ON x.utilisateur_id = v.deposee_par
          WHERE v.offre_id = $1 ORDER BY v.numero DESC`,
        [offreId],
      );
      const derniere = versions[0]?.version_id ?? null;
      const valeurs = derniere
        ? await tx.query(
            `SELECT c AS champ, ve.valeur_id, ve.trouve, ve.valeur_brute, ve.page_source, ve.valeur_validee, ve.statut, ve.validee_le,
                    ve.source, ve.controle, ve.valeur_python, ve.citation,   -- v1.34 · IA contrôlée par Python (E-124)
                    trim(coalesce(x.prenom || ' ', '') || x.nom) AS validee_par_nom
               FROM unnest($2::text[]) WITH ORDINALITY AS t(c, n)
               LEFT JOIN valeur_extraite ve ON ve.version_id = $1 AND ve.champ = t.c LEFT JOIN utilisateur x ON x.utilisateur_id = ve.validee_par
              ORDER BY t.n`,
            [derniere, CHAMPS],
          )
        : [];
      const extraction = derniere
        ? await tx.one(
            `SELECT t.statut, t.nb_essais, t.message, t.termine_le FROM travail t JOIN version_offre v ON v.fichier_id = t.fichier_id
              WHERE v.version_id = $1 AND t.type_travail = 'EXTRACTION_OFFRE' ORDER BY t.travail_id DESC LIMIT 1`,
            [derniere],
          )
        : null;
      // v1.34 · Résumé et écarts proposés par l'IA (N50) : à examiner par l'ING, jamais une note (TR-26), jamais la grille
      const analyse_ia = derniere
        ? await tx.one(
            `SELECT a.modele, a.hebergement, a.resume, a.analyse_le,
                    COALESCE((SELECT json_agg(json_build_object('numero', e.numero, 'gravite', e.gravite, 'description', e.description,
                                                                'exigence_rfq', e.exigence_rfq, 'page_offre', e.page_offre) ORDER BY e.numero)
                                FROM ecart_ia e WHERE e.version_id = a.version_id), '[]') AS ecarts
               FROM analyse_ia a WHERE a.version_id = $1`,
            [derniere],
          )
        : null;
      const prix = derniere
        ? await tx.one(
            `SELECT pn.montant_eur, pn.justification, pn.saisi_le, trim(coalesce(x.prenom || ' ', '') || x.nom) AS saisi_par_nom
               FROM prix_normalise pn JOIN utilisateur x ON x.utilisateur_id = pn.saisi_par WHERE pn.version_id = $1`,
            [derniere],
          )
        : null;
      const conformite = derniere
        ? await tx.query(
            `SELECT c.*, k.reference, k.designation, vo.valeur_id, vo.source, vo.methode, ca.libelle AS caracteristique_libelle
               FROM v_comparaison c JOIN caracteristique ca ON ca.code = c.caracteristique
               JOIN exigence e ON e.exigence_id = c.exigence_id JOIN composant k ON k.composant_id = e.composant_id
               LEFT JOIN valeur_offre vo ON vo.version_id = c.version_id AND vo.exigence_id = c.exigence_id
              WHERE c.offre_id = $1 ORDER BY COALESCE(c.tag, k.reference), ca.libelle`,
            [offreId],
          )
        : [];
      const ecarts = await tx.query(
        `SELECT e.ecart_id, e.version_id, v.numero, e.exigence_id, e.clause, e.description, e.gravite, e.statut, e.message_id, e.commentaire, e.cree_le, e.traite_le,
                trim(coalesce(x.prenom || ' ', '') || x.nom) AS traite_par_nom
           FROM ecart e JOIN version_offre v USING (version_id) LEFT JOIN utilisateur x ON x.utilisateur_id = e.traite_par
          WHERE v.offre_id = $1 ORDER BY e.cree_le`,
        [offreId],
      );
      return { offre, mon_role: role, versions, derniere_version_id: derniere, valeurs, extraction: extraction ?? null, analyse_ia: analyse_ia ?? null, prix: prix ?? null, conformite, ecarts };
    });
  }

  @Post('offres/:id/statut')
  @DocCorps(StatutOffre)
  @ApiOperation({ summary: 'Clore une clarification ou ouvrir la négociation (ING ou PM) ; transitions contrôlées par la base' })
  statut(@Moi() u: Utilisateur, @Param('id', Id) offreId: number, @Corps(StatutOffre) c: z.infer<typeof StatutOffre>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'offre', offreId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_STATUT');
      return tx.one(`UPDATE offre SET statut = $2 WHERE offre_id = $1 RETURNING offre_id, statut`, [offreId, c.statut]);
    });
  }

  @Post('offres/:id/clarification')
  @DocCorps(DemandeClarification)
  @ApiOperation({ summary: 'Demander une clarification (ING ou PM) : la base dépose la question dans le fil privé du fournisseur et passe l’offre « en clarification », d’un seul bloc (N32)' })
  clarification(@Moi() u: Utilisateur, @Param('id', Id) offreId: number, @Corps(DemandeClarification) c: z.infer<typeof DemandeClarification>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'offre', offreId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_STATUT');
      // Deux requêtes : la seconde lit l'offre après la mise à jour faite par la fonction de la base
      const { message_id } = await tx.one(`SELECT demander_clarification($1, $2) AS message_id`, [offreId, c.question]);
      // Documents cités avec la question (E-154) : la base refuse tout document hors du dossier publié de la RFQ
      for (const x of c.citations ?? []) {
        await tx.query(`INSERT INTO citation_document (message_id, revision_id, page, section, cite_par) VALUES ($1, $2, $3, $4, 0)`,
          [message_id, x.revision_id, x.page ?? null, x.section ?? null]);
      }
      const offre = await tx.one(`SELECT offre_id, statut FROM offre WHERE offre_id = $1`, [offreId]);
      return { ...offre, message_id };
    });
  }

  @Put('versions/:id/valeurs-extraites')
  @DocCorps(ValeursExtraites)
  @ApiOperation({ summary: 'Valider ou corriger les 7 informations d’en-tête (ING) ; saisie manuelle si l’extraction n’a rien produit' })
  validerValeurs(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(ValeursExtraites) c: z.infer<typeof ValeursExtraites>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'EXTRACTION_VALIDER');
      const resultat = [];
      for (const v of c.valeurs) {
        if (v.statut === 'CORRIGEE' && !v.valeur_validee) throw new BadRequestException(`${v.champ} : valeur obligatoire pour une correction.`);
        // Ligne absente (extraction non faite ou en erreur) : saisie manuelle par l'ING, « non trouvé » par le programme
        await tx.query(`INSERT INTO valeur_extraite (version_id, champ, trouve) VALUES ($1, $2, false) ON CONFLICT (version_id, champ) DO NOTHING`, [versionId, v.champ]);
        resultat.push(
          await tx.one(
            `UPDATE valeur_extraite SET statut = $3, valeur_validee = CASE WHEN $3 = 'VALIDEE' THEN COALESCE($4, valeur_brute) ELSE $4 END
              WHERE version_id = $1 AND champ = $2 RETURNING champ, statut, valeur_validee`,
            [versionId, v.champ, v.statut, v.valeur_validee ?? null],
          ),
        );
      }
      return resultat;
    });
  }

  @Put('versions/:id/prix-normalise')
  @DocCorps(PrixNormalise)
  @ApiOperation({ summary: 'Saisir le prix normalisé de la version (PM, E-145 ; l’ING le lit), avec justification obligatoire' })
  prix(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(PrixNormalise) c: z.infer<typeof PrixNormalise>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'PRIX_NORMALISE');
      return tx.one(
        `INSERT INTO prix_normalise (version_id, montant_eur, justification, saisi_par) VALUES ($1, $2, $3, 0)
         ON CONFLICT (version_id) DO UPDATE SET montant_eur = EXCLUDED.montant_eur, justification = EXCLUDED.justification
         RETURNING version_id, montant_eur, justification, saisi_le`,
        [versionId, c.montant_eur, c.justification],
      );
    });
  }

  @Put('versions/:id/valeurs-offertes')
  @DocCorps(ValeurOfferte)
  @ApiOperation({ summary: 'Saisir la valeur offerte pour une exigence (ING), à valider ensuite' })
  valeurOfferte(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(ValeurOfferte) c: z.infer<typeof ValeurOfferte>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'EXTRACTION_VALIDER');
      return tx.one(
        `INSERT INTO valeur_offre (version_id, exigence_id, trouve, valeur_texte, valeur_num, unite, source, methode)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'SAISIE') RETURNING valeur_id, statut`,
        [versionId, c.exigence_id, c.trouve, c.trouve ? c.valeur_texte ?? null : null, c.trouve ? c.valeur_num ?? null : null, c.unite ?? null, c.source ?? null],
      );
    });
  }

  @Post('valeurs-offertes/:id/validation')
  @DocCorps(ValidationValeur)
  @ApiOperation({ summary: 'Valider ou corriger une valeur offerte (ING)' })
  validerValeurOfferte(@Moi() u: Utilisateur, @Param('id', Id) valeurId: number, @Corps(ValidationValeur) c: z.infer<typeof ValidationValeur>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'valeur_offre', valeurId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'EXTRACTION_VALIDER');
      return tx.one(
        `UPDATE valeur_offre SET statut = $2, valeur_validee_texte = $3, valeur_validee_num = $4 WHERE valeur_id = $1 RETURNING valeur_id, statut`,
        [valeurId, c.statut, c.statut === 'CORRIGEE' ? c.valeur_validee_texte ?? null : null, c.statut === 'CORRIGEE' ? c.valeur_validee_num ?? null : null],
      );
    });
  }

  // ------------------------------------------------------------------ Écarts
  @Post('versions/:id/ecarts')
  @DocCorps(NouvelEcart)
  @ApiOperation({ summary: 'Enregistrer un écart à la RFQ sur une version d’offre (ING)' })
  ecart(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Corps(NouvelEcart) c: z.infer<typeof NouvelEcart>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'NOTER');
      return tx.one(
        `INSERT INTO ecart (version_id, exigence_id, clause, description, gravite, cree_par) VALUES ($1, $2, $3, $4, $5, 0) RETURNING ecart_id, statut`,
        [versionId, c.exigence_id ?? null, c.clause, c.description, c.gravite],
      );
    });
  }

  @Post('ecarts/:id/envoi')
  @ApiOperation({ summary: 'Envoyer l’écart au fournisseur dans son canal privé (message conservé), statut « envoyé »' })
  envoyerEcart(@Moi() u: Utilisateur, @Param('id', Id) ecartId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'ecart', ecartId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'MSG_PRIVE');
      const e = await tx.one(`SELECT clause, description, gravite FROM ecart WHERE ecart_id = $1`, [ecartId]);
      const m = await tx.one(`INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu) VALUES ($1, $2, 'PRIVE', 0, $3) RETURNING message_id`, [
        ctx.rfq_id,
        ctx.offre_id,
        `Écart à la RFQ (${e!.gravite.toLowerCase()}) — ${e!.clause} : ${e!.description}`,
      ]);
      return tx.one(`UPDATE ecart SET statut = 'ENVOYE', message_id = $2 WHERE ecart_id = $1 RETURNING ecart_id, statut, message_id`, [ecartId, m!.message_id]);
    });
  }

  @Post('ecarts/:id/cloture')
  @DocCorps(ClotureEcart)
  @ApiOperation({ summary: 'Clore un écart : levé, accepté ou refusé, commentaire obligatoire (ING)' })
  cloreEcart(@Moi() u: Utilisateur, @Param('id', Id) ecartId: number, @Corps(ClotureEcart) c: z.infer<typeof ClotureEcart>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'ecart', ecartId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'NOTER');
      return tx.one(`UPDATE ecart SET statut = $2, commentaire = $3 WHERE ecart_id = $1 RETURNING ecart_id, statut`, [ecartId, c.statut, c.commentaire]);
    });
  }

  // ------------------------------------------------------------------ Notation et comparaison
  @Get('rfq/:id/notation')
  @ApiOperation({ summary: 'Grille de notation : critères, dernière version de chaque offre, notes saisies' })
  notation(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'CLASSEMENT_LIRE');
      return { mon_role: role, ...(await this.grille(tx, rfqId)) };
    });
  }

  @Put('versions/:id/notes/:critere')
  @DocCorps(NoteSaisie)
  @ApiOperation({ summary: 'Note de 0 à 5 d’un critère, avec justification (ING)' })
  noter(@Moi() u: Utilisateur, @Param('id', Id) versionId: number, @Param('critere', Id) critereId: number, @Corps(NoteSaisie) c: z.infer<typeof NoteSaisie>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'NOTER');
      return tx.one(
        `INSERT INTO note (version_id, critere_id, note, origine, justification) VALUES ($1, $2, $3, 'SAISIE_ING', $4)
         ON CONFLICT (version_id, critere_id) DO UPDATE SET note = EXCLUDED.note, justification = EXCLUDED.justification, origine = 'SAISIE_ING'
         RETURNING version_id, critere_id, note`,
        [versionId, critereId, c.note, c.justification],
      );
    });
  }

  @Get('rfq/:id/prix-lignes')
  @ApiOperation({ summary: 'Prix détaillé : une ligne par composant, une colonne par fournisseur (dernière version), frais et total calculés par la base' })
  prixLignes(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_LIRE');
      const offres = await tx.query(
        `SELECT o.offre_id, org.nom AS fournisseur, v.version_id, v.numero, v.est_finale, tl.devise, tl.nb_lignes, tl.total
           FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id
           LEFT JOIN version_offre v ON v.version_id = derniere_version(o.offre_id)
           LEFT JOIN v_total_offre tl ON tl.version_id = v.version_id
          WHERE o.rfq_id = $1 ORDER BY org.nom`,
        [rfqId],
      );
      const composants = await tx.query(
        `SELECT composant_id, reference, tag, designation FROM v_composant_a_chiffrer WHERE rfq_id = $1 ORDER BY COALESCE(tag, reference)`,
        [rfqId],
      );
      // Une cellule par (offre, composant) ; composant nul = frais du package (transport, essais, documentation…)
      const montants = await tx.query(
        `SELECT o.offre_id, l.composant_id, sum(l.quantite) AS quantite, sum(l.montant) AS montant,
                string_agg(l.libelle, ' · ' ORDER BY l.numero) AS libelles
           FROM offre o JOIN ligne_prix l ON l.version_id = derniere_version(o.offre_id)
          WHERE o.rfq_id = $1 GROUP BY o.offre_id, l.composant_id`,
        [rfqId],
      );
      return { offres, composants, montants };
    });
  }

  @Get('rfq/:id/comparaison')
  @ApiOperation({ summary: 'Comparaison : classement pondéré (v_classement), prix normalisé, délai, complétude, notes par critère' })
  comparaison(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'CLASSEMENT_LIRE');
      return { mon_role: role, ...(await this.grille(tx, rfqId)), decisions: await this.decisions(tx, rfqId) };
    });
  }

  @Get('rfq/:id/comparaison.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export de la comparaison (CSV lisible par Excel, séparateur « ; »), journalisé' })
  async exportComparaison(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'EXPORT_PACKAGE');
      // Décision d'Axel du 29/11 (point 4 de la PR #127) : la comparaison sort les prix de tous les fournisseurs,
      // elle demande la même seconde authentification que l'export du package ; après le droit, avant toute lecture
      exigerSecondeAuthentification(u);
      const g = await this.grille(tx, rfqId);
      await tx.query(`SELECT journaliser_lecture('EXPORT', 'rfq', $1, $2)`, [String(rfqId), ctx.projet_id]);
      const lignes = [['Rang', 'Fournisseur', 'Version', 'Score / 5', 'Prix normalisé (EUR)', 'Délai', 'Délai (semaines)', 'Complète', ...g.criteres.map((c: any) => `${c.libelle} (${Math.round(c.poids * 100)} %)`)]];
      for (const o of g.offres) {
        lignes.push([o.rang ?? '', o.fournisseur, `V${o.numero}`, o.score_sur_5 ?? '', o.prix_normalise ?? '', o.delai ?? '', o.delai_semaines ?? '', o.complete ? 'oui' : 'non', ...g.criteres.map((c: any) => o.notes[c.critere_id]?.note ?? '')]);
      }
      return documentCsv(lignes);
    });
  }

  private async grille(tx: Tx, rfqId: number) {
    const rfq = await tx.one(
      `SELECT r.rfq_id, r.numero_rfq, r.statut, r.poids_verrouilles_le, pk.package_id, pk.code_package, pk.nom AS package_nom, pk.statut AS statut_package, pk.budget_min_eur, pk.budget_max_eur
         FROM rfq r JOIN package pk USING (package_id) WHERE r.rfq_id = $1`,
      [rfqId],
    );
    const criteres = await tx.query(`SELECT critere_id, ordre, libelle, poids, eliminatoire, mode_notation FROM critere WHERE rfq_id = $1 ORDER BY ordre`, [rfqId]);
    const offres = await tx.query(
      `SELECT c.offre_id, c.fournisseur, c.statut, c.version_id, c.numero, c.est_finale, c.score_sur_5, c.nb_notes, c.nb_criteres, c.notation_complete, c.rang,
              pn.montant_eur AS prix_normalise, co.complete, co.manques,
              (SELECT COALESCE(valeur_validee, valeur_brute) FROM valeur_extraite WHERE version_id = c.version_id AND champ = 'DELAI') AS delai,
              -- Amélioration 9 : toutes les informations de l'offre (valeur validée, sinon lue), pour la comparaison critère par critère
              COALESCE((SELECT json_object_agg(ve.champ, json_build_object('valeur', COALESCE(ve.valeur_validee, ve.valeur_brute), 'statut', ve.statut, 'trouve', ve.trouve))
                          FROM valeur_extraite ve WHERE ve.version_id = c.version_id), '{}') AS valeurs,
              COALESCE((SELECT json_object_agg(n.critere_id, json_build_object('note', n.note, 'justification', n.justification)) FROM note n WHERE n.version_id = c.version_id), '{}') AS notes,
              -- v1.36 · E-172 : note proposée par l'IA, à côté de celle de l'ingénieur, jamais comptée dans le score.
              -- 01/12 (issue #139) : jamais une proposition sans phrase de l'offre qui la fonde (propositions d'avant le correctif)
              COALESCE((SELECT json_object_agg(s.critere_id, json_build_object('note', s.note_suggeree, 'justification', s.justification,
                          'citation', s.citation, 'page', s.page_offre, 'modele', s.modele))
                          FROM suggestion_note_ia s WHERE s.version_id = c.version_id AND s.citation IS NOT NULL), '{}') AS suggestions_ia,
              -- v1.32 · ticket #109 : « dans la tolérance » compté à part, jamais avec les conformes (l'ING confirme)
              (SELECT json_build_object('total', count(*), 'conformes', count(*) FILTER (WHERE v.conformite = 'CONFORME'),
                        'tolerance', count(*) FILTER (WHERE v.conformite = 'TOLERANCE'),
                        'non_negociables_ouverts', count(*) FILTER (WHERE v.critique AND v.conformite <> 'CONFORME'))
                 FROM v_comparaison v WHERE v.offre_id = c.offre_id) AS conformite
         FROM v_classement c LEFT JOIN prix_normalise pn ON pn.version_id = c.version_id
         LEFT JOIN v_completude_offre co ON co.offre_id = c.offre_id
        WHERE c.rfq_id = $1 ORDER BY c.rang NULLS LAST, c.score_sur_5 DESC NULLS LAST, c.fournisseur`,
      [rfqId],
    );
    // Amélioration 9 : délai ramené en semaines (borne haute d'une fourchette), pour trier et comparer sur une même unité
    for (const o of offres) o.delai_semaines = delaiEnSemaines(o.delai)?.semaines ?? null;
    // v1.36 · E-172 : dernière explication du classement par l'IA (dite périmée si une note a changé depuis),
    // et dernier état de chaque demande à l'IA sur cette RFQ. Routes internes seulement (E-08, E-127).
    const explication = await tx.one(
      `SELECT texte, tableau, modele, hebergement, explique_le, a_jour FROM v_explication_ia WHERE rfq_id = $1`, [rfqId]);
    const demandes = await tx.query(
      `SELECT DISTINCT ON (type_travail) type_travail, statut, message, cree_le, termine_le
         FROM travail WHERE rfq_id = $1 ORDER BY type_travail, travail_id DESC`, [rfqId]);
    return { rfq, criteres, offres, ia: { explication: explication ?? null, demandes } };
  }

  @Post('rfq/:id/ia/:demande')
  @ApiOperation({ summary: 'Demande à l’IA (ING ou PM) : notes proposées ou explication du classement ; jamais un classement (E-172)' })
  demanderIa(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Param('demande') demande: string) {
    const type = { notes: 'SUGGESTION_NOTES_IA', explication: 'EXPLICATION_CLASSEMENT_IA' }[demande];
    if (!type) throw new BadRequestException('Demande inconnue : notes ou explication');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'NOTER');
      return tx.one(`SELECT demander_ia_rfq($1, $2) AS resultat`, [rfqId, type]);
    });
  }

  // ------------------------------------------------------------------ Décisions
  @Get('rfq/:id/decisions')
  @ApiOperation({ summary: 'Circuit de décision : présélection et attribution, avec auteurs et dates' })
  listeDecisions(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'CLASSEMENT_LIRE');
      const commande = await tx.one(
        `SELECT c.commande_id, c.offre_id, c.numero_commande, c.montant, c.devise, c.date_commande, c.enregistree_le, c.fichier_id, f.statut_antivirus,
                trim(coalesce(e.prenom || ' ', '') || e.nom) AS enregistree_par_nom   -- parcours D9 du 02/12 : qui a enregistré la commande
           FROM commande c JOIN offre o USING (offre_id) JOIN fichier f ON f.fichier_id = c.fichier_id
           LEFT JOIN utilisateur e ON e.utilisateur_id = c.enregistree_par WHERE o.rfq_id = $1`,
        [rfqId],
      );
      const messagesNegociation = await tx.one(
        `SELECT count(*) AS n FROM message m JOIN decision d ON d.offre_id = m.offre_id AND d.type_decision = 'PRESELECTION' AND d.statut = 'VALIDEE'
          WHERE m.rfq_id = $1 AND m.canal = 'PRIVE' AND m.envoye_le >= d.validee_pm_le`,
        [rfqId],
      );
      return { mon_role: role, decisions: await this.decisions(tx, rfqId), commande: commande ?? null, messages_negociation: messagesNegociation?.n ?? 0, ...(await this.grille(tx, rfqId)) };
    });
  }

  private decisions(tx: Tx, rfqId: number) {
    return tx.query(
      `SELECT d.decision_id, d.offre_id, org.nom AS fournisseur, o.statut AS statut_offre, d.type_decision, d.statut, d.justification, d.derogation_incompletude, d.commentaire_pm,
              d.proposee_le, trim(coalesce(a.prenom || ' ', '') || a.nom) AS proposee_par_nom, d.proposee_par,
              d.validee_ing_le, trim(coalesce(b.prenom || ' ', '') || b.nom) AS validee_ing_par_nom, d.validee_ing_par,
              d.validee_pm_le, trim(coalesce(c.prenom || ' ', '') || c.nom) AS validee_pm_par_nom
         FROM decision d JOIN offre o USING (offre_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
         JOIN utilisateur a ON a.utilisateur_id = d.proposee_par LEFT JOIN utilisateur b ON b.utilisateur_id = d.validee_ing_par
         LEFT JOIN utilisateur c ON c.utilisateur_id = d.validee_pm_par
        WHERE d.rfq_id = $1 ORDER BY d.proposee_le`,
      [rfqId],
    );
  }

  @Post('rfq/:id/decisions')
  @DocCorps(NouvelleDecision)
  @ApiOperation({ summary: 'Proposer une présélection ou une attribution (ING) ; dérogation écrite obligatoire si l’offre est incomplète' })
  proposer(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(NouvelleDecision) c: z.infer<typeof NouvelleDecision>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, c.type_decision === 'PRESELECTION' ? 'PRESELECTION_PROPOSER' : 'ATTRIBUTION_PROPOSER');
      // Retenir une offre incomplète : dérogation écrite et droit dédié (Droits v1.1, Cyber 7, US-19)
      if (c.derogation_incompletude) await this.droits.exigerProjet(tx, u, ctx.projet_id, 'DEROGATION_ACCORDER');
      return tx.one(
        `INSERT INTO decision (rfq_id, offre_id, type_decision, justification, derogation_incompletude, proposee_par)
         VALUES ($1, $2, $3, $4, $5, 0) RETURNING decision_id, statut`,
        [rfqId, c.offre_id, c.type_decision, c.justification, c.derogation_incompletude ?? null],
      );
    });
  }

  @Post('decisions/:id/action')
  @DocCorps(ActionDecision)
  @ApiOperation({ summary: 'Faire avancer une décision : validation ING (attribution), validation PM (personne distincte), révision demandée, abandon' })
  agir(@Moi() u: Utilisateur, @Param('id', Id) decisionId: number, @Corps(ActionDecision) c: z.infer<typeof ActionDecision>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'decision', decisionId);
      const droit = {
        VALIDATION_ING: 'ATTRIBUTION_PROPOSER',
        VALIDATION_PM: ctx.type_decision === 'PRESELECTION' ? 'PRESELECTION_VALIDER' : 'ATTRIBUTION_VALIDER',
        REVISION: ctx.type_decision === 'PRESELECTION' ? 'PRESELECTION_VALIDER' : 'ATTRIBUTION_VALIDER',
        ABANDON: ['PRESELECTION_PROPOSER', 'PRESELECTION_VALIDER'],
        NOUVELLE_PROPOSITION: ctx.type_decision === 'PRESELECTION' ? 'PRESELECTION_PROPOSER' : 'ATTRIBUTION_PROPOSER',
      }[c.action];
      await this.droits.exigerProjet(tx, u, ctx.projet_id, droit);
      const statut = { VALIDATION_ING: 'VALIDEE_ING', VALIDATION_PM: 'VALIDEE', REVISION: 'REVISION_DEMANDEE', ABANDON: 'ABANDONNEE', NOUVELLE_PROPOSITION: 'PROPOSEE' }[c.action];
      if (c.action === 'REVISION' && !c.commentaire) throw new BadRequestException('Un commentaire est obligatoire pour demander une révision.');
      return tx.one(
        `UPDATE decision SET statut = $2, commentaire_pm = COALESCE($3, commentaire_pm) WHERE decision_id = $1 RETURNING decision_id, type_decision, statut`,
        [decisionId, statut, c.action === 'VALIDATION_PM' || c.action === 'REVISION' ? c.commentaire ?? null : null],
      );
    });
  }

  // ------------------------------------------------------------------ Commande
  @LimiteDebit('depot')
  @Idempotent()
  @Post('offres/:id/commande')
  @Televersement({ numero_commande: { type: 'string', obligatoire: true }, montant: { type: 'number', obligatoire: true }, devise: { type: 'string' }, date_commande: { type: 'string', obligatoire: true } })
  @ApiOperation({ summary: 'Enregistrer la commande de l’offre attribuée (PM), avec le bon de commande signé ; non modifiable ensuite' })
  commande(@Moi() u: Utilisateur, @Param('id', Id) offreId: number, @Corps(Commande) c: z.infer<typeof Commande>, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'offre', offreId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMMANDE_ENREGISTRER');
      const fic = await this.fichiers.deposer(tx, f, 'chemin_commande($1, $2, $3, $4)', [offreId, c.numero_commande]);
      return tx.one(
        `INSERT INTO commande (offre_id, numero_commande, montant, devise, date_commande, fichier_id, enregistree_par)
         VALUES ($1, $2, $3, $4, $5, $6, 0) RETURNING commande_id, numero_commande`,
        [offreId, c.numero_commande, c.montant, c.devise, c.date_commande, fic.fichier_id],
      );
    });
  }

  // ------------------------------------------------------------------ Fichiers des offres
  @Get('versions/:id/fichier')
  @ApiOperation({ summary: 'Lien temporaire vers le PDF principal d’une version d’offre (journalisé)' })
  fichierVersion(@Moi() u: Utilisateur, @Param('id', Id) versionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'version', versionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_LIRE');
      return this.fichiers.lien(tx, ctx.fichier_id, 'version_offre', versionId, ctx.projet_id);
    });
  }

  @Get('pieces-offre/:fichier/fichier')
  @ApiOperation({ summary: 'Lien temporaire vers une pièce d’offre (journalisé)' })
  fichierPiece(@Moi() u: Utilisateur, @Param('fichier', Id) fichierId: number) {
    return this.db.tx(u.id, async (tx) => {
      const p = await tx.one(`SELECT version_id FROM piece_offre WHERE fichier_id = $1`, [fichierId]);
      if (!p) throw new BadRequestException('Pièce introuvable.');
      const ctx = await contexte(tx, 'version', p.version_id);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'OFFRE_LIRE');
      return this.fichiers.lien(tx, fichierId, 'piece_offre', fichierId, ctx.projet_id);
    });
  }

  @Get('commandes/:id/fichier')
  @ApiOperation({ summary: 'Lien temporaire vers le bon de commande (ING, PM ; journalisé)' })
  fichierCommande(@Moi() u: Utilisateur, @Param('id', Id) commandeId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'commande', commandeId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMMANDE_LIRE');
      if (role === 'SAV') throw new ForbiddenException('Le bon de commande porte le montant : non consultable par le SAV.');
      return this.fichiers.lien(tx, ctx.fichier_id, 'commande', commandeId, ctx.projet_id);
    });
  }
}
