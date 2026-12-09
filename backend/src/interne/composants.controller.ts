import { ConflictException, Controller, Delete, Get, Param, Patch, Post, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Corps, DocCorps, DocFiltres, Filtres, id, Id, montant, texte, texteOpt } from '../common/validation';
import { DbService } from '../db/db.service';
import { docsComposant, docsPackage } from './compteurs';
import { LimiteDebit } from '../common/limite-debit';
import { Televersement } from '../common/televersement';
import { FichierRecu, FichiersService } from '../fichiers/fichiers.service';

const ModifPackage = z.object({ nom: texte(2, 200).optional(), budget_min_eur: montant.nullable().optional(), budget_max_eur: montant.nullable().optional() });
const AjoutPanel = z.object({ fournisseur_id: id });
// E-97 : la référence (ORV-2026-001-MOT-01-003) est générée par la base. E-98 : le tag client est
// facultatif à la création. E-96 : la nature vient du type, elle n'est plus saisie.
const NouveauComposant = z.object({
  tag: texte(1, 80).optional(),
  designation: texte(2, 300),
  // Obligatoire : sans type, le contrôle E-111 est sauté et la nature (E-96) reste à sa valeur par défaut.
  type_composant: z.string({ error: 'type de composant obligatoire (« Autre » si inconnu)' }).trim().min(1, 'type de composant obligatoire (« Autre » si inconnu)'),
});
const ModifComposant = z.object({
  designation: texte(2, 300).optional(),
  type_composant: z.string().trim().min(1).optional(),
  tag: texte(1, 80).optional(),
});
const VerifTag = z.object({ projet: id, tag: z.string().trim().min(1).max(80), sauf: id.optional() });
const NouvelAlias = z.object({
  valeur: texte(1, 120),
  type_alias: z.enum(['CLIENT', 'EPC', 'ORVAINE', 'FOURNISSEUR', 'HISTORIQUE', 'SERIE']),
  source_document_id: id.optional(),
});
const NouvelleExigence = z
  .object({
    caracteristique: z.string().trim().min(1),
    operateur: z.enum(['EGAL', 'MIN', 'MAX', 'PLAGE']),
    valeur_texte: texteOpt(200),
    valeur_min: z.coerce.number().optional(),
    valeur_max: z.coerce.number().optional(),
    critique: z.boolean().default(false),
    source_revision_id: id.optional(),
    // v1.32 · ticket #109 : tolérance en % (la base refuse une exigence non négociable ou texte) ;
    // exigence interne, jamais envoyée au fournisseur (lettre RFQ, écarts, extraction)
    tolerance_pct: z.coerce.number().gt(0).max(50).optional(),
    visible_fournisseur: z.boolean().default(true),
  })
  .refine((e) => e.operateur !== 'PLAGE' || (e.valeur_min !== undefined && e.valeur_max !== undefined), 'plage : minimum et maximum obligatoires');
// E-106 : motif de la suppression d'une exigence, gardé au journal par la base (5 caractères au moins)
const Motif = z.object({ motif: texte(5, 500) });
const Recherche = z.object({ q: z.string().trim().min(1).max(100), limite: z.coerce.number().int().min(1).max(200).optional() });

