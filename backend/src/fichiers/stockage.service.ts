import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { config, lienParApi, RACINE_DEPOT } from '../config';

export type Zone = 'quarantaine' | 'sain';

/**
 * Stockage objet. Deux conteneurs, même chemin (calculé par la base, R-DEV-18) :
 *  - quarantaine : tout fichier reçu y est déposé, jamais lu par un utilisateur ;
 *  - sain : le service de traitement y copie le fichier après l'analyse antivirus.
 * Mode local (développement) : deux dossiers sur le disque, liens signés par l'API.
 * Mode azure : Azure Blob Storage, identité managée, sans accès public (point d'accès privé).
 * Liens de téléchargement (5 minutes, R-DEV-11, E-94) :
 *  - API fournisseur (Internet) : lien signé servi par l'API, qui lit le fichier par identité managée ;
 *    le navigateur du fournisseur ne joint jamais le stockage, qui n'a pas d'adresse publique ;
 *  - API interne (VPN) : lien SAS direct, joignable par le réseau privé ; ou lien API si LIEN_MODE=api.
 */
@Injectable()
export class StockageService {
  private readonly log = new Logger('Stockage');
  private readonly racine = resolve(RACINE_DEPOT, config.STORAGE_DIR);
  private azure: Promise<AzureAdaptateur> | null = null;

  get mode() {
    return config.STORAGE_MODE;
  }

  /** Dépôt en quarantaine, sans jamais écraser un fichier existant (condition « n'existe pas encore »). */
  async deposer(chemin: string, contenu: Buffer, typeMime: string): Promise<void> {
    if (config.STORAGE_MODE === 'azure') return (await this.az()).deposer(chemin, contenu, typeMime);
    const cible = this.cheminLocal('quarantaine', chemin);
    await mkdir(dirname(cible), { recursive: true });
    try {
      await writeFile(cible, contenu, { flag: 'wx' });
    } catch (e: any) {
      if (e.code !== 'EEXIST') throw e;
      // Même chemin = même empreinte SHA-256 = même contenu : rien à écrire
      const existant = await stat(cible);
      if (existant.size !== contenu.length) throw new ConflictException('Un fichier différent existe déjà à cette adresse.');
    }
  }

  /** Lien temporaire de téléchargement (lecture seule, ce seul fichier, nom d'origine imposé). */
  async lien(chemin: string, nomOrigine: string, typeMime: string): Promise<{ url: string; expire_le: string }> {
    const expire = Date.now() + config.LIEN_DUREE_SECONDES * 1000;
    if (!lienParApi) {
      return { url: await (await this.az()).lienSas(chemin, nomOrigine, typeMime, new Date(expire)), expire_le: new Date(expire).toISOString() };
    }
    const charge = Buffer.from(JSON.stringify({ c: chemin, n: nomOrigine, m: typeMime, e: expire })).toString('base64url');
    const signature = createHmac('sha256', config.LINK_SECRET!).update(charge).digest('base64url');
    return { url: `/api/fichiers/telechargement/${charge}.${signature}`, expire_le: new Date(expire).toISOString() };
  }

  /** Lecture d'un lien signé par l'API ; refus si la signature est fausse ou le lien expiré. */
  async lireLien(jeton: string): Promise<{ contenu: Buffer | Readable; taille?: number; nom: string; mime: string }> {
    const [charge, signature] = jeton.split('.');
    if (!charge || !signature) throw new NotFoundException('Lien invalide.');
    const attendue = createHmac('sha256', config.LINK_SECRET!).update(charge).digest();
    const recue = Buffer.from(signature, 'base64url');
    if (recue.length !== attendue.length || !timingSafeEqual(recue, attendue)) throw new NotFoundException('Lien invalide.');
    const d = JSON.parse(Buffer.from(charge, 'base64url').toString('utf8'));
    if (Date.now() > d.e) throw new NotFoundException('Lien expiré (5 minutes) : redemandez le téléchargement dans Phoenix.');
    if (config.STORAGE_MODE === 'azure') {
      const f = await (await this.az()).lire(d.c);
      return { contenu: f.flux, taille: f.taille, nom: d.n, mime: d.m };
    }
    try {
      return { contenu: await readFile(this.cheminLocal('sain', d.c)), nom: d.n, mime: d.m };
    } catch {
      throw new NotFoundException('Fichier absent de la zone saine : analyse antivirus non terminée.');
    }
  }

