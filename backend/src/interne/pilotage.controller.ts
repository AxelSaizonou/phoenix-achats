import { Controller, Get, Header, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { DocFiltres, Filtres, id, Id } from '../common/validation';
import { documentCsv } from '../common/csv';
import { DbService, Tx } from '../db/db.service';
import { mesTaches } from './taches';

/** Type d'action du journal (INSERT, UPDATE, CONSULTATION, EXPORT, RENOMMAGE…) : filtre de US-26 et TR-36. */
export const actionJournal = z.string().trim().toUpperCase().regex(/^[A-Z_]{2,30}$/, 'type d’action : lettres majuscules et _');

const FiltreJournal = z.object({
  objet: z.string().trim().max(60).optional(),
  action: actionJournal.optional(), // US-26 : filtre par type d'action (écart de la recette du 18/11)
  personne: id.optional(),
  jours: z.coerce.number().int().min(1).max(3650).default(30),
  limite: z.coerce.number().int().min(1).max(1000).default(200),
  categorie: z.enum(['METIER', 'TECHNIQUE']).optional(), // v1.23 · E-147 : journal métier (par défaut à l'écran) ou technique
});

@ApiTags('Interne · Pilotage et journal')
@ApiBearerAuth()
@Controller('interne')
export class PilotageController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService) {}

  // v1.17 · Alerte « offre déposée » (C40) : la base crée l'alerte, le compte ne voit que les siennes
  @Get('notifications')
  @ApiOperation({ summary: 'Alertes du compte : les 20 plus récentes et le nombre de non lues (créées par la base, par exemple à chaque offre déposée)' })
  notifications(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => ({
      non_lues: Number((await tx.one(`SELECT count(*) AS n FROM notification WHERE destinataire_id = $1 AND lue_le IS NULL`, [u.id])).n),
      notifications: await tx.query(
        `SELECT notification_id, type_notification, objet_type, objet_id, texte, cree_le, lue_le
           FROM notification WHERE destinataire_id = $1 ORDER BY cree_le DESC, notification_id DESC LIMIT 20`, [u.id]),
    }));
  }

  @Post('notifications/:id/lecture')
  @ApiOperation({ summary: 'Marquer une alerte du compte comme lue (une seule fois ; la base refuse celle d’un autre compte)' })
  lireNotification(@Moi() u: Utilisateur, @Param('id', Id) id: number) {
    return this.db.tx(u.id, async (tx) => {
      const n = await tx.one(`SELECT destinataire_id, lue_le FROM notification WHERE notification_id = $1`, [id]);
      // Une alerte d'un autre compte n'existe pas pour celui-ci : 404, sans dire à qui elle appartient
      if (!n || Number(n.destinataire_id) !== u.id) throw new NotFoundException('Alerte introuvable.');
      if (n.lue_le) return { notification_id: id, lue_le: n.lue_le };
      return tx.one(`UPDATE notification SET lue_le = now() WHERE notification_id = $1 RETURNING notification_id, lue_le`, [id]);
    });
  }

  @Post('notifications/lecture')
  @ApiOperation({ summary: 'Marquer toutes les alertes non lues du compte comme lues' })
  lireToutes(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => ({
      lues: (await tx.query(`UPDATE notification SET lue_le = now() WHERE destinataire_id = $1 AND lue_le IS NULL RETURNING notification_id`, [u.id])).length,
    }));
  }

  // Indicateurs d'achat : les vues v_kpi_* de la base, limitées aux projets du compte (ING ou PM, hors annulés)
  @Get('indicateurs')
  @ApiOperation({ summary: 'Indicateurs d’achat des projets du compte : durée des consultations, taux de réponse, révisions, budget, qualité de l’extraction, approbation des documents au premier passage' })
  indicateurs(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => {
      const lus = (await tx.query(
        `SELECT p.projet_id, p.code_projet, p.classification, a.role_code AS role FROM affectation a JOIN projet p USING (projet_id)
          WHERE a.utilisateur_id = $1 AND a.actif AND a.role_code IN ('ING','PM') AND p.statut <> 'ANNULE'`, [u.id],
      ));
      const projets = await this.droits.filtrer(tx, u, lus, (p: any) => ({ role: p.role, action: 'RFQ_CONSULTER', niveau: p.classification }));
      const ids = projets.map((p: any) => Number(p.projet_id));
      const rfq = await tx.query(
        `SELECT r.rfq_id, r.numero_rfq, r.statut, p.code_projet, pk.code_package, d.jours, t.invites, t.offres, t.pct_reponse,
                (SELECT round(avg(nb_revisions), 1) FROM v_kpi_revisions v WHERE v.rfq_id = r.rfq_id) AS revisions_moyennes,
                q.nb_valeurs, q.pct_valide_tel_quel, q.pct_corrige, q.pct_non_trouve
           FROM rfq r JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id
           LEFT JOIN v_kpi_duree_rfq d ON d.rfq_id = r.rfq_id
           LEFT JOIN v_kpi_taux_reponse t ON t.rfq_id = r.rfq_id
           LEFT JOIN v_qualite_extraction q ON q.rfq_id = r.rfq_id
          WHERE pk.projet_id = ANY($1) ORDER BY p.code_projet, pk.code_package`, [ids],
      );
      const budget = await tx.query(
        `SELECT b.*, p.code_projet FROM v_kpi_ecart_budget b JOIN package pk USING (package_id) JOIN projet p ON p.projet_id = pk.projet_id
          WHERE pk.projet_id = ANY($1) ORDER BY p.code_projet, b.code_package`, [ids],
      );
      const avancement = await tx.query(`SELECT * FROM v_projet_avancement WHERE projet_id = ANY($1) ORDER BY code_projet`, [ids]);
      // v1.37 · N58, T4 : qualité de l'ingénierie, par projet (taux d'approbation au premier passage, demandes de modification)
      const validation = await tx.query(
        `SELECT p.code_projet, p.nom AS projet_nom, v.* FROM v_kpi_validation_documents v JOIN projet p USING (projet_id)
          WHERE v.projet_id = ANY($1) ORDER BY p.code_projet`, [ids],
      );
      return { rfq, budget, avancement, validation };
    });
  }

  @Get('taches')
  @ApiOperation({ summary: 'Mes tâches (amélioration 11) : tout ce qui attend le compte, sur chaque projet, selon le rôle que la base exige pour le faire' })
  taches(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, (tx) => mesTaches(tx, u.id, 500));
  }

  @Get('tableau-de-bord')
  @ApiOperation({ summary: 'Vue d’ensemble : chiffres, actions qui attendent le compte selon son rôle sur chaque projet, activité récente' })
  tableau(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => {
      // Un projet annulé ne compte plus et ne génère aucune tâche (E-132)
      const actif = `a.utilisateur_id = $1 AND a.actif AND a.projet_id NOT IN (SELECT projet_id FROM projet WHERE statut = 'ANNULE')`;
      const p = `(SELECT a.projet_id FROM affectation a WHERE ${actif})`;
      const pAchat = `(SELECT a.projet_id FROM affectation a WHERE ${actif} AND a.role_code IN ('ING','PM'))`;
      const chiffres = await tx.one(
        `SELECT (SELECT count(*) FROM projet WHERE projet_id IN ${p}) AS projets,
                (SELECT count(*) FROM projet WHERE projet_id IN ${p} AND statut = 'EN_COURS') AS projets_en_cours,
                (SELECT count(*) FROM rfq r JOIN package pk USING (package_id) WHERE pk.projet_id IN ${p} AND r.statut = 'PUBLIEE' AND now() <= r.date_limite) AS rfq_ouvertes,
                (SELECT count(*) FROM rfq r JOIN package pk USING (package_id) WHERE pk.projet_id IN ${p} AND r.statut = 'PUBLIEE' AND now() > r.date_limite) AS rfq_en_analyse,
                (SELECT count(*) FROM valeur_extraite ve JOIN version_offre v USING (version_id) JOIN offre o USING (offre_id)
                  WHERE projet_de_rfq(o.rfq_id) IN ${pAchat} AND ve.statut = 'A_VALIDER' AND v.version_id = derniere_version(o.offre_id)) AS valeurs_a_valider,
                (SELECT count(*) FROM revision_document rv JOIN document d USING (document_id)
                  WHERE d.projet_id IN ${pAchat} AND rv.en_vigueur AND d.origine <> 'FOURNISSEUR' AND NOT revision_validee(rv.revision_id)
                    AND NOT EXISTS (SELECT 1 FROM validation v WHERE v.revision_id = rv.revision_id AND v.decision = 'REFUSE')) AS documents_a_valider,
                (SELECT count(*) FROM document d WHERE d.projet_id IN ${pAchat} AND d.origine = 'FOURNISSEUR' AND d.statut_validation = 'A_VERIFIER') AS documents_finaux_a_verifier`,
        [u.id],
      );
      const taches = await mesTaches(tx, u.id, 20);
      // Activité récente (20/11) : faits d'achat seulement (offre déposée, RFQ publiée, commande) ;
      // l'analyse antivirus et les étapes de validation des documents restent dans leur fiche et au journal.
      const activite = await tx.query(
        `SELECT * FROM (
           SELECT 'Offre déposée · version ' || v.numero AS titre, pk.code_package || ' · ' || org.nom AS detail, v.deposee_le AS le
             FROM version_offre v JOIN offre o USING (offre_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id JOIN rfq r ON r.rfq_id = o.rfq_id
             JOIN package pk ON pk.package_id = r.package_id WHERE pk.projet_id IN ${pAchat}
           UNION ALL
           SELECT 'RFQ publiée', r.numero_rfq, r.publiee_le FROM rfq r JOIN package pk USING (package_id) WHERE pk.projet_id IN ${pAchat} AND r.publiee_le IS NOT NULL
           UNION ALL
           SELECT 'Commande enregistrée', c.numero_commande, c.enregistree_le FROM commande c WHERE projet_de_offre(c.offre_id) IN ${pAchat}
         ) a WHERE le IS NOT NULL ORDER BY le DESC LIMIT 10`,
        [u.id],
      );
      // Tableau des achats (20/11, E-153) : un package par carte, rangé selon l'étape décidée par la base (v_package_etape),
      // y compris les packages sans RFQ. Réservé aux projets où le compte est ING ou PM (le SAV ne voit pas les achats).
      const lusAchats = await tx.query(
        `SELECT pe.package_id, pe.etape, pk.nom AS package_nom, pk.code_package, p.projet_id, p.code_projet, p.nom AS projet_nom,
                p.classification, (SELECT a.role_code FROM affectation a WHERE a.projet_id = p.projet_id AND a.utilisateur_id = $1 AND a.actif
                                     AND a.role_code IN ('ING','PM')) AS mon_role,  -- une seule affectation par projet et par personne (clé primaire)
                r.rfq_id, r.numero_rfq, r.date_limite, (r.date_limite IS NOT NULL AND now() > r.date_limite) AS date_limite_passee,
                (SELECT count(DISTINCT fournisseur_id) FROM invitation i WHERE i.rfq_id = r.rfq_id) AS nb_invites,
                (SELECT count(*) FROM offre o WHERE o.rfq_id = r.rfq_id) AS nb_offres
           FROM v_package_etape pe JOIN package pk ON pk.package_id = pe.package_id JOIN projet p ON p.projet_id = pk.projet_id
           LEFT JOIN rfq r ON r.package_id = pk.package_id
          WHERE pk.projet_id IN ${pAchat} AND pe.etape <> 'ANNULE'
            AND (p.statut = 'EN_COURS' OR pe.etape = 'COMMANDE')  -- projet clôturé ou archivé : figé, seules ses commandes restent visibles
          ORDER BY r.date_limite NULLS LAST, p.code_projet, pk.code_package`,
        [u.id],
      );
      // Même filtre que la liste des consultations : la base décide (rôle et habilitation face à la classification)
      const achats = await this.droits.filtrer(tx, u, lusAchats, (l: any) => ({ role: l.mon_role, action: 'RFQ_CONSULTER', niveau: l.classification }));
      return { chiffres, taches, activite, achats };
    });
  }

  @Get('projets/:id/journal')
  @DocFiltres(FiltreJournal)
  @ApiOperation({ summary: 'Journal d’audit du projet (PM et ING du projet, E-147) : écritures et consultations, avant → après, catégorie métier ou technique, annotations de l’ADM ; non modifiable' })
  journal(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Filtres(FiltreJournal) f: z.infer<typeof FiltreJournal>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'JOURNAL_CONSULTER');
      const evenements = await evenementsJournal(tx, projetId, f, true);
      const personnes = await tx.query(
        `SELECT DISTINCT j.utilisateur_id, trim(coalesce(x.prenom || ' ', '') || x.nom) AS nom FROM journal j JOIN utilisateur x USING (utilisateur_id)
          WHERE j.projet_id = $1 ORDER BY 2`,
        [projetId],
      );
      const objets = await tx.query(`SELECT DISTINCT objet_type FROM journal WHERE projet_id = $1 ORDER BY 1`, [projetId]);
      const actions = await tx.query(`SELECT DISTINCT action FROM journal WHERE projet_id = $1 ORDER BY 1`, [projetId]);
      return { evenements, personnes, objets: objets.map((o) => o.objet_type), actions: actions.map((a) => a.action) };
    });
  }

  @Get('projets/:id/journal.csv')
  @DocFiltres(FiltreJournal)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export du journal (PM), lui-même journalisé' })
  exportJournal(@Moi() u: Utilisateur, @Param('id', Id) projetId: number, @Filtres(FiltreJournal) f: z.infer<typeof FiltreJournal>) {
    return this.db.tx(u.id, async (tx) => {
      await this.droits.exigerProjet(tx, u, projetId, 'JOURNAL_CONSULTER');
      const ev = await evenementsJournal(tx, projetId, { ...f, limite: 1000 }, true);
      await tx.query(`SELECT journaliser_lecture('EXPORT', 'journal', $1, $2)`, [String(projetId), projetId]);
      return documentCsv([['Date', 'Personne', 'Action', 'Objet', 'Identifiant', 'Détail'], ...ev.map((e) => [e.horodatage.toISOString(), e.personne, e.action, e.objet_type, e.objet_id, JSON.stringify(e.details ?? '')])]);
    });
  }
}

