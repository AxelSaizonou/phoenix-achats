import { BadRequestException, Controller, Get, Param, Post, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { contexte } from '../common/contexte';
import { Televersement } from '../common/televersement';
import { Corps, DocFiltres, Filtres, id, Id, texte, texteOpt } from '../common/validation';
import { DbService, Tx } from '../db/db.service';
import { FichierRecu, FichiersService } from '../fichiers/fichiers.service';
import { LimiteDebit } from '../common/limite-debit';
import { Idempotent } from '../common/idempotence';

export const Canal = z.enum(['GENERAL', 'PRIVE', 'INTERNE']);
const FiltreFil = z.object({ canal: Canal, offre: id.optional() });
// Base v1.27 · E-154 : documents de Phoenix cités dans un message (au plus 10), envoyés en JSON dans le formulaire
const Citation = z.object({ revision_id: id, page: z.coerce.number().int().min(1).max(100000).optional(), section: texteOpt(200) });
export const Citations = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return v; }
}, z.array(Citation).max(10, '10 documents cités au plus')).optional();
export type CitationsRecues = z.infer<typeof Citations>;
export const DOC_CITATIONS = { type: 'string', description: 'Documents de Phoenix cités, en JSON : [{"revision_id": 12, "page": 3, "section": "4.2"}] (10 au plus ; page et section facultatives). La base refuse tout document non citable dans ce fil.' };
const NouveauMessage = z.object({ canal: Canal, offre_id: id.optional(), contenu: texte(1, 8000), citations: Citations });
const LectureFil = z.object({ canal: Canal, offre_id: id.optional() });
const DROIT_CANAL = { GENERAL: 'MSG_GENERAL', PRIVE: 'MSG_PRIVE', INTERNE: 'MSG_INTERNE' } as const;

/** Lecture d'un fil (commune aux espaces interne et fournisseur). Les citations ne montrent que ce que la base laisse lire. */
export async function lireFil(tx: Tx, rfqId: number, canal: string, offreId: number | null) {
  return tx.query(
    `SELECT m.message_id, m.canal, m.offre_id, m.contenu, m.envoye_le, m.auteur_id,
            trim(coalesce(x.prenom || ' ', '') || x.nom) AS auteur,
            o.nom AS organisation, x.role_defaut AS role_auteur,
            COALESCE((SELECT json_agg(json_build_object('fichier_id', f.fichier_id, 'nom', f.nom_origine, 'statut_antivirus', f.statut_antivirus))
                        FROM piece_jointe pj JOIN fichier f USING (fichier_id) WHERE pj.message_id = m.message_id), '[]') AS pieces,
            COALESCE((SELECT json_agg(json_build_object('citation_id', c.citation_id, 'revision_id', c.revision_id, 'reference', d.reference,
                                                        'titre', d.titre, 'indice_revision', rv.indice_revision, 'page', c.page, 'section', c.section,
                                                        'nom', f.nom_origine, 'type_mime', f.type_mime, 'statut_antivirus', f.statut_antivirus) ORDER BY c.citation_id)
                        FROM citation_document c JOIN revision_document rv ON rv.revision_id = c.revision_id
                        JOIN document d ON d.document_id = rv.document_id JOIN fichier f ON f.fichier_id = rv.fichier_id
                       WHERE c.message_id = m.message_id), '[]') AS citations
       FROM message m JOIN utilisateur x ON x.utilisateur_id = m.auteur_id JOIN organisation o ON o.organisation_id = x.organisation_id
      WHERE m.rfq_id = $1 AND m.canal = $2 AND ($3::bigint IS NULL OR m.offre_id = $3) ORDER BY m.envoye_le`,
    [rfqId, canal, offreId],
  );
}

/** Fil marqué lu pour le compte connecté (base v1.30) : la base pose le repère, propre à ce compte. */
export async function marquerLu(tx: Tx, rfqId: number, canal: string, offreId: number | null) {
  const r = await tx.one(`SELECT marquer_fil_lu($1, $2, $3) AS n`, [rfqId, canal, offreId]);
  return { marques_lus: Number(r!.n) };
}

/** Révisions citables dans un fil pour le compte connecté : la base décide (revisions_citables), l'API relaie. */
export async function lireCitables(tx: Tx, rfqId: number, canal: string) {
  return tx.query(
    `SELECT revision_id, reference, titre, indice_revision, en_vigueur, nom_origine, type_mime, statut_antivirus, dans_dossier
       FROM revisions_citables($1, $2)`,
    [rfqId, canal],
  );
}