  /** Lecture d'un fichier de la zone saine par l'API (export d'un package) ; l'appelant a contrôlé les droits. */
  async lireSain(chemin: string): Promise<Buffer> {
    if (config.STORAGE_MODE === 'azure') {
      const { flux } = await (await this.az()).lire(chemin);
      const morceaux: Buffer[] = [];
      for await (const m of flux) morceaux.push(Buffer.isBuffer(m) ? m : Buffer.from(m));
      return Buffer.concat(morceaux);
    }
    try {
      return await readFile(this.cheminLocal('sain', chemin));
    } catch {
      throw new NotFoundException('Fichier absent de la zone saine : analyse antivirus non terminée.');
    }
  }

  private cheminLocal(zone: Zone, chemin: string) {
    const base = resolve(this.racine, zone);
    const cible = resolve(base, ...chemin.split('/'));
    if (!cible.startsWith(base + sep)) throw new Error('Chemin de stockage hors zone');
    return cible;
  }

  private az(): Promise<AzureAdaptateur> {
    this.azure ??= AzureAdaptateur.creer(this.log);
    return this.azure;
  }
}

/** Adaptateur Azure Blob (identité managée). Non testé faute de compte de stockage : à valider par le pôle Cloud. */
class AzureAdaptateur {
  private constructor(private readonly service: any, private readonly sdk: any) {}

  static async creer(log: Logger): Promise<AzureAdaptateur> {
    if (!config.AZURE_STORAGE_ACCOUNT) throw new Error('STORAGE_MODE=azure : AZURE_STORAGE_ACCOUNT manquant');
    const sdk = await import('@azure/storage-blob');
    const { DefaultAzureCredential } = await import('@azure/identity');
    // Délai maximum par essai et nombre d'essais (05/11) : un stockage qui ne répond pas ne bloque pas la requête
    const service = new sdk.BlobServiceClient(`https://${config.AZURE_STORAGE_ACCOUNT}.blob.core.windows.net`, new DefaultAzureCredential(), {
      retryOptions: { maxTries: 3, tryTimeoutInMs: config.HTTP_DELAI_MS },
    });
    log.log(`Stockage Azure Blob : compte ${config.AZURE_STORAGE_ACCOUNT}`);
    return new AzureAdaptateur(service, sdk);
  }

  async deposer(chemin: string, contenu: Buffer, typeMime: string) {
    const blob = this.service.getContainerClient(config.AZURE_STORAGE_CONTAINER_QUARANTAINE).getBlockBlobClient(chemin);
    try {
      await blob.uploadData(contenu, { blobHTTPHeaders: { blobContentType: typeMime }, conditions: { ifNoneMatch: '*' } });
    } catch (e: any) {
      if (e.statusCode !== 409) throw e; // déjà présent : même empreinte, même contenu
    }
  }

  /** Lecture d'un fichier de la zone saine (téléchargement servi par l'API, E-94). */
  async lire(chemin: string): Promise<{ flux: Readable; taille?: number }> {
    const blob = this.service.getContainerClient(config.AZURE_STORAGE_CONTAINER_SAIN).getBlockBlobClient(chemin);
    try {
      const r = await blob.download();
      return { flux: r.readableStreamBody as Readable, taille: r.contentLength };
    } catch (e: any) {
      if (e.statusCode === 404) throw new NotFoundException('Fichier absent de la zone saine : analyse antivirus non terminée.');
      throw e;
    }
  }

  async lienSas(chemin: string, nom: string, typeMime: string, expire: Date): Promise<string> {
    const debut = new Date(Date.now() - 60_000);
    const cle = await this.service.getUserDelegationKey(debut, expire);
    const sas = this.sdk.generateBlobSASQueryParameters(
      {
        containerName: config.AZURE_STORAGE_CONTAINER_SAIN,
        blobName: chemin,
        permissions: this.sdk.BlobSASPermissions.parse('r'),
        startsOn: debut,
        expiresOn: expire,
        contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(nom)}`,
        contentType: typeMime,
      },
      cle,
      config.AZURE_STORAGE_ACCOUNT!,
    ).toString();
    return `${this.service.getContainerClient(config.AZURE_STORAGE_CONTAINER_SAIN).getBlockBlobClient(chemin).url}?${sas}`;
  }
}