@ApiTags('Interne · Packages et composants')
@ApiBearerAuth()
@Controller('interne')
export class ComposantsController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly fichiers: FichiersService) {}

  // ------------------------------------------------------------------ Package
  @Get('packages/:id')
  @ApiOperation({ summary: 'Package : informations, RFQ, budget (masqué au SAV), panel' })
  package(@Moi() u: Utilisateur, @Param('id', Id) packageId: number) {
    return this.db.tx(u.id, async (tx) => {
      const c = await contexte(tx, 'package', packageId);
      const role = await this.droits.exigerProjet(tx, u, c.projet_id, ['COMPOSANT_GERER', 'SAV_CONSULTER', 'RFQ_CONSULTER']);
      const pk = await tx.one(
        `SELECT pk.package_id, pk.projet_id, p.code_projet, p.nom AS projet_nom, p.statut AS statut_projet, pk.code_package, pk.nom, pk.type_package,
                tp.libelle AS type_libelle, pk.statut, ${role === 'SAV' ? '' : 'pk.budget_min_eur, pk.budget_max_eur,'}
                trim(coalesce(x.prenom || ' ', '') || x.nom) AS cree_par_nom, pk.cree_le,
                (SELECT count(*) FROM composant k WHERE k.package_id = pk.package_id) AS nb_composants,
                ${docsPackage('pk.package_id', String(role === 'SAV'))} AS nb_documents,
                r.rfq_id, r.numero_rfq, r.statut AS statut_rfq, r.date_limite
           FROM package pk JOIN projet p USING (projet_id) JOIN utilisateur x ON x.utilisateur_id = pk.cree_par
           LEFT JOIN type_package tp ON tp.code = pk.type_package LEFT JOIN rfq r ON r.package_id = pk.package_id
          WHERE pk.package_id = $1`,
        [packageId],
      );
      const panel =
        role === 'SAV'
          ? []
          : await tx.query(
              `SELECT pa.fournisseur_id, o.nom, o.pays, trim(coalesce(x.prenom || ' ', '') || x.nom) AS ajoute_par_nom, pa.ajoute_le
                 FROM panel pa JOIN organisation o ON o.organisation_id = pa.fournisseur_id JOIN utilisateur x ON x.utilisateur_id = pa.ajoute_par
                WHERE pa.package_id = $1 ORDER BY o.nom`,
              [packageId],
            );
      return { ...pk, mon_role: role, panel };
    });
  }

  @Patch('packages/:id')
  @DocCorps(ModifPackage)
  @ApiOperation({ summary: 'Modifier le nom ou le budget du package (PM)' })
  modifierPackage(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Corps(ModifPackage) c: z.infer<typeof ModifPackage>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'PACKAGE_GERER');
      return tx.one(
        `UPDATE package SET nom = COALESCE($2, nom),
                budget_min_eur = CASE WHEN $5 THEN $3 ELSE budget_min_eur END,
                budget_max_eur = CASE WHEN $6 THEN $4 ELSE budget_max_eur END
          WHERE package_id = $1 RETURNING package_id, nom, budget_min_eur, budget_max_eur`,
        [packageId, c.nom ?? null, c.budget_min_eur ?? null, c.budget_max_eur ?? null, c.budget_min_eur !== undefined, c.budget_max_eur !== undefined],
      );
    });
  }

  @Post('packages/:id/panel')
  @DocCorps(AjoutPanel)
  @ApiOperation({ summary: 'Ajouter un fournisseur au panel (PM)' })
  ajouterPanel(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Corps(AjoutPanel) c: z.infer<typeof AjoutPanel>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'PANEL_GERER');
      return tx.one(`INSERT INTO panel (package_id, fournisseur_id, ajoute_par) VALUES ($1, $2, 0) RETURNING package_id, fournisseur_id`, [packageId, c.fournisseur_id]);
    });
  }

  @Delete('packages/:id/panel/:fournisseur')
  @ApiOperation({ summary: 'Retirer un fournisseur du panel (PM, avant la publication de la RFQ)' })
  retirerPanel(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Param('fournisseur', Id) fournisseurId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'PANEL_GERER');
      const r = await tx.query(`DELETE FROM panel WHERE package_id = $1 AND fournisseur_id = $2 RETURNING fournisseur_id`, [packageId, fournisseurId]);
      return { retire: r.length === 1 };
    });
  }

  // ------------------------------------------------------------------ Composants
  @Get('packages/:id/composants')
  @ApiOperation({ summary: 'Composants du package : tag, désignation, autres écritures, datasheet en vigueur, exigences' })
  composants(@Moi() u: Utilisateur, @Param('id', Id) packageId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, ['COMPOSANT_GERER', 'SAV_CONSULTER']);
      return tx.query(
        `SELECT k.composant_id, k.reference, k.tag, k.designation, k.nature, k.type_composant, tc.libelle AS type_libelle,
                ${docsComposant('k.composant_id', String(role === 'SAV'))} AS nb_documents,
                COALESCE((SELECT json_agg(json_build_object('alias_id', a.alias_id, 'valeur', a.valeur, 'type', a.type_alias, 'statut', a.statut) ORDER BY a.type_alias, a.valeur)
                            FROM alias_composant a WHERE a.composant_id = k.composant_id AND a.actif), '[]') AS alias,
                (SELECT json_build_object('document_id', d.document_id, 'reference', d.reference, 'titre', d.titre, 'indice', rv.indice_revision,
                                          'etapes', (SELECT count(*) FROM validation v WHERE v.revision_id = rv.revision_id AND v.decision = 'APPROUVE'),
                                          'validee', revision_validee(rv.revision_id))
                   FROM document_composant dc JOIN document d ON d.document_id = dc.document_id AND d.famille = 'DS'
                   JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
                  WHERE dc.composant_id = k.composant_id ORDER BY d.reference LIMIT 1) AS datasheet,
                (SELECT count(*) FROM exigence e WHERE e.composant_id = k.composant_id AND e.actif) AS nb_exigences
           FROM composant k LEFT JOIN type_composant tc ON tc.code = k.type_composant
          WHERE k.package_id = $1 ORDER BY k.reference`,
        [packageId],
      );
    });
  }

  @Get('composants/verification-tag')
  @DocFiltres(VerifTag)
  @ApiOperation({ summary: 'Aide à la saisie (R-DEV-15) : le tag existe-t-il déjà sous une autre écriture (majuscules, espaces, tirets ignorés) ?' })
  verifierTag(@Moi() u: Utilisateur, @Filtres(VerifTag) f: z.infer<typeof VerifTag>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, f.projet, 'COMPOSANT_GERER');
      const norm = (await tx.one(`SELECT normaliser_code($1) AS n`, [f.tag]))!.n;
      const existants = await tx.query(
        `SELECT k.composant_id, k.tag AS existant, 'TAG' AS type FROM composant k WHERE k.projet_id = $1 AND k.tag_norm = $2 AND k.composant_id IS DISTINCT FROM $3
         UNION ALL
         SELECT a.composant_id, a.valeur, 'ALIAS ' || a.type_alias FROM alias_composant a WHERE a.projet_id = $1 AND a.actif AND a.valeur_norm = $2 AND a.composant_id IS DISTINCT FROM $3`,
        [f.projet, norm, f.sauf ?? null],
      );
      return { forme_normalisee: norm, vide: norm === '', existants };
    });
  }

  @Post('packages/:id/composants')
  @DocCorps(NouveauComposant)
  @ApiOperation({ summary: 'Ajouter un composant (ING ou PM) ; référence générée par la base (E-97), tag facultatif (E-98), nature déduite du type (E-96)' })
  creerComposant(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Corps(NouveauComposant) c: z.infer<typeof NouveauComposant>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(
        `INSERT INTO composant (package_id, projet_id, tag, designation, type_composant, cree_par)
         VALUES ($1, $2, $3, $4, $5, 0) RETURNING composant_id, reference, tag, designation, nature`,
        [packageId, ctx.projet_id, c.tag ?? null, c.designation, c.type_composant ?? null],
      );
    });
  }

  @Get('composants/:id')
  @ApiOperation({ summary: 'Fiche composant : écritures, exigences, achat et documents. SAV : sans montant, documents validés seulement, consultation journalisée' })
  ficheComposant(@Moi() u: Utilisateur, @Param('id', Id) composantId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'composant', composantId);
      const role = await this.droits.exigerProjet(tx, u, ctx.projet_id, ['COMPOSANT_GERER', 'SAV_CONSULTER']);
      const sav = role === 'SAV';
      const composant = await tx.one(
        `SELECT k.composant_id, k.projet_id, k.package_id, k.reference, k.tag, k.designation, k.nature, k.type_composant, tc.libelle AS type_libelle,
                p.code_projet, p.nom AS projet_nom, p.statut AS statut_projet, pk.code_package, pk.nom AS package_nom, pk.statut AS statut_package
           FROM composant k JOIN projet p USING (projet_id) JOIN package pk ON pk.package_id = k.package_id
           LEFT JOIN type_composant tc ON tc.code = k.type_composant WHERE k.composant_id = $1`,
        [composantId],
      );
      const ecritures = await tx.query(
        `SELECT NULL::bigint AS alias_id, 'REFERENCE PHOENIX' AS type, k.reference AS valeur, 'VALIDE' AS statut, NULL::text AS source, NULL::timestamptz AS cree_le
           FROM composant k WHERE k.composant_id = $1
         UNION ALL
         SELECT NULL::bigint, 'TAG', k.tag, 'VALIDE', NULL::text, NULL::timestamptz
           FROM composant k WHERE k.composant_id = $1 AND k.tag IS NOT NULL
         UNION ALL
         SELECT a.alias_id, a.type_alias, a.valeur, a.statut, d.reference, a.cree_le
           FROM alias_composant a LEFT JOIN document d ON d.document_id = a.source_document_id
          WHERE a.composant_id = $1 AND a.actif
          ORDER BY 1 NULLS FIRST`,
        [composantId],
      );
      const achat = await tx.one(
        `SELECT s.fournisseur, s.numero_commande, s.date_commande ${sav ? '' : ', pn.montant_eur AS prix_normalise, cmd.montant, cmd.devise'}
           FROM v_sav_composant s
           LEFT JOIN offre o ON o.rfq_id = (SELECT rfq_id FROM rfq WHERE package_id = $2) AND o.statut IN ('ATTRIBUEE','COMMANDEE')
           LEFT JOIN prix_normalise pn ON pn.version_id = derniere_version(o.offre_id)
           LEFT JOIN commande cmd ON cmd.offre_id = o.offre_id
          WHERE s.composant_id = $1 LIMIT 1`,
        [composantId, ctx.package_id],
      );
      const documents = sav
        ? await tx.query(
            `SELECT sd.document_id, sd.reference, sd.titre, sd.famille, sd.origine, sd.indice_revision, rv.revision_id, 'VALIDE' AS statut_validation,
                    f.statut_antivirus
               FROM v_sav_documents sd JOIN document d ON d.document_id = sd.document_id
               JOIN revision_document rv ON rv.document_id = sd.document_id AND rv.en_vigueur JOIN fichier f ON f.fichier_id = rv.fichier_id
              WHERE sd.composant_id = $1 AND d.classification IN (SELECT code FROM niveau_classification WHERE rang <= 3) ORDER BY sd.reference`,
            [composantId],
          )
        : await tx.query(
            `SELECT d.document_id, d.reference, d.titre, d.famille, d.origine, d.statut_validation, rv.indice_revision, rv.revision_id,
                    revision_validee(rv.revision_id) AS revision_approuvee, f.statut_antivirus
               FROM document_composant dc JOIN document d ON d.document_id = dc.document_id
               LEFT JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur LEFT JOIN fichier f ON f.fichier_id = rv.fichier_id
              WHERE dc.composant_id = $1 ORDER BY d.reference`,
            [composantId],
          );
      const exigences = sav ? [] : await this.exigencesDe(tx, 'e.composant_id = $1', [composantId]);
      if (sav) await tx.query(`SELECT journaliser_lecture('CONSULTATION', 'composant', $1, $2)`, [String(composantId), ctx.projet_id]);
      return { composant, mon_role: role, ecritures, achat: achat ?? null, documents, exigences };
    });
  }

  @Patch('composants/:id')
  @DocCorps(ModifComposant)
  @ApiOperation({ summary: 'Modifier la désignation ou le type d’un composant, ou ajouter son tag client s’il n’en a pas encore (E-98) (ING ou PM)' })
  modifierComposant(@Moi() u: Utilisateur, @Param('id', Id) composantId: number, @Corps(ModifComposant) c: z.infer<typeof ModifComposant>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'composant', composantId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      if (c.tag !== undefined) {
        const actuel = await tx.one(`SELECT tag FROM composant WHERE composant_id = $1`, [composantId]);
        if (actuel?.tag && actuel.tag !== c.tag) {
          throw new ConflictException('Ce composant a déjà un tag : ajoutez cette autre écriture comme alias.');
        }
      }
      return tx.one(
        `UPDATE composant SET designation = COALESCE($2, designation), type_composant = CASE WHEN $4 THEN $3 ELSE type_composant END,
                tag = COALESCE(tag, $5)
          WHERE composant_id = $1 RETURNING composant_id, reference, tag, designation, type_composant, nature`,
        [composantId, c.designation ?? null, c.type_composant ?? null, c.type_composant !== undefined, c.tag ?? null],
      );
    });
  }

  @Post('composants/:id/alias')
  @DocCorps(NouvelAlias)
  @ApiOperation({ summary: 'Ajouter une autre écriture du composant (alias « à contrôler ») ; une écriture = un seul composant du projet' })
  ajouterAlias(@Moi() u: Utilisateur, @Param('id', Id) composantId: number, @Corps(NouvelAlias) c: z.infer<typeof NouvelAlias>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'composant', composantId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(
        `INSERT INTO alias_composant (composant_id, projet_id, valeur, type_alias, source_document_id, cree_par)
         VALUES ($1, $2, $3, $4, $5, 0) RETURNING alias_id, valeur, type_alias, statut`,
        [composantId, ctx.projet_id, c.valeur, c.type_alias, c.source_document_id ?? null],
      );
    });
  }

  @Post('alias/:id/validation')
  @ApiOperation({ summary: 'Valider une écriture « à contrôler » (ING du projet)' })
  validerAlias(@Moi() u: Utilisateur, @Param('id', Id) aliasId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'alias', aliasId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(`UPDATE alias_composant SET statut = 'VALIDE' WHERE alias_id = $1 RETURNING alias_id, statut, valide_le`, [aliasId]);
    });
  }

  @Post('alias/:id/desactivation')
  @ApiOperation({ summary: 'Désactiver une écriture (jamais supprimée)' })
  desactiverAlias(@Moi() u: Utilisateur, @Param('id', Id) aliasId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'alias', aliasId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(`UPDATE alias_composant SET actif = false WHERE alias_id = $1 RETURNING alias_id, actif`, [aliasId]);
    });
  }

  // ------------------------------------------------------------------ Exigences
  @Get('packages/:id/exigences')
  @ApiOperation({ summary: 'Exigences des composants du package, actives et désactivées (E-106 : une exigence désactivée reste visible)' })
  exigences(@Moi() u: Utilisateur, @Param('id', Id) packageId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      const statut = await tx.one(`SELECT statut FROM rfq WHERE package_id = $1`, [packageId]);
      return { figees: !!statut && statut.statut !== 'BROUILLON', exigences: await this.exigencesDe(tx, 'k.package_id = $1', [packageId]) };
    });
  }

  @Post('composants/:id/exigences')
  @DocCorps(NouvelleExigence)
  @ApiOperation({ summary: 'Ajouter une exigence (ING ou PM) ; figée par la base dès la publication de la RFQ' })
  ajouterExigence(@Moi() u: Utilisateur, @Param('id', Id) composantId: number, @Corps(NouvelleExigence) c: z.infer<typeof NouvelleExigence>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'composant', composantId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(
        `INSERT INTO exigence (composant_id, projet_id, caracteristique, operateur, valeur_texte, valeur_min, valeur_max, critique, source_revision_id, methode,
                               tolerance_pct, visible_fournisseur)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'SAISIE', $10, $11) RETURNING exigence_id`,
        [composantId, ctx.projet_id, c.caracteristique, c.operateur, c.valeur_texte ?? null, c.valeur_min ?? null, c.valeur_max ?? null, c.critique, c.source_revision_id ?? null,
         c.tolerance_pct ?? null, c.visible_fournisseur],
      );
    });
  }

  @Post('exigences/:id/desactivation')
  @ApiOperation({ summary: 'Désactiver une exigence (avant publication de la RFQ)' })
  desactiverExigence(@Moi() u: Utilisateur, @Param('id', Id) exigenceId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'exigence', exigenceId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(`UPDATE exigence SET actif = false WHERE exigence_id = $1 RETURNING exigence_id, actif`, [exigenceId]);
    });
  }

  @Post('exigences/:id/reactivation')
  @ApiOperation({ summary: 'Réactiver une exigence désactivée (avant publication de la RFQ) ; refusé si une autre exigence active porte la même caractéristique' })
  reactiverExigence(@Moi() u: Utilisateur, @Param('id', Id) exigenceId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'exigence', exigenceId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(`UPDATE exigence SET actif = true WHERE exigence_id = $1 RETURNING exigence_id, actif`, [exigenceId]);
    });
  }

  @Post('exigences/:id/verification')
  @ApiOperation({ summary: 'Vérifier une exigence proposée par l’IA (ING ou PM), une seule fois ; auteur et date posés par la base. La RFQ ne se publie pas avant (E-172, usage 2)' })
  verifierExigenceIa(@Moi() u: Utilisateur, @Param('id', Id) exigenceId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'exigence', exigenceId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      // La base refuse une exigence saisie à la main ou déjà vérifiée, et remplace la date par la sienne (trg_exigence)
      return tx.one(`UPDATE exigence SET ia_verifiee_le = now() WHERE exigence_id = $1 RETURNING exigence_id, ia_verifiee_le`, [exigenceId]);
    });
  }

  @Post('exigences/:id/suppression')
  @DocCorps(Motif)
  @ApiOperation({ summary: 'Supprimer une exigence (ING ou PM), seulement avant la publication de la RFQ ; motif obligatoire, gardé au journal par la base (E-106)' })
  supprimerExigence(@Moi() u: Utilisateur, @Param('id', Id) exigenceId: number, @Corps(Motif) c: z.infer<typeof Motif>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'exigence', exigenceId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      const r = await tx.one(`DELETE FROM exigence WHERE exigence_id = $1 RETURNING exigence_id`, [exigenceId]);
      return { exigence_id: r!.exigence_id, supprimee: true };
    });
  }

  private exigencesDe(tx: any, condition: string, params: unknown[]) {
    return tx.query(
      `SELECT e.exigence_id, e.composant_id, k.reference, k.tag, k.designation, e.caracteristique, ca.libelle AS caracteristique_libelle, ca.type_valeur, e.operateur,
              e.valeur_texte, e.valeur_min, e.valeur_max, e.unite, e.critique, e.methode, e.actif, e.tolerance_pct, e.visible_fournisseur,
              d.reference AS source_reference, rv.indice_revision AS source_indice,
              e.ia_hebergement, e.ia_page, e.ia_citation, e.ia_verifiee_le,
              trim(coalesce(vx.prenom || ' ', '') || vx.nom) AS ia_verifiee_par_nom
         FROM exigence e JOIN composant k ON k.composant_id = e.composant_id JOIN caracteristique ca ON ca.code = e.caracteristique
         LEFT JOIN revision_document rv ON rv.revision_id = e.source_revision_id LEFT JOIN document d ON d.document_id = rv.document_id
         LEFT JOIN utilisateur vx ON vx.utilisateur_id = e.ia_verifiee_par
        WHERE ${condition} ORDER BY COALESCE(k.tag, k.reference), e.actif DESC, ca.libelle`,
      params,
    );
  }

  // ------------------------------------------------------------------ Recherche universelle
  @Get('recherche')
  @DocFiltres(Recherche)
  @ApiOperation({ summary: 'Recherche d’un composant par toute écriture (rechercher_composant) : projets du compte, journalisée par la base' })
  rechercher(@Moi() u: Utilisateur, @Filtres(Recherche) f: z.infer<typeof Recherche>) {
    return this.db.tx(u.id, (tx) =>
      tx.query(`SELECT * FROM rechercher_composant($1, $2)`, [f.q, f.limite ?? 50]),
    );
  }

  // ------------------------------------------------------------------ Imports Excel d’Orvaine (US-03, base v1.25)
  // Les règles sont dans la base (trg_import_liste, appliquer_import_liste, demander_import_exigences) ;
  // l'API vérifie le droit, range le fichier, puis relaie la réponse de la base.

  @LimiteDebit('depot')
  @Post('packages/:id/imports-liste')
  @Televersement()
  @ApiOperation({ summary: 'Importer une liste de composants (Excel) : antivirus, lecture par le service Python, aperçu avant création (ING, PM)' })
  importerListe(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @UploadedFile() f: FichierRecu) {
    this.fichiers.verifierTaille(f);
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      const fic = await this.fichiers.deposer(tx, f, 'chemin_import($1, $2, $3)', [packageId]);
      return tx.one(
        `INSERT INTO import_liste (package_id, projet_id, fichier_id, demande_par) VALUES ($1, $2, $3, 0)
         RETURNING import_id, statut, demande_le`,
        [packageId, ctx.projet_id, fic.fichier_id],
      );
    });
  }

  @Get('packages/:id/imports-liste')
  @ApiOperation({ summary: 'Imports de liste du package, avec l’aperçu ligne par ligne (le plus récent d’abord)' })
  importsListe(@Moi() u: Utilisateur, @Param('id', Id) packageId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.query(
        `SELECT i.import_id, i.statut, i.message, i.demande_le, i.applique_le, f.nom_origine, f.statut_antivirus, f.motif_rejet,
                trim(coalesce(x.prenom || ' ', '') || x.nom) AS demande_par_nom,
                (SELECT t.message FROM travail t WHERE t.type_travail = 'IMPORT_LISTE_COMPOSANTS' AND t.fichier_id = i.fichier_id) AS message_traitement,
                COALESCE((SELECT json_agg(json_build_object('numero', l.numero, 'source', l.source, 'tag', l.tag, 'designation', l.designation,
                           'type_composant', l.type_composant, 'erreur', l.erreur, 'composant_id', l.composant_id) ORDER BY l.numero)
                           FROM import_liste_ligne l WHERE l.import_id = i.import_id), '[]') AS lignes
           FROM import_liste i JOIN fichier f USING (fichier_id) JOIN utilisateur x ON x.utilisateur_id = i.demande_par
          WHERE i.package_id = $1 ORDER BY i.import_id DESC LIMIT 5`,
        [packageId],
      );
    });
  }

  @Post('imports-liste/:id/application')
  @ApiOperation({ summary: 'Créer les composants des lignes valides de l’aperçu, sous l’identité de l’appelant (ING, PM)' })
  appliquerImport(@Moi() u: Utilisateur, @Param('id', Id) importId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'import_liste', importId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      const r = await tx.one(`SELECT appliquer_import_liste($1) AS crees`, [importId]);
      return { import_id: importId, crees: r!.crees };
    });
  }

  @Post('imports-liste/:id/abandon')
  @ApiOperation({ summary: 'Abandonner un import non appliqué (ING, PM) ; rien n’est supprimé' })
  abandonnerImport(@Moi() u: Utilisateur, @Param('id', Id) importId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'import_liste', importId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      return tx.one(`UPDATE import_liste SET statut = 'ABANDONNE' WHERE import_id = $1 RETURNING import_id, statut`, [importId]);
    });
  }

  @Get('packages/:id/datasheets-excel')
  @ApiOperation({ summary: 'Datasheets Excel ou PDF du package (révision en vigueur), avec l’état de leur import d’exigences ; un PDF est lu par l’IA (usage 2, v1.41)' })
  datasheetsExcel(@Moi() u: Utilisateur, @Param('id', Id) packageId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'package', packageId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      // La sécurité au niveau des lignes de la base masque les documents au-dessus de l'habilitation (v1.24)
      return tx.query(
        `SELECT d.document_id, d.reference, d.titre, rv.revision_id, rv.indice_revision, f.statut_antivirus, f.type_mime = 'application/pdf' AS pdf,
                (SELECT count(*)::int FROM document_composant dc WHERE dc.document_id = d.document_id) AS nb_composants,
                t.statut AS import_statut, t.message AS import_message
           FROM document d JOIN revision_document rv ON rv.document_id = d.document_id AND rv.en_vigueur
           JOIN fichier f ON f.fichier_id = rv.fichier_id
           LEFT JOIN travail t ON t.type_travail = 'IMPORT_DATASHEET' AND t.fichier_id = f.fichier_id
          WHERE d.famille = 'DS' AND f.type_mime IN ('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')
            AND (d.package_id = $1 OR EXISTS (SELECT 1 FROM document_composant dc JOIN composant k USING (composant_id)
                                              WHERE dc.document_id = d.document_id AND k.package_id = $1))
          ORDER BY d.reference`,
        [packageId],
      );
    });
  }

  @Post('revisions/:id/import-exigences')
  @ApiOperation({ summary: 'Lire les exigences d’une datasheet d’Orvaine : Excel par Python, PDF par l’IA (exigences proposées, à vérifier) ; une exigence déjà saisie n’est jamais écrasée' })
  importerExigences(@Moi() u: Utilisateur, @Param('id', Id) revisionId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'revision', revisionId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, 'COMPOSANT_GERER');
      await tx.query(`SELECT demander_import_exigences($1)`, [revisionId]);
      return { revision_id: revisionId, statut: 'EN_ATTENTE' };
    });
  }
}
