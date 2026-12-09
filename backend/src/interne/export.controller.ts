import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { crc32 } from 'node:zlib';
import { Moi, Utilisateur } from '../auth/auth.types';
import { DroitsService } from '../auth/droits.service';
import { exigerSecondeAuthentification } from '../auth/seconde-authentification';
import { documentCsv } from '../common/csv';
import { Id } from '../common/validation';
import { DbService } from '../db/db.service';
import { StockageService } from '../fichiers/stockage.service';

/**
 * Export d'un package (US-27, TR-37, écart G10) : un dossier ZIP exploitable hors de Phoenix.
 *  - documents/, offres/, commandes/ : chaque fichier dans son format natif, si elle est saine (antivirus) et si le rôle
 *    couvre sa classification (droit EXPORT_PACKAGE : ING et PM jusqu'à SECRET, E-181, dans la limite de l'habilitation de la personne) ;
 *  - inventaire.csv : toutes les révisions, avec leur référence, leur empreinte et la raison d'une absence ;
 *  - composants.csv, offres.csv, commandes.csv : les données structurées du package ;
 *  - LISEZMOI.txt : ce que contient le dossier et qui l'a exporté.
 * L'export est journalisé (EXPORT). Le SAV, l'ADM et le fournisseur n'ont pas ce droit.
 * Seconde authentification avant export (TR-37, 29/11) : contrôlée ici (auth/seconde-authentification.ts) ;
 * en production, le contexte d'authentification dédié est à créer dans Entra ID par le pôle Cloud.
 */