/**
 * Événements du journal ; le nom vient de la fiche du compte (pseudonymisation E-70 : le journal ne garde que l'identifiant).
 * v1.23 · E-147 : catégorie métier ou technique (table categorie_journal, gérée par l'ADM) et annotations de l'ADM.
 */
export function evenementsJournal(
  tx: Tx, projetId: number | null,
  f: { jours: number; limite: number; objet?: string; personne?: number; categorie?: 'METIER' | 'TECHNIQUE'; action?: string },
  avecDetails: boolean,
) {
  return tx.query(
    `SELECT j.journal_id, j.horodatage, j.utilisateur_id, j.action, j.objet_type, j.objet_id, j.projet_id, p.code_projet,
            CASE WHEN j.utilisateur_id IS NULL THEN 'Phoenix (automatique)' ELSE trim(coalesce(x.prenom || ' ', '') || x.nom) END AS personne,
            x.role_defaut AS role, categorie_journal_de(j.objet_type, j.action) AS categorie,
            (SELECT COALESCE(json_agg(json_build_object('texte', n.texte, 'le', n.annote_le,
                     'par', trim(coalesce(y.prenom || ' ', '') || y.nom)) ORDER BY n.annote_le), '[]'::json)
               FROM annotation_journal n JOIN utilisateur y ON y.utilisateur_id = n.annote_par
              WHERE n.journal_id = j.journal_id AND n.horodatage = j.horodatage) AS annotations ${avecDetails ? ', j.details' : ''}
       FROM journal j LEFT JOIN utilisateur x USING (utilisateur_id) LEFT JOIN projet p ON p.projet_id = j.projet_id
      WHERE ($1::bigint IS NULL OR j.projet_id = $1) AND j.horodatage >= now() - make_interval(days => $2)
        AND ($3::text IS NULL OR j.objet_type = $3) AND ($4::bigint IS NULL OR j.utilisateur_id = $4)
        AND ($6::text IS NULL OR categorie_journal_de(j.objet_type, j.action) = $6)
        AND ($7::text IS NULL OR j.action = $7)
      ORDER BY j.horodatage DESC LIMIT $5`,
    [projetId, f.jours, f.objet ?? null, f.personne ?? null, f.limite, f.categorie ?? null, f.action ?? null],
  );
}
