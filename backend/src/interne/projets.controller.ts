import { ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { classification, Corps, dateIso, DocCorps, DocFiltres, Filtres, id, Id, montant, texte, texteOpt } from '../common/validation';
import { DbService } from '../db/db.service';
import { docsPackage, docsProjet } from './compteurs';

// E-97 : le code du projet (ORV-2026-001) et celui du package (MOT-01) sont générés par la base.
const NouveauProjet = z.object({
  nom: texte(2, 200),
  client_id: id.optional(),
  classification: classification.default('CONFIDENTIAL'),
});
// E-110 : le nom se modifie avec un motif (5 caractères au moins), gardé au journal par la base
const ModifProjet = z
  .object({ nom: texte(2, 200).optional(), motif: texte(5, 500).optional(), classification: classification.optional(), date_installation: dateIso.nullable().optional() })
  .refine((c) => c.nom === undefined || c.motif !== undefined, { message: 'motif obligatoire pour renommer le projet (5 caractères au moins)', path: ['motif'] });
// E-109 : le PM du projet affecte les ingénieurs et les SAV (un autre PM : ADM)
const MembreEquipe = z.object({ utilisateur_id: id, role_code: z.enum(['ING', 'SAV']) });
// v1.37 · N58 : responsable_technique = l'ING qui vérifie les documents techniques du projet (un seul ; la marque passe de l'un à l'autre)
const ModifMembre = z.object({ role_code: z.enum(['ING', 'SAV']).optional(), actif: z.boolean().optional(), responsable_technique: z.boolean().optional() });
const Cloture = z.object({ date_installation: dateIso });
const FiltreProjets = z.object({ statut: z.enum(['EN_COURS', 'CLOTURE', 'ARCHIVE', 'ANNULE']).optional() });
const Annulation = z.object({ motif: texte(5, 500) });
const NouveauPackage = z.object({
  type_package: z.string().trim().min(1, 'type de package obligatoire : il donne son code (MOT-01)'),
  nom: texte(2, 200),
  budget_min_eur: montant.nullable().optional(),
  budget_max_eur: montant.nullable().optional(),
});
const NouvelleOrganisation = z.object({
  nom: texte(2, 200),
  type_organisation: z.enum(['FOURNISSEUR', 'CLIENT', 'EPC']),
  pays: z.string().trim().length(2, 'code pays ISO à 2 lettres').toUpperCase().optional(),
  numero_tva: texteOpt(40),
});
const FiltreOrganisations = z.object({ type: z.enum(['FOURNISSEUR', 'CLIENT', 'EPC', 'ORVAINE']).optional() });

@ApiTags('Interne · Projets')
@ApiBearerAuth()
@Controller('interne')
export class ProjetsController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService) {}

  @Get('projets')
  @DocFiltres(FiltreProjets)
  @ApiOperation({ summary: 'Projets auxquels le compte est affecté, avec son rôle et l’avancement calculé (v_projet_avancement)' })
  liste(@Moi() u: Utilisateur, @Filtres(FiltreProjets) f: z.infer<typeof FiltreProjets>) {
    return this.db.tx(u.id, (tx) =>
      tx.query(
        `SELECT p.projet_id, p.code_projet, p.nom, p.statut, p.classification, p.date_installation, p.date_cloture, p.archive_le,
                c.nom AS client, a.role_code AS mon_role, av.nb_packages, av.nb_packages_commandes, av.avancement_pct,
                ${docsProjet('p.projet_id', "a.role_code = 'SAV'")} AS nb_documents
           FROM affectation a
           JOIN projet p USING (projet_id)
           LEFT JOIN organisation c ON c.organisation_id = p.client_id
           JOIN v_projet_avancement av ON av.projet_id = p.projet_id
          WHERE a.utilisateur_id = $1 AND a.actif AND (($2::text IS NULL AND p.statut <> 'ANNULE') OR p.statut = $2)
          ORDER BY p.statut, p.code_projet`,
        [u.id, f.statut ?? null],
      ),
    );
  }

  @Post('projets')
  @DocCorps(NouveauProjet)
  @ApiOperation({ summary: 'Créer un projet (PM) ; code généré par la base (ORV-2026-001, E-97) ; le créateur en devient le PM' })
  creer(@Moi() u: Utilisateur, @Corps(NouveauProjet) c: z.infer<typeof NouveauProjet>) {
    this.droits.exigerGlobal(u, 'PROJET_CREER');
    return this.db.tx(u.id, async (tx) => {
      if (c.client_id) {
        const org = await tx.one(`SELECT type_organisation FROM organisation WHERE organisation_id = $1 AND actif`, [c.client_id]);
        if (org?.type_organisation !== 'CLIENT') throw new ForbiddenException('Le client choisi n’est pas une organisation cliente active.');
      }
      return tx.one(
        `INSERT INTO projet (nom, client_id, classification, cree_par) VALUES ($1, $2, $3, 0)
         RETURNING projet_id, code_projet, nom, statut, classification`,
        [c.nom, c.client_id ?? null, c.classification],
      );
    });
  }

  @Get('projets/:id')
  @ApiOperation({ summary: 'Fiche projet : chiffres clés, packages, équipe (budget masqué au SAV)' })
  fiche(@Moi() u: Utilisateur, @Param('id', Id) projetId: number) {
    return this.db.tx(u.id, async (tx) => {
      const role = await this.droits.exigerProjet(tx, u, projetId, ['COMPOSANT_GERER', 'SAV_CONSULTER', 'RFQ_CONSULTER']);
      const voitAchat = role !== 'SAV';
      const projet = await tx.one(
        `SELECT p.projet_id, p.code_projet, p.nom, p.statut, p.classification, p.date_installation, p.date_cloture, p.archive_le, p.cree_le,
                p.client_id, c.nom AS client, trim(coalesce(cr.prenom || ' ', '') || cr.nom) AS cree_par_nom, av.avancement_pct, av.nb_packages, av.nb_packages_commandes
           FROM projet p LEFT JOIN organisation c ON c.organisation_id = p.client_id
           JOIN utilisateur cr ON cr.utilisateur_id = p.cree_par
           JOIN v_projet_avancement av ON av.projet_id = p.projet_id
          WHERE p.projet_id = $1`,
        [projetId],
      );
      const packages = await tx.query(
        `SELECT pk.package_id, pk.code_package, pk.nom, pk.type_package, pk.statut,
                ${voitAchat ? 'pk.budget_min_eur, pk.budget_max_eur,' : ''}
                (SELECT count(*) FROM composant k WHERE k.package_id = pk.package_id) AS nb_composants,
                ${docsPackage('pk.package_id', String(!voitAchat))} AS nb_documents,
                r.rfq_id, r.numero_rfq, r.statut AS statut_rfq, r.date_limite,
                (SELECT count(*) FROM offre o WHERE o.rfq_id = r.rfq_id) AS nb_offres,
                pe.etape, pe.avancement_pct AS etape_pct   -- base v1.26 · E-153 : étape d'achat lue par la base
           FROM package pk LEFT JOIN rfq r ON r.package_id = pk.package_id
           JOIN v_package_etape pe ON pe.package_id = pk.package_id
          WHERE pk.projet_id = $1 ORDER BY pk.code_package`,
        [projetId],
      );
      const chiffres = await tx.one(
        `SELECT (SELECT count(*) FROM composant WHERE projet_id = $1) AS composants,
                (SELECT count(*) FROM alias_composant WHERE projet_id = $1 AND actif) AS alias,
                ${docsProjet('$1', String(!voitAchat))} AS documents,
                (SELECT count(*) FROM revision_document rv JOIN document d USING (document_id) WHERE d.projet_id = $1) AS revisions,
                ${voitAchat ? '(SELECT sum(budget_min_eur) FROM package WHERE projet_id = $1) AS budget_min, (SELECT sum(budget_max_eur) FROM package WHERE projet_id = $1) AS budget_max' : 'NULL AS budget_min, NULL AS budget_max'}`,
        [projetId],
      );
      const equipe = await tx.query(
        `SELECT a.utilisateur_id, trim(coalesce(x.prenom || ' ', '') || x.nom) AS nom, a.role_code AS role, a.actif, habilitation_de(x.utilisateur_id) AS habilitation,
                a.responsable_technique
           FROM affectation a JOIN utilisateur x USING (utilisateur_id) WHERE a.projet_id = $1 AND a.actif
          ORDER BY CASE a.role_code WHEN 'PM' THEN 1 WHEN 'ING' THEN 2 ELSE 3 END, x.nom`,
        [projetId],
      );
      // v1.37 · N58, T4 : qualité de l'ingénierie du projet (documents approuvés au premier passage, demandes de modification)
      const qualite = role === 'SAV' ? null : (await tx.one(`SELECT * FROM v_kpi_validation_documents WHERE projet_id = $1`, [projetId])) ?? null;
      if (role === 'SAV') await tx.query(`SELECT journaliser_lecture('CONSULTATION', 'projet', $1, $2)`, [String(projetId), projetId]);
      return { projet, mon_role: role, packages, chiffres, equipe, qualite };
    });
  }

  @Patch('projets/:id')
  @DocCorps(ModifProjet)
  @ApiOperation({ summary: 'Modifier le nom (avec motif, gardé au journal, E-110), la classification ou la date d’installation (PM du projet) ; le code ne change jamais' })
  modifier(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(ModifProjet) c: z.infer<typeof ModifProjet>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'PACKAGE_GERER');
      if (c.motif) await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      return tx.one(
        `UPDATE projet SET nom = COALESCE($2, nom), classification = COALESCE($3, classification),
                date_installation = CASE WHEN $5 THEN $4::date ELSE date_installation END
          WHERE projet_id = $1 RETURNING projet_id, nom, classification, date_installation, statut`,
        [projetId, c.nom ?? null, c.classification ?? null, c.date_installation ?? null, c.date_installation !== undefined],
      );
    });
  }

  // ------------------------------------------------------------------ Équipe du projet (E-109)
  @Get('projets/:id/equipe')
  @ApiOperation({ summary: 'Équipe du projet (affectations actives et retirées) et comptes internes affectables (PM du projet)' })
  equipe(@Moi() u: Utilisateur, @Param('id', Id) projetId: number) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'AFFECTATION_GERER');
      const membres = await tx.query(
        `SELECT a.utilisateur_id, trim(coalesce(x.prenom || ' ', '') || x.nom) AS nom, x.role_defaut, a.role_code, a.actif, a.affecte_le,
                a.utilisateur_id = $2 AS moi, habilitation_de(x.utilisateur_id) AS habilitation, a.responsable_technique
           FROM affectation a JOIN utilisateur x USING (utilisateur_id) WHERE a.projet_id = $1
          ORDER BY a.actif DESC, CASE a.role_code WHEN 'PM' THEN 1 WHEN 'ING' THEN 2 ELSE 3 END, x.nom`,
        [projetId, u.id],
      );
      // Comptes internes actifs, hors ADM, pas encore actifs sur le projet : nom et groupe seulement (pas d'e-mail)
      const affectables = await tx.query(
        `SELECT x.utilisateur_id, trim(coalesce(x.prenom || ' ', '') || x.nom) AS nom, x.role_defaut, habilitation_de(x.utilisateur_id) AS habilitation
           FROM utilisateur x
          WHERE x.actif AND x.role_defaut IN ('ING', 'PM', 'SAV')
            AND NOT EXISTS (SELECT 1 FROM affectation a WHERE a.projet_id = $1 AND a.utilisateur_id = x.utilisateur_id AND a.actif)
          ORDER BY x.nom`,
        [projetId],
      );
      return { membres, affectables };
    });
  }

  @Post('projets/:id/equipe')
  @DocCorps(MembreEquipe)
  @ApiOperation({ summary: 'Affecter un ingénieur ou un SAV au projet (PM du projet) ; réactive une affectation retirée. Un autre PM : ADM' })
  affecter(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(MembreEquipe) c: z.infer<typeof MembreEquipe>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'AFFECTATION_GERER');
      return tx.one(
        `INSERT INTO affectation (projet_id, utilisateur_id, role_code, affecte_par) VALUES ($1, $2, $3, 0)
         ON CONFLICT (projet_id, utilisateur_id) DO UPDATE SET role_code = EXCLUDED.role_code, actif = true
         RETURNING projet_id, utilisateur_id, role_code, actif`,
        [projetId, c.utilisateur_id, c.role_code],
      );
    });
  }

  @Patch('projets/:id/equipe/:utilisateur')
  @DocCorps(ModifMembre)
  @ApiOperation({ summary: 'Changer le rôle (ING ou SAV), retirer une personne du projet (désactivation, jamais suppression) ou désigner le responsable technique, qui vérifie les documents (PM du projet)' })
  modifierMembre(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Param('utilisateur', Id) cible: number, @Corps(ModifMembre) c: z.infer<typeof ModifMembre>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'AFFECTATION_GERER');
      // v1.37 · N58 : un seul responsable technique par projet ; le désigner retire d'abord la marque au précédent
      // (même transaction : jamais deux à la fois, jamais de trou si la désignation est refusée par la base)
      if (c.responsable_technique) {
        await tx.query(`UPDATE affectation SET responsable_technique = false WHERE projet_id = $1 AND responsable_technique AND utilisateur_id <> $2`, [projetId, cible]);
      }
      const r = await tx.one(
        `UPDATE affectation SET role_code = COALESCE($3, role_code), actif = COALESCE($4, actif), responsable_technique = COALESCE($5, responsable_technique)
          WHERE projet_id = $1 AND utilisateur_id = $2
         RETURNING projet_id, utilisateur_id, role_code, actif, responsable_technique`,
        [projetId, cible, c.role_code ?? null, c.actif ?? null, c.responsable_technique ?? null],
      );
      if (!r) throw new NotFoundException('Cette personne n’est pas affectée au projet.');
      return r;
    });
  }

  @Post('projets/:id/cloture')
  @DocCorps(Cloture)
  @ApiOperation({ summary: 'Clôturer le projet (PM) : date d’installation chez le client obligatoire' })
  cloturer(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(Cloture) c: z.infer<typeof Cloture>) {
    return this.changerStatut(u, projetId, 'EN_COURS', 'CLOTURE', c.date_installation);
  }

  @Post('projets/:id/reouverture')
  @ApiOperation({ summary: 'Rouvrir un projet clôturé (PM) : retour « en cours »' })
  rouvrir(@Moi() u: Utilisateur, @Param('id', Id) projetId: number) {
    return this.changerStatut(u, projetId, 'CLOTURE', 'EN_COURS');
  }

  @Post('projets/:id/reprise')
  @ApiOperation({ summary: 'Reprendre un projet archivé (PM) : retour « clôturé », lecture et écriture rétablies' })
  reprendre(@Moi() u: Utilisateur, @Param('id', Id) projetId: number) {
    return this.changerStatut(u, projetId, 'ARCHIVE', 'CLOTURE');
  }

  @Post('projets/:id/annulation')
  @DocCorps(Annulation)
  @ApiOperation({ summary: 'Annuler un projet créé par erreur (PM) : motif obligatoire, gardé au journal ; impossible dès qu’une RFQ est publiée ; rien n’est effacé' })
  annuler(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(Annulation) c: z.infer<typeof Annulation>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'PROJET_CLOTURER');
      const actuel = (await tx.one(`SELECT statut FROM projet WHERE projet_id = $1`, [projetId]))!.statut;
      if (actuel !== 'EN_COURS') throw new ConflictException('Action impossible : seul un projet en cours peut être annulé.');
      await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      return tx.one(`UPDATE projet SET statut = 'ANNULE' WHERE projet_id = $1 RETURNING projet_id, statut`, [projetId]);
    });
  }

  private changerStatut(u: Utilisateur, projetId: number, depuis: string, statut: string, dateInstallation?: string) {
    const libelle: Record<string, string> = { EN_COURS: 'en cours', CLOTURE: 'clôturé', ARCHIVE: 'archivé', ANNULE: 'annulé' };
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'PROJET_CLOTURER'); // Droits v1.1 (Cyber 7, US-33)
      const actuel = (await tx.one(`SELECT statut FROM projet WHERE projet_id = $1`, [projetId]))!.statut;
      if (actuel !== depuis) throw new ConflictException(`Action impossible : le projet est ${libelle[actuel]} (attendu : ${libelle[depuis]}).`);
      return tx.one(
        `UPDATE projet SET statut = $2, date_installation = COALESCE($3::date, date_installation) WHERE projet_id = $1
         RETURNING projet_id, statut, date_installation, date_cloture, archive_le`,
        [projetId, statut, dateInstallation ?? null],
      );
    });
  }

  // ------------------------------------------------------------------ Packages
  @Post('projets/:id/packages')
  @DocCorps(NouveauPackage)
  @ApiOperation({ summary: 'Créer un package (PM du projet) ; code généré par la base à partir du type (MOT-01, E-97)' })
  creerPackage(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(NouveauPackage) c: z.infer<typeof NouveauPackage>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'PACKAGE_GERER');
      return tx.one(
        `INSERT INTO package (projet_id, type_package, nom, budget_min_eur, budget_max_eur, cree_par)
         VALUES ($1, $2, $3, $4, $5, 0) RETURNING package_id, code_package, nom, statut`,
        [projetId, c.type_package, c.nom, c.budget_min_eur ?? null, c.budget_max_eur ?? null],
      );
    });
  }

  // ------------------------------------------------------------------ Organisations (listes de choix)
  @Get('organisations')
  @DocFiltres(FiltreOrganisations)
  @ApiOperation({ summary: 'Organisations actives (clients, fournisseurs, EPC) pour les listes de choix' })
  organisations(@Moi() u: Utilisateur, @Filtres(FiltreOrganisations) f: z.infer<typeof FiltreOrganisations>) {
    if (u.role === 'SAV') throw new ForbiddenException('Accès refusé : réservé à l’ingénieur, au PM et à l’ADM.');
    return this.db.tx(u.id, (tx) =>
      tx.query(
        `SELECT organisation_id, nom, type_organisation, pays, numero_tva, actif FROM organisation
          WHERE ($1::text IS NULL OR type_organisation = $1) AND actif ORDER BY nom`,
        [f.type ?? null],
      ),
    );
  }

  @Post('organisations')
  @DocCorps(NouvelleOrganisation)
  @ApiOperation({ summary: 'Créer une organisation cliente, fournisseur ou EPC (PM ou ADM, règle de la base)' })
  creerOrganisation(@Moi() u: Utilisateur, @Corps(NouvelleOrganisation) c: z.infer<typeof NouvelleOrganisation>) {
    if (u.role !== 'PM' && u.role !== 'ADM') throw new ForbiddenException('Création d’une organisation : réservée au PM et à l’ADM.');
    return this.db.tx(u.id, (tx) =>
      tx.one(
        `INSERT INTO organisation (nom, type_organisation, pays, numero_tva) VALUES ($1, $2, $3, $4)
         RETURNING organisation_id, nom, type_organisation, pays`,
        [c.nom, c.type_organisation, c.pays ?? null, c.numero_tva ?? null],
      ),
    );
  }
}
