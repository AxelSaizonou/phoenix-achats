import { ConflictException, Injectable, PayloadTooLargeException, UnsupportedMediaTypeException, BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { config } from '../config';
import type { Tx } from '../db/db.service';
import { StockageService } from './stockage.service';

export interface FichierRecu {
  originalname: string;
  buffer: Buffer;
  size: number;
}

export const MIME = {
  PDF: 'application/pdf',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  XLS: 'application/vnd.ms-excel',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  DWG: 'image/vnd.dwg',
} as const;

/** Formats admis (R-DEV-10 : liste blanche PDF, XLSX, XLS, DOCX, DWG), contrôlés sur le contenu réel. */
export function typeReel(f: FichierRecu): string {
  const ext = (f.originalname.match(/\.([A-Za-z0-9]{1,10})$/)?.[1] ?? '').toLowerCase();
  const b = f.buffer;
  const debut = (s: string) => b.subarray(0, s.length).toString('latin1') === s;
  if (debut('%PDF-') && ext === 'pdf') return MIME.PDF;
  if (debut('PK\u0003\u0004') && ext === 'xlsx') return MIME.XLSX;
  if (debut('PK\u0003\u0004') && ext === 'docx') return MIME.DOCX;
  if (b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) && ext === 'xls') return MIME.XLS;
  if (debut('AC10') && ext === 'dwg') return MIME.DWG;
  throw new UnsupportedMediaTypeException(
    `Format refusé pour « ${f.originalname} » : seuls PDF, XLSX, XLS, DOCX et DWG sont admis, et le contenu doit correspondre à l’extension.`,
  );
}

/**
 * Dépôt d'un fichier à l'adresse calculée par la base (R-DEV-18) :
 * 1) SHA-256 ; 2) adresse demandée à la base (fonction chemin_*) ; 3) envoi en quarantaine sans
 * écrasement ; 4) INSERT fichier dans la transaction de l'appelant, qui insère ensuite la ligne
 * de rattachement. La base contrôle que le chemin correspond exactement à l'objet rattaché.
 */
@Injectable()
export class FichiersService {
  constructor(private readonly stockage: StockageService) {}

  verifierTaille(f: FichierRecu | undefined): FichierRecu {
    if (!f || !f.buffer?.length) throw new BadRequestException('Fichier manquant ou vide.');
    if (f.size > config.FICHIER_TAILLE_MAX_MO * 1024 * 1024) {
      throw new PayloadTooLargeException(`Fichier trop volumineux : ${config.FICHIER_TAILLE_MAX_MO} Mo au plus.`);
    }
    return f;
  }

  empreinte(f: FichierRecu) {
    return createHash('sha256').update(f.buffer).digest('hex');
  }

  /** `cheminSql` : expression SQL qui renvoie l'adresse, avec $sha et $nom en derniers paramètres. */
  async deposer(tx: Tx, fichierBrut: FichierRecu | undefined, cheminSql: string, params: unknown[]): Promise<{ fichier_id: number; chemin: string; type_mime: string }> {
    const f = this.verifierTaille(fichierBrut);
    const mime = typeReel(f);
    const sha = this.empreinte(f);
    const nom = f.originalname.normalize('NFC').slice(0, 255);
    const r = await tx.one(`SELECT ${cheminSql} AS chemin`, [...params, sha, nom]);
    if (!r?.chemin) throw new BadRequestException('Adresse de stockage introuvable : objet de rattachement inconnu.');
    await this.stockage.deposer(r.chemin, f.buffer, mime);
    const ligne = await tx.one(
      `INSERT INTO fichier (nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, depose_par)
       VALUES ($1, $2, $3, $4, $5, 0) RETURNING fichier_id`,
      [nom, mime, f.size, sha, r.chemin],
    );
    return { fichier_id: ligne!.fichier_id, chemin: r.chemin, type_mime: mime };
  }

  /**
   * Téléchargement (R-DEV-03, R-DEV-11, R-DEV-17) : refus si le fichier n'est pas sain, ligne
   * TELECHARGEMENT au journal, puis lien temporaire de 5 minutes. L'appelant a contrôlé les droits.
   */
  async lien(tx: Tx, fichierId: number, objetType: string, objetId: string | number, projetId: number | null) {
    const f = await tx.one(`SELECT fichier_id, nom_origine, type_mime, taille_octets, empreinte_sha256, chemin_stockage, statut_antivirus, motif_rejet FROM fichier WHERE fichier_id = $1`, [fichierId]);
    if (!f) throw new BadRequestException('Fichier introuvable.');
    if (f.statut_antivirus === 'EN_ATTENTE') throw new ConflictException('Fichier en cours d’analyse antivirus : téléchargement possible après l’analyse.');
    if (f.statut_antivirus === 'REJETE') throw new ConflictException(`Fichier rejeté par l’analyse (${f.motif_rejet}) : téléchargement impossible.`);
    await tx.query(`SELECT journaliser_lecture('TELECHARGEMENT', $1, $2, $3)`, [objetType, String(objetId), projetId]);
    const lien = await this.stockage.lien(f.chemin_stockage, f.nom_origine, f.type_mime);
    return { ...lien, nom: f.nom_origine, empreinte_sha256: f.empreinte_sha256, taille_octets: f.taille_octets };
  }
}
