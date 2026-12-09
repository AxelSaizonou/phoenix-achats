import { BadRequestException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { Corps, DocCorps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { DbService } from '../db/db.service';
import { actionJournal, evenementsJournal } from './pilotage.controller';

const NouveauCompte = z.object({
  email: z.string().trim().toLowerCase().email('adresse e-mail invalide'),
  nom: texte(1, 120),
  prenom: texteOpt(120),
  role_defaut: z.enum(['ING', 'PM', 'SAV', 'ADM']),
  mfa_active: z.boolean().default(true),
});
const ModifCompte = z.object({ nom: texte(1, 120).optional(), prenom: texteOpt(120), role_defaut: z.enum(['ING', 'PM', 'SAV', 'ADM']).optional(), actif: z.boolean().optional(), mfa_active: z.boolean().optional() });
const Reactivation = z.object({ motif: texte(5, 500) });
// v1.23 · E-144 : anonymisation seulement à la fin de la conservation ou sur décision écrite du DPO, avec un motif
const Anonymisation = z.object({ cause: z.enum(['DECISION_DPO', 'FIN_CONSERVATION']), motif: texte(5, 500) });
// v1.23 · E-146 : habilitation d'un compte interne, fixée par l'ADM avec un motif
const Habilitation = z.object({ niveau: z.enum(['PUBLIC', 'RESTRICTED', 'CONFIDENTIAL', 'SECRET']), motif: texte(5, 500) });
// v1.23 · E-147 : annotation d'une entrée du journal par l'ADM ; l'entrée d'origine ne change jamais.
// L'horodatage de l'entrée est relu dans la base : celui que l'écran reçoit est arrondi à la milliseconde
// (dates JavaScript), alors que la base le garde à la microseconde (recette du 18/11).
const Annotation = z.object({ texte: texte(5, 2000) });
const Affectation = z.object({ utilisateur_id: id, role_code: z.enum(['ING', 'PM', 'SAV']) });
const ModifAffectation = z.object({ role_code: z.enum(['ING', 'PM', 'SAV']).optional(), actif: z.boolean().optional() });
const FiltreComptes = z.object({ type: z.enum(['internes', 'fournisseurs']).default('internes') });
// US-26, TR-36 (écart de la recette du 18/11) : l'ADM filtre aussi par projet, par personne et par type d'action
const FiltreJournal = z.object({
  jours: z.coerce.number().int().min(1).max(3650).default(7), limite: z.coerce.number().int().min(1).max(1000).default(200),
  objet: z.string().trim().max(60).optional(), personne: id.optional(), categorie: z.enum(['METIER', 'TECHNIQUE']).optional(),
  action: actionJournal.optional(), projet: id.optional(),
});

// Référentiels gérés par l'ADM : table → colonnes modifiables (le code n'est jamais modifié)
const REFERENTIELS: Record<string, { colonnes: string[]; schema: z.ZodObject }> = {
  unite: { colonnes: ['libelle', 'grandeur'], schema: z.object({ code: texte(1, 20), libelle: texte(1, 120), grandeur: texte(1, 60) }) },
  caracteristique: {
    colonnes: ['libelle'],
    schema: z.object({ code: texte(2, 60).regex(/^[A-Z0-9_]+$/, 'majuscules, chiffres et _'), libelle: texte(2, 200), type_valeur: z.enum(['NUMERIQUE', 'TEXTE']), unite: z.string().optional() }),
  },
  famille_document: { colonnes: ['libelle'], schema: z.object({ code: texte(2, 20).regex(/^[A-Z0-9_]+$/), libelle: texte(2, 120) }) },
  type_package: { colonnes: ['libelle'], schema: z.object({ code: texte(2, 10).regex(/^[A-Z0-9]+$/), libelle: texte(2, 120) }) },
  type_composant: { colonnes: ['libelle'], schema: z.object({ code: texte(2, 30).regex(/^[A-Z0-9_]+$/), libelle: texte(2, 120), nature: z.enum(['EQUIPEMENT', 'COMPOSANT', 'INSTRUMENT']) }) },
  devise: { colonnes: ['libelle'], schema: z.object({ code: z.string().trim().length(3).toUpperCase(), libelle: texte(2, 120) }) },
  statut_documentaire: { colonnes: ['libelle'], schema: z.object({ code: texte(2, 10).regex(/^[A-Z]+$/), libelle: texte(2, 120), ordre: z.coerce.number().int().positive() }) },
  niveau_classification: { colonnes: ['libelle'], schema: z.object({ code: texte(2, 20), libelle: texte(2, 120), rang: z.coerce.number().int().positive() }) },
};
const ModifReferentiel = z.object({ libelle: texte(1, 200).optional(), grandeur: texte(1, 60).optional(), actif: z.boolean().optional() });
const ModifParametre = z.object({ valeur: texte(1, 200) });
// E-111 : types de composant admis par type de package (référentiel de liens, géré par l'ADM)
const TypeAdmis = z.object({ type_package: texte(1, 10), type_composant: texte(1, 30) });
// v1.14 : caractéristiques proposées à la saisie des exigences, par type de composant
const CaracteristiqueProposee = z.object({ type_composant: texte(1, 30), caracteristique: texte(1, 60) });

@ApiTags('Interne · Administration (ADM)')
@ApiBearerAuth()
@Controller('interne')
export class AdminController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService) {}

  private adm(u: Utilisateur, action: string) {
    if (u.role !== 'ADM') throw new ForbiddenException('Administration : réservée à l’ADM.');
    this.droits.exigerGlobal(u, action);
  }

  @Get('admin/utilisateurs')
  @DocFiltres(FiltreComptes)
  @ApiOperation({ summary: 'Comptes internes ou fournisseurs (ADM)' })
  comptes(@Moi() u: Utilisateur, @Filtres(FiltreComptes) f: z.infer<typeof FiltreComptes>) {
    this.adm(u, 'COMPTE_INTERNE_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.query(
        `SELECT x.utilisateur_id, x.email, x.nom, x.prenom, x.role_defaut, x.mfa_active, x.actif, x.cree_le, o.nom AS organisation,
                h.niveau AS habilitation, h.motif AS habilitation_motif, h.fixee_le AS habilitation_le,
                (SELECT count(*) FROM affectation a WHERE a.utilisateur_id = x.utilisateur_id AND a.actif) AS nb_affectations
           FROM utilisateur x JOIN organisation o USING (organisation_id) LEFT JOIN habilitation h USING (utilisateur_id)
          WHERE (x.role_defaut = 'FOU') = $1 ORDER BY x.actif DESC, x.nom`,
        [f.type === 'fournisseurs'],
      ),
    );
  }

  @Post('admin/utilisateurs')
  @DocCorps(NouveauCompte)
  @ApiOperation({ summary: 'Créer un compte interne Orvaine (ADM)' })
  creerCompte(@Moi() u: Utilisateur, @Corps(NouveauCompte) c: z.infer<typeof NouveauCompte>) {
    this.adm(u, 'COMPTE_INTERNE_GERER');
    return this.db.tx(u.id, async (tx) => {
      const orvaine = await tx.one(`SELECT organisation_id FROM organisation WHERE type_organisation = 'ORVAINE' AND actif ORDER BY organisation_id LIMIT 1`);
      return tx.one(
        `INSERT INTO utilisateur (organisation_id, email, nom, prenom, role_defaut, mfa_active) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING utilisateur_id, email, role_defaut`,
        [orvaine!.organisation_id, c.email, c.nom, c.prenom ?? null, c.role_defaut, c.mfa_active],
      );
    });
  }

  @Patch('admin/utilisateurs/:id')
  @DocCorps(ModifCompte)
  @ApiOperation({ summary: 'Modifier ou désactiver un compte (ADM) ; aucun compte n’est supprimé' })
  modifierCompte(@Moi() u: Utilisateur, @Param('id', Id) cible: number, @Corps(ModifCompte) c: z.infer<typeof ModifCompte>) {
    this.adm(u, 'COMPTE_INTERNE_GERER');
    if (cible === u.id && c.actif === false) throw new BadRequestException('Vous ne pouvez pas désactiver votre propre compte.');
    if (cible === u.id && c.role_defaut && c.role_defaut !== u.role) throw new BadRequestException('Vous ne pouvez pas changer le rôle de votre propre compte (E-121).');
    return this.db.tx(u.id, (tx) =>
      tx.one(
        `UPDATE utilisateur SET nom = COALESCE($2, nom), prenom = COALESCE($3, prenom), role_defaut = COALESCE($4, role_defaut),
                actif = COALESCE($5, actif), mfa_active = COALESCE($6, mfa_active)
          WHERE utilisateur_id = $1 RETURNING utilisateur_id, nom, prenom, role_defaut, actif, mfa_active`,
        [cible, c.nom ?? null, c.prenom ?? null, c.role_defaut ?? null, c.actif ?? null, c.mfa_active ?? null],
      ),
    );
  }

  // v1.19 · Réactivation d'un compte désactivé (interne ou fournisseur) : motif obligatoire, gardé au journal par la base ;
  // un compte anonymisé ne se réactive jamais. Évite de recréer un compte et de couper son historique.
  @Post('admin/utilisateurs/:id/reactivation')
  @DocCorps(Reactivation)
  @ApiOperation({ summary: 'Réactiver un compte désactivé (ADM) : motif obligatoire, gardé au journal ; jamais un compte anonymisé' })
  reactiver(@Moi() u: Utilisateur, @Param('id', Id) cible: number, @Corps(Reactivation) c: z.infer<typeof Reactivation>) {
    this.adm(u, 'COMPTE_INTERNE_GERER');
    return this.db.tx(u.id, async (tx) => {
      await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      const r = await tx.one(`UPDATE utilisateur SET actif = true WHERE utilisateur_id = $1 AND NOT actif RETURNING utilisateur_id, actif`, [cible]);
      if (!r) throw new NotFoundException('Compte introuvable ou déjà actif.');
      return r;
    });
  }

  @Post('admin/utilisateurs/:id/anonymisation')
  @DocCorps(Anonymisation)
  @ApiOperation({ summary: 'Anonymiser un compte (RGPD, ADM) : seulement à la fin de la conservation (25 ans après la clôture) ou sur décision du DPO, motif obligatoire ; irréversible (E-144)' })
  anonymiser(@Moi() u: Utilisateur, @Param('id', Id) cible: number, @Corps(Anonymisation) c: z.infer<typeof Anonymisation>) {
    this.adm(u, 'COMPTE_ANONYMISER'); // Droits v1.1 (Cyber 7, US-34)
    if (cible === u.id) throw new BadRequestException('Vous ne pouvez pas anonymiser votre propre compte.');
    return this.db.tx(u.id, async (tx) => {
      await tx.query(`SELECT set_config('phoenix.motif', $1, true)`, [c.motif]); // lu par la base (exiger_motif)
      await tx.query(`SELECT anonymiser_utilisateur($1, $2)`, [cible, c.cause]);
      return { utilisateur_id: cible, anonymise: true };
    });
  }

  // v1.23 · E-146 : habilitation par personne ; la base refuse de la baisser sous le niveau d'un projet où la personne est affectée
  @Put('admin/utilisateurs/:id/habilitation')
  @DocCorps(Habilitation)
  @ApiOperation({ summary: 'Fixer l’habilitation d’un compte interne (ADM) : niveau maximal lu ou déposé, motif gardé au journal (E-146)' })
  fixerHabilitation(@Moi() u: Utilisateur, @Param('id', Id) cible: number, @Corps(Habilitation) c: z.infer<typeof Habilitation>) {
    this.adm(u, 'COMPTE_INTERNE_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.one(
        `INSERT INTO habilitation (utilisateur_id, niveau, motif, fixee_par) VALUES ($1, $2, $3, 0)
         ON CONFLICT (utilisateur_id) DO UPDATE SET niveau = EXCLUDED.niveau, motif = EXCLUDED.motif
         RETURNING utilisateur_id, niveau, motif, fixee_le`,
        [cible, c.niveau, c.motif],
      ),
    );
  }

  @Get('admin/projets')
  @ApiOperation({ summary: 'Projets (code, nom, statut) pour gérer les affectations — sans contenu métier (ADM)' })
  projets(@Moi() u: Utilisateur) {
    this.adm(u, 'AFFECTATION_GERER');
    return this.db.tx(u.id, (tx) => tx.query(`SELECT projet_id, code_projet, nom, statut FROM projet ORDER BY code_projet`));
  }

  @Get('admin/projets/:id/affectations')
  @ApiOperation({ summary: 'Affectations d’un projet (ADM)' })
  affectations(@Moi() u: Utilisateur, @Param('id', Id) projetId: number) {
    this.adm(u, 'AFFECTATION_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.query(
        `SELECT a.utilisateur_id, trim(coalesce(x.prenom || ' ', '') || x.nom) AS nom, x.role_defaut, a.role_code, a.actif, a.affecte_le,
                habilitation_de(x.utilisateur_id) AS habilitation
           FROM affectation a JOIN utilisateur x USING (utilisateur_id) WHERE a.projet_id = $1 ORDER BY a.actif DESC, a.role_code, x.nom`,
        [projetId],
      ),
    );
  }

  @Post('admin/projets/:id/affectations')
  @DocCorps(Affectation)
  @ApiOperation({ summary: 'Affecter une personne à un projet avec un rôle (ADM) ; réactive une affectation retirée' })
  affecter(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Corps(Affectation) c: z.infer<typeof Affectation>) {
    this.adm(u, 'AFFECTATION_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.one(
        `INSERT INTO affectation (projet_id, utilisateur_id, role_code, affecte_par) VALUES ($1, $2, $3, 0)
         ON CONFLICT (projet_id, utilisateur_id) DO UPDATE SET role_code = EXCLUDED.role_code, actif = true
         RETURNING projet_id, utilisateur_id, role_code, actif`,
        [projetId, c.utilisateur_id, c.role_code],
      ),
    );
  }

  @Patch('admin/projets/:id/affectations/:utilisateur')
  @DocCorps(ModifAffectation)
  @ApiOperation({ summary: 'Changer le rôle ou retirer une affectation (désactivation, jamais suppression) (ADM)' })
  modifierAffectation(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Param('utilisateur', Id) cible: number, @Corps(ModifAffectation) c: z.infer<typeof ModifAffectation>) {
    this.adm(u, 'AFFECTATION_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.one(
        `UPDATE affectation SET role_code = COALESCE($3, role_code), actif = COALESCE($4, actif) WHERE projet_id = $1 AND utilisateur_id = $2
         RETURNING projet_id, utilisateur_id, role_code, actif`,
        [projetId, cible, c.role_code ?? null, c.actif ?? null],
      ),
    );
  }

  @Get('admin/journal')
  @DocFiltres(FiltreJournal)
  @ApiOperation({ summary: 'Journal global (ADM) : qui, quand, quelle action, sur quel objet — sans le contenu métier (avant / après)' })
  journal(@Moi() u: Utilisateur, @Filtres(FiltreJournal) f: z.infer<typeof FiltreJournal>) {
    this.adm(u, 'JOURNAL_CONSULTER');
    return this.db.tx(u.id, (tx) => evenementsJournal(tx, f.projet ?? null, f, false));
  }

  @Post('admin/journal/:id/annotations')
  @DocCorps(Annotation)
  @ApiOperation({ summary: 'Annoter une entrée du journal (ADM) : correction ou complément ; l’entrée d’origine ne change jamais (E-147, D-26)' })
  annoter(@Moi() u: Utilisateur, @Param('id', Id) journalId: number, @Corps(Annotation) c: z.infer<typeof Annotation>) {
    this.adm(u, 'JOURNAL_ANNOTER');
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(
        `INSERT INTO annotation_journal (journal_id, horodatage, texte, annote_par)
         SELECT journal_id, horodatage, $2, 0 FROM journal WHERE journal_id = $1
         RETURNING annotation_id, journal_id, texte, annote_le`,
        [journalId, c.texte],
      );
      if (!r) throw new NotFoundException('Entrée du journal introuvable.');
      return r;
    });
  }

  // ------------------------------------------------------------------ Référentiels et paramètres
  @Post('admin/referentiels/:table')
  @ApiOperation({ summary: 'Ajouter une valeur à une liste contrôlée (ADM)' })
  ajouterValeur(@Moi() u: Utilisateur, @Param('table') table: string, @Corps(z.record(z.string(), z.unknown())) corps: Record<string, unknown>) {
    this.adm(u, 'REFERENCE_GERER');
    const def = REFERENTIELS[table];
    if (!def) throw new BadRequestException('Liste inconnue.');
    const r = def.schema.safeParse(corps);
    if (!r.success) throw new BadRequestException('Données invalides — ' + r.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`).join(' ; '));
    const cols = Object.keys(r.data).filter((k) => r.data[k] !== undefined && r.data[k] !== '');
    return this.db.tx(u.id, (tx) =>
      tx.one(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *`, cols.map((k) => r.data[k])),
    );
  }

  @Patch('admin/referentiels/:table/:code')
  @DocCorps(ModifReferentiel)
  @ApiOperation({ summary: 'Modifier le libellé ou désactiver une valeur (ADM) ; une valeur n’est jamais supprimée' })
  modifierValeur(@Moi() u: Utilisateur, @Param('table') table: string, @Param('code') code: string, @Corps(ModifReferentiel) c: z.infer<typeof ModifReferentiel>) {
    this.adm(u, 'REFERENCE_GERER');
    const def = REFERENTIELS[table];
    if (!def) throw new BadRequestException('Liste inconnue.');
    const sets: string[] = [];
    const params: unknown[] = [code];
    for (const k of ['libelle', 'grandeur', 'actif'] as const) {
      if (c[k] === undefined || (k !== 'actif' && !def.colonnes.includes(k))) continue;
      params.push(c[k]);
      sets.push(`${k} = $${params.length}`);
    }
    if (!sets.length) throw new BadRequestException('Rien à modifier.');
    return this.db.tx(u.id, (tx) => tx.one(`UPDATE ${table} SET ${sets.join(', ')} WHERE code = $1 RETURNING *`, params));
  }

  @Post('admin/types-par-package')
  @DocCorps(TypeAdmis)
  @ApiOperation({ summary: 'Admettre un type de composant dans un type de package (ADM, E-111)' })
  admettreType(@Moi() u: Utilisateur, @Corps(TypeAdmis) c: z.infer<typeof TypeAdmis>) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.one(`INSERT INTO type_package_composant (type_package, type_composant) VALUES ($1, $2) RETURNING type_package, type_composant`, [c.type_package, c.type_composant]),
    );
  }

  @Delete('admin/types-par-package/:typePackage/:typeComposant')
  @ApiOperation({ summary: 'Retirer un type de composant d’un type de package (ADM, E-111) ; les composants déjà créés ne changent pas' })
  retirerType(@Moi() u: Utilisateur, @Param('typePackage') typePackage: string, @Param('typeComposant') typeComposant: string) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(`DELETE FROM type_package_composant WHERE type_package = $1 AND type_composant = $2 RETURNING type_package, type_composant`, [typePackage, typeComposant]);
      if (!r) throw new NotFoundException('Ce type n’est pas admis dans ce type de package.');
      return { ...r, retire: true };
    });
  }

  @Post('admin/caracteristiques-par-type')
  @DocCorps(CaracteristiqueProposee)
  @ApiOperation({ summary: 'Proposer une caractéristique pour un type de composant (ADM)' })
  proposerCaracteristique(@Moi() u: Utilisateur, @Corps(CaracteristiqueProposee) c: z.infer<typeof CaracteristiqueProposee>) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) =>
      tx.one(`INSERT INTO type_composant_caracteristique (type_composant, caracteristique) VALUES ($1, $2) RETURNING type_composant, caracteristique`, [c.type_composant, c.caracteristique]),
    );
  }

  @Delete('admin/caracteristiques-par-type/:typeComposant/:caracteristique')
  @ApiOperation({ summary: 'Ne plus proposer une caractéristique pour un type de composant (ADM) ; les exigences déjà saisies ne changent pas' })
  retirerCaracteristique(@Moi() u: Utilisateur, @Param('typeComposant') typeComposant: string, @Param('caracteristique') caracteristique: string) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, async (tx) => {
      const r = await tx.one(`DELETE FROM type_composant_caracteristique WHERE type_composant = $1 AND caracteristique = $2 RETURNING type_composant, caracteristique`, [typeComposant, caracteristique]);
      if (!r) throw new NotFoundException('Cette caractéristique n’est pas proposée pour ce type.');
      return { ...r, retire: true };
    });
  }

  @Get('admin/parametres')
  @ApiOperation({ summary: 'Paramètres (délai d’archivage…) (ADM)' })
  parametres(@Moi() u: Utilisateur) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) => tx.query(`SELECT code, valeur, libelle FROM parametre ORDER BY code`));
  }

  @Put('admin/parametres/:code')
  @DocCorps(ModifParametre)
  @ApiOperation({ summary: 'Modifier un paramètre (ADM)' })
  parametre(@Moi() u: Utilisateur, @Param('code') code: string, @Corps(ModifParametre) c: z.infer<typeof ModifParametre>) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) => tx.one(`UPDATE parametre SET valeur = $2 WHERE code = $1 RETURNING code, valeur, libelle`, [code, c.valeur]));
  }

  @Get('admin/organisations')
  @ApiOperation({ summary: 'Toutes les organisations, actives ou non (ADM)' })
  organisations(@Moi() u: Utilisateur) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) => tx.query(`SELECT organisation_id, nom, type_organisation, pays, actif FROM organisation ORDER BY type_organisation, nom`));
  }

  @Patch('admin/organisations/:id')
  @DocCorps(z.object({ actif: z.boolean() }))
  @ApiOperation({ summary: 'Activer ou désactiver une organisation (ADM)' })
  organisation(@Moi() u: Utilisateur, @Param('id', Id) orgId: number, @Corps(z.object({ actif: z.boolean() })) c: { actif: boolean }) {
    this.adm(u, 'REFERENCE_GERER');
    return this.db.tx(u.id, (tx) => tx.one(`UPDATE organisation SET actif = $2 WHERE organisation_id = $1 RETURNING organisation_id, actif`, [orgId, c.actif]));
  }
}