/**
 * Envoi d'un message, avec pièce jointe rangée à l'adresse calculée par la base (m-<message>) et documents cités
 * (base v1.27) : chaque citation est contrôlée par la base ; un seul refus annule tout l'envoi.
 */
export async function envoyerMessage(tx: Tx, fichiers: FichiersService, rfqId: number, canal: string, offreId: number | null, contenu: string, f?: FichierRecu, citations?: CitationsRecues) {
  const m = await tx.one(`INSERT INTO message (rfq_id, offre_id, canal, auteur_id, contenu) VALUES ($1, $2, $3, 0, $4) RETURNING message_id, envoye_le`, [rfqId, offreId, canal, contenu]);
  if (f?.buffer?.length) {
    const fic = await fichiers.deposer(tx, f, 'chemin_piece_jointe($1, $2, $3)', [m!.message_id]);
    await tx.query(`INSERT INTO piece_jointe (message_id, fichier_id) VALUES ($1, $2)`, [m!.message_id, fic.fichier_id]);
  }
  for (const c of citations ?? []) {
    await tx.query(`INSERT INTO citation_document (message_id, revision_id, page, section, cite_par) VALUES ($1, $2, $3, $4, 0)`,
      [m!.message_id, c.revision_id, c.page ?? null, c.section ?? null]);
  }
  return m;
}