@ApiTags('Interne · Export')
@ApiBearerAuth()
@Controller('interne')
export class ExportController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly stockage: StockageService) {}

  @Get('packages/:id/export.zip')
  @ApiProduces('application/zip')
  @ApiOperation({ summary: 'Export d’un package : documents natifs autorisés, inventaire et données en CSV (ING, PM), après une seconde authentification (US-27), journalisé' })
  async exporter(@Moi() u: Utilisateur, @Param('id', Id) packageId: number, @Res() res: Response) {
    const { nomZip, fichiers } = await this.db.tx(u.id, async (tx) => {
      const pk = await tx.one(
        `SELECT pk.package_id, pk.code_package, pk.nom, pk.projet_id, p.code_projet, p.classification
           FROM package pk JOIN projet p USING (projet_id) WHERE pk.package_id = $1`,
        [packageId],
      );
      if (!pk) throw new NotFoundException('Package introuvable.');
      const role = await this.droits.exigerProjet(tx, u, pk.projet_id, 'EXPORT_PACKAGE');
      // US-27, TR-37 : après le droit (un compte sans droit reçoit toujours le même refus), avant toute lecture du contenu
      exigerSecondeAuthentification(u);

      const revisions = await tx.query(
        `SELECT d.reference, d.titre, d.famille, d.classification, rv.indice_revision, rv.statut_doc, rv.en_vigueur, rv.deposee_le,
                f.nom_origine, f.type_mime, f.empreinte_sha256, f.chemin_stockage, f.statut_antivirus,
                (SELECT string_agg(k.reference, ' ' ORDER BY k.reference) FROM document_composant dc JOIN composant k USING (composant_id)
                  WHERE dc.document_id = d.document_id) AS composants
           FROM document d JOIN revision_document rv USING (document_id) JOIN fichier f ON f.fichier_id = rv.fichier_id
          WHERE d.package_id = $1
          ORDER BY d.reference, rv.deposee_le`,
        [packageId],
      );
      const composants = await tx.query(
        `SELECT k.reference, k.tag, k.designation, k.type_composant,
                (SELECT string_agg(a.type_alias || ' ' || a.valeur, ' ; ' ORDER BY a.type_alias, a.valeur) FROM alias_composant a WHERE a.composant_id = k.composant_id AND a.actif) AS alias,
                -- v1.32 · ticket #109 : archive interne (ING, PM), qui contient déjà les offres de tous les fournisseurs ;
                -- les exigences internes y restent, marquées, avec leur tolérance
                (SELECT string_agg(e.caracteristique || ' ' || e.operateur || ' ' || coalesce(e.valeur_texte, e.valeur_min::text, '') || coalesce(' à ' || e.valeur_max::text, '')
                                   || coalesce(' ± ' || e.tolerance_pct::text || ' %', '') || CASE WHEN e.visible_fournisseur THEN '' ELSE ' [interne]' END,
                                   ' ; ' ORDER BY e.caracteristique)
                   FROM exigence e WHERE e.composant_id = k.composant_id AND e.actif) AS exigences
           FROM composant k WHERE k.package_id = $1 ORDER BY k.reference`,
        [packageId],
      );
      const offres = await tx.query(
        `SELECT r.numero_rfq, org.nom AS fournisseur, o.statut, v.numero AS version, v.est_finale, v.deposee_le, pn.montant_eur AS prix_normalise_eur
           FROM rfq r JOIN offre o USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
           JOIN version_offre v USING (offre_id) LEFT JOIN prix_normalise pn ON pn.version_id = v.version_id
          WHERE r.package_id = $1 ORDER BY r.numero_rfq, org.nom, v.numero`,
        [packageId],
      );
      const commandes = await tx.query(
        `SELECT c.numero_commande, org.nom AS fournisseur, c.montant, c.devise, c.date_commande
           FROM commande c JOIN offre o USING (offre_id) JOIN rfq r USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
          WHERE r.package_id = $1 ORDER BY c.date_commande`,
        [packageId],
      );

      const sortie: { nom: string; contenu: Buffer }[] = [];
      const inventaire: unknown[][] = [['Référence', 'Titre', 'Famille', 'Classification', 'Révision', 'Statut', 'En vigueur', 'Déposée le', 'Fichier', 'SHA-256', 'Composants', 'Dans l’export']];
      const vus = new Set<string>();
      for (const r of revisions) {
        // Étape 3 (R5) : un document au-delà du niveau du rôle n'apparaît pas du tout, ni fichier ni ligne
        // d'inventaire (titre, nom de fichier, empreinte, composants) : même règle que la liste des documents.
        if (!(await this.droits.autorises(tx, u, [{ role, action: 'EXPORT_PACKAGE', niveau: r.classification }]))[0]) continue; // décision de la base (R-DEV-06)
        let inclus = 'oui';
        if (r.statut_antivirus !== 'SAIN') inclus = `non : antivirus ${r.statut_antivirus}`;
        let nom = `documents/${nettoyer(r.reference)}/rev-${nettoyer(r.indice_revision)}_${nettoyer(r.nom_origine)}`;
        while (vus.has(nom)) nom = nom.replace(/(\.[^.]*)?$/, '_bis$1');
        if (inclus === 'oui') {
          const contenu = await this.stockage.lireSain(r.chemin_stockage);
          sortie.push({ nom, contenu });
          vus.add(nom);
        }
        inventaire.push([r.reference, r.titre, r.famille, r.classification, r.indice_revision, r.statut_doc, r.en_vigueur ? 'oui' : 'non',
          r.deposee_le?.toISOString?.() ?? r.deposee_le, r.nom_origine, r.empreinte_sha256, r.composants, inclus === 'oui' ? nom : inclus]);
      }
      // Offres (fichier de chaque version et pièces jointes) et bons de commande : classification du projet, déjà contrôlée
      const pieces = await tx.query(
        `SELECT org.nom AS fournisseur, v.numero, 'offre' AS type_piece, f.nom_origine, f.chemin_stockage, f.statut_antivirus
           FROM rfq r JOIN offre o USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
           JOIN version_offre v USING (offre_id) JOIN fichier f ON f.fichier_id = v.fichier_id WHERE r.package_id = $1
         UNION ALL
         SELECT org.nom, v.numero, po.type_piece, f.nom_origine, f.chemin_stockage, f.statut_antivirus
           FROM rfq r JOIN offre o USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
           JOIN version_offre v USING (offre_id) JOIN piece_offre po USING (version_id) JOIN fichier f ON f.fichier_id = po.fichier_id WHERE r.package_id = $1
         UNION ALL
         SELECT org.nom, NULL, 'commande', f.nom_origine, f.chemin_stockage, f.statut_antivirus
           FROM commande c JOIN offre o USING (offre_id) JOIN rfq r USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
           JOIN fichier f ON f.fichier_id = c.fichier_id WHERE r.package_id = $1
         ORDER BY 1, 2, 3`,
        [packageId],
      );
      for (const p of pieces) {
        const dossier = p.type_piece === 'commande' ? `commandes/${nettoyer(p.fournisseur)}` : `offres/${nettoyer(p.fournisseur)}/v${p.numero}`;
        const nom = `${dossier}/${p.type_piece === 'offre' || p.type_piece === 'commande' ? '' : nettoyer(p.type_piece) + '_'}${nettoyer(p.nom_origine)}`;
        const inclus = p.statut_antivirus === 'SAIN' ? 'oui' : `non : antivirus ${p.statut_antivirus}`;
        if (inclus === 'oui' && !vus.has(nom)) {
          sortie.push({ nom, contenu: await this.stockage.lireSain(p.chemin_stockage) });
          vus.add(nom);
        }
        inventaire.push([`${p.type_piece === 'commande' ? 'Commande' : 'Offre'} ${p.fournisseur}`, p.type_piece, '', pk.classification, p.numero ?? '', '', '', '', p.nom_origine, '', '', inclus === 'oui' ? nom : inclus]);
      }
      sortie.push({ nom: 'inventaire.csv', contenu: csv(inventaire) });
      sortie.push({ nom: 'composants.csv', contenu: csv([['Référence', 'Tag', 'Désignation', 'Type', 'Alias', 'Exigences'], ...composants.map((k) => [k.reference, k.tag, k.designation, k.type_composant, k.alias, k.exigences])]) });
      sortie.push({ nom: 'offres.csv', contenu: csv([['RFQ', 'Fournisseur', 'Statut', 'Version', 'Finale', 'Déposée le', 'Prix normalisé (EUR)'], ...offres.map((o) => [o.numero_rfq, o.fournisseur, o.statut, o.version, o.est_finale ? 'oui' : 'non', o.deposee_le?.toISOString?.() ?? o.deposee_le, o.prix_normalise_eur])]) });
      sortie.push({ nom: 'commandes.csv', contenu: csv([['Numéro', 'Fournisseur', 'Montant', 'Devise', 'Date'], ...commandes.map((c) => [c.numero_commande, c.fournisseur, c.montant, c.devise, c.date_commande])]) });
      const incluses = sortie.length - 4; // fichiers natifs, hors les 4 CSV
      sortie.unshift({
        nom: 'LISEZMOI.txt',
        contenu: Buffer.from([
          `Export Phoenix du package ${pk.code_projet}-${pk.code_package} · ${pk.nom}`,
          `Exporté le ${new Date().toISOString()} par ${[u.prenom, u.nom].filter(Boolean).join(' ')} (rôle ${role} sur le projet). Export journalisé dans Phoenix.`,
          '',
          `documents/, offres/, commandes/ : ${incluses} fichier(s) dans leur format natif (fichiers sains et autorisés pour ce rôle).`,
          `inventaire.csv : chaque révision de document de votre niveau de classification, offre et commande du package, avec la raison de toute absence.`,
          'composants.csv, offres.csv, commandes.csv : données du package (séparateur « ; », UTF-8).',
          '',
          `Classification du projet : ${pk.classification}. Ce dossier reste soumis aux règles de confidentialité d’Orvaine Industrie.`,
        ].join('\r\n'), 'utf8'),
      });
      await tx.query(`SELECT journaliser_lecture('EXPORT', 'package', $1, $2)`, [String(packageId), pk.projet_id]);
      return { nomZip: `${pk.code_projet}-${pk.code_package}_export.zip`, fichiers: sortie };
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(nomZip)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(zip(fichiers));
  }
}

const nettoyer = (s: unknown) => String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120) || '_';

function csv(lignes: unknown[][]): Buffer {
  return Buffer.from(documentCsv(lignes), 'utf8');
}

/** Archive ZIP « stockée » (sans compression : les formats natifs sont déjà compressés), noms en UTF-8. */
function zip(fichiers: { nom: string; contenu: Buffer }[]): Buffer {
  const locaux: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { nom, contenu } of fichiers) {
    const n = Buffer.from(nom, 'utf8');
    const crc = crc32(contenu) >>> 0;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(contenu.length, 18); l.writeUInt32LE(contenu.length, 22); l.writeUInt16LE(n.length, 26);
    locaux.push(l, n, contenu);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(contenu.length, 20); c.writeUInt32LE(contenu.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + contenu.length;
  }
  const taille = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(taille, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locaux, ...central, fin]);
}