/** Listes de valeurs lues par tous les écrans (jamais en dur dans le code, R-DEV-15). */
@ApiTags('Interne · Référentiels')
@ApiBearerAuth()
@Controller('interne')
export class ReferentielsController {
  constructor(private readonly db: DbService) {}

  @Get('referentiels')
  @ApiOperation({ summary: 'Listes contrôlées : familles, types, caractéristiques, unités, devises, statuts, classification, pièces, types de composant par package (E-111)' })
  tout(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, (tx) => lireReferentiels(tx));
  }
}

export async function lireReferentiels(tx: any) {
  const q = (sql: string) => tx.query(sql);
  const [famille_document, type_package, type_composant, caracteristique, unite, devise, statut_documentaire, niveau_classification, type_piece, types_par_package, caracteristiques_par_type] = await Promise.all([
    q(`SELECT code, libelle, actif FROM famille_document ORDER BY libelle`),
    q(`SELECT code, libelle, actif FROM type_package ORDER BY code`),
    q(`SELECT code, libelle, nature, actif FROM type_composant ORDER BY libelle`),
    q(`SELECT code, libelle, type_valeur, unite, actif FROM caracteristique ORDER BY libelle`),
    q(`SELECT code, libelle, grandeur, actif FROM unite ORDER BY grandeur, code`),
    q(`SELECT code, libelle, actif FROM devise ORDER BY code`),
    q(`SELECT code, libelle, ordre, actif FROM statut_documentaire ORDER BY ordre`),
    q(`SELECT code, libelle, rang, actif FROM niveau_classification ORDER BY rang`),
    q(`SELECT type_piece AS code, libelle, sens FROM type_piece ORDER BY sens DESC, libelle`),
    q(`SELECT type_package, type_composant FROM type_package_composant ORDER BY type_package, type_composant`), // E-111
    q(`SELECT type_composant, caracteristique FROM type_composant_caracteristique ORDER BY type_composant, caracteristique`), // v1.14
  ]);
  return { famille_document, type_package, type_composant, caracteristique, unite, devise, statut_documentaire, niveau_classification, type_piece, types_par_package, caracteristiques_par_type };
}