@ApiTags('Interne · Messagerie')
@ApiBearerAuth()
@Controller('interne')
export class MessagesController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly fichiers: FichiersService) {}

  @Get('rfq/:id/fils')
  @ApiOperation({ summary: 'Fils de la consultation : général, privé par fournisseur, interne par offre ; état ouvert ou fermé' })
  fils(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, ['MSG_GENERAL', 'MSG_INTERNE']);
      const r = await tx.one(
        `SELECT r.rfq_id, r.numero_rfq, r.statut, r.date_limite, (now() > r.date_limite) AS date_limite_passee,
                (SELECT offre_id FROM decision WHERE rfq_id = r.rfq_id AND type_decision = 'PRESELECTION' AND statut = 'VALIDEE') AS offre_preselectionnee,
                (SELECT nom FROM package WHERE package_id = r.package_id) AS package_nom
           FROM rfq r WHERE r.rfq_id = $1`,
        [rfqId],
      );
      const offres = await tx.query(
        `SELECT o.offre_id, org.nom AS fournisseur, o.statut,
                (SELECT count(*) FROM message m WHERE m.offre_id = o.offre_id AND m.canal = 'PRIVE') AS nb_prive,
                (SELECT count(*) FROM message m WHERE m.offre_id = o.offre_id AND m.canal = 'INTERNE') AS nb_interne,
                messages_non_lus(o.rfq_id, 'PRIVE', o.offre_id) AS non_lus_prive, messages_non_lus(o.rfq_id, 'INTERNE', o.offre_id) AS non_lus_interne
           FROM offre o JOIN organisation org ON org.organisation_id = o.fournisseur_id WHERE o.rfq_id = $1 ORDER BY org.nom`,
        [rfqId],
      );
      const general = (await tx.one(`SELECT count(*) AS n, messages_non_lus($1, 'GENERAL', NULL) AS non_lus FROM message WHERE rfq_id = $1 AND canal = 'GENERAL'`, [rfqId]))!;
      const ferme = ['ATTRIBUEE', 'ANNULEE'].includes(r!.statut);
      return {
        rfq: r,
        fils: [
          { canal: 'GENERAL', offre_id: null, titre: 'Général', sous_titre: 'Tous les invités · lecture seule pour eux', nb: general.n, non_lus: Number(general.non_lus), ouvert: r!.statut === 'PUBLIEE' && !r!.date_limite_passee },
          ...offres.map((o) => ({
            canal: 'PRIVE', offre_id: o.offre_id, titre: `Privé · ${o.fournisseur}`, nb: o.nb_prive, non_lus: Number(o.non_lus_prive),
            ouvert: !ferme && (!r!.offre_preselectionnee || r!.offre_preselectionnee === o.offre_id),
            sous_titre: r!.offre_preselectionnee ? (r!.offre_preselectionnee === o.offre_id ? 'Présélectionné' : 'Fermé après la présélection') : 'Orvaine et ce fournisseur',
          })),
          ...offres.map((o) => ({ canal: 'INTERNE', offre_id: o.offre_id, titre: `Interne · offre ${o.fournisseur}`, nb: o.nb_interne, non_lus: Number(o.non_lus_interne), ouvert: true, sous_titre: 'ING et PM uniquement' })),
        ],
      };
    });
  }

  @Get('rfq/:id/messages')
  @DocFiltres(FiltreFil)
  @ApiOperation({ summary: 'Messages d’un fil (conservés, non modifiables)' })
  messages(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Filtres(FiltreFil) f: z.infer<typeof FiltreFil>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, DROIT_CANAL[f.canal]);
      if (f.canal !== 'GENERAL' && !f.offre) throw new BadRequestException('Canal privé ou interne : préciser l’offre.');
      return lireFil(tx, rfqId, f.canal, f.canal === 'GENERAL' ? null : f.offre!);
    });
  }

  @Post('rfq/:id/fils/lecture')
  @ApiOperation({ summary: 'Marquer un fil comme lu jusqu’à son dernier message, pour le compte connecté (base v1.30) ; rend le nombre de messages qui étaient non lus' })
  lireFilRoute(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(LectureFil) c: z.infer<typeof LectureFil>) {
    if (c.canal !== 'GENERAL' && !c.offre_id) throw new BadRequestException('Canal privé ou interne : préciser l’offre.');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, DROIT_CANAL[c.canal]);
      return marquerLu(tx, rfqId, c.canal, c.canal === 'GENERAL' ? null : c.offre_id!);
    });
  }

  @Get('rfq/:id/citables')
  @DocFiltres(FiltreFil)
  @ApiOperation({ summary: 'Documents de Phoenix citables dans ce fil (base v1.27, E-154) : interne = documents lisibles du projet ; général et privé = dossier RFQ publié' })
  citables(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Filtres(FiltreFil) f: z.infer<typeof FiltreFil>) {
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, DROIT_CANAL[f.canal]);
      return lireCitables(tx, rfqId, f.canal);
    });
  }

  @LimiteDebit('message')
  @Idempotent()
  @Post('rfq/:id/messages')
  @Televersement({ canal: { type: 'string', obligatoire: true }, offre_id: { type: 'integer' }, contenu: { type: 'string', obligatoire: true }, citations: DOC_CITATIONS }, false)
  @ApiOperation({ summary: 'Écrire dans un fil (ING ou PM) ; cloisonnement des canaux appliqué par la base ; pièce jointe et documents cités facultatifs' })
  ecrire(@Moi() u: Utilisateur, @Param('id', Id) rfqId: number, @Corps(NouveauMessage) c: z.infer<typeof NouveauMessage>, @UploadedFile() f?: FichierRecu) {
    if (c.canal !== 'GENERAL' && !c.offre_id) throw new BadRequestException('Canal privé ou interne : préciser l’offre.');
    return this.db.tx(u.id, async (tx) => {
      const ctx = await contexte(tx, 'rfq', rfqId);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, DROIT_CANAL[c.canal]);
      return envoyerMessage(tx, this.fichiers, rfqId, c.canal, c.canal === 'GENERAL' ? null : c.offre_id!, c.contenu, f, c.citations);
    });
  }

  @Get('pieces-jointes/:fichier/fichier')
  @ApiOperation({ summary: 'Lien temporaire vers une pièce jointe de message (journalisé)' })
  pieceJointe(@Moi() u: Utilisateur, @Param('fichier', Id) fichierId: number) {
    return this.db.tx(u.id, async (tx) => {
      const m = await tx.one(`SELECT m.message_id, m.rfq_id, m.canal FROM piece_jointe pj JOIN message m USING (message_id) WHERE pj.fichier_id = $1`, [fichierId]);
      if (!m) throw new BadRequestException('Pièce jointe introuvable.');
      const ctx = await contexte(tx, 'rfq', m.rfq_id);
      await this.droits.exigerProjet(tx, u, ctx.projet_id, DROIT_CANAL[m.canal as keyof typeof DROIT_CANAL]);
      return this.fichiers.lien(tx, fichierId, 'piece_jointe', m.message_id, ctx.projet_id);
    });
  }
}

