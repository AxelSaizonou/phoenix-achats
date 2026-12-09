import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { config, RACINE_DEPOT } from '../config';

export type Editeur = 'SHAREPOINT' | 'INTEGRE';

/** Copie de travail ouverte chez l'éditeur : sa référence (posée une seule fois en base) et l'adresse à ouvrir. */
export interface CopieEdition {
  reference: string;
  url_edition: string | null;
}

/** Ce que porte un lien donné à l'éditeur : la session, la personne dont les droits s'appliquent, l'usage. */
export interface LienEditeur {
  session: number;
  utilisateur: number;
  usage: 'fichier' | 'rappel';
}

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const AUDIENCE_LIEN = 'phoenix-edition-lien';
const encodeur = new TextEncoder();

/**
 * Éditeurs en ligne (R-07, E-182). La base choisit l'éditeur (INTEGRE depuis l'abandon de SharePoint le 03/12) ;
 * ce service ne fait que le piloter.
 *
 * - « simulation » : aucune copie hors de Phoenix ; le fichier modifié est joint par l'utilisateur en figeant.
 * - « onlyoffice » : OnlyOffice Docs hébergé par Phoenix. Toutes les personnes qui ouvrent la même session sont dans
 *   le même document (même clé), en même temps. OnlyOffice lit la révision de départ par un lien signé, et renvoie
 *   chaque enregistrement par un rappel signé (JWT du secret partagé) : l'API garde le dernier comme brouillon de la
 *   session, sur son disque, hors des zones quarantaine et sain. « Figer » demande un dernier enregistrement, puis le
 *   brouillon suit le dépôt habituel (empreinte, quarantaine, antivirus, circuit de validation). Le fichier ne sort
 *   jamais de Phoenix.
 */
@Injectable()
export class EditionService {
  private readonly log = new Logger('Edition');
  private readonly dossierBrouillons = resolve(RACINE_DEPOT, config.STORAGE_DIR, 'edition');

  get mode(): string {
    return config.EDITION_MODE;
  }

  /** En simulation, l'utilisateur joint le fichier modifié en figeant ; avec OnlyOffice, l'API le récupère. */
  get fichierJointAuFigement(): boolean {
    return this.mode === 'simulation';
  }

  private get secret() {
    return encodeur.encode(config.ONLYOFFICE_JWT_SECRET ?? '');
  }

  async ouvrir(sessionId: number, editeur: Editeur): Promise<CopieEdition> {
    if (this.mode === 'simulation') return { reference: `simulation:${editeur.toLowerCase()}:session-${sessionId}`, url_edition: null };
    // Clé du document chez OnlyOffice : propre à la session (une nouvelle session repart de zéro), 128 caractères au plus
    return { reference: `phx-${sessionId}-${randomBytes(12).toString('base64url')}`, url_edition: null };
  }

  /** Lien signé donné à l'éditeur, valable une journée de travail ; l'audience l'empêche de servir à autre chose. */
  async signerLien(l: LienEditeur): Promise<string> {
    return new SignJWT({ s: l.session, u: l.utilisateur, usage: l.usage })
      .setProtectedHeader({ alg: 'HS256' })
      .setAudience(AUDIENCE_LIEN)
      .setIssuedAt()
      .setExpirationTime(`${config.ONLYOFFICE_LIEN_HEURES}h`)
      .sign(this.secret);
  }

  async lireLien(jeton: string, usage: LienEditeur['usage']): Promise<LienEditeur> {
    if (this.mode !== 'onlyoffice') throw new UnauthorizedException('Éditeur en ligne non configuré.');
    try {
      const { payload } = await jwtVerify(jeton, this.secret, { audience: AUDIENCE_LIEN, algorithms: ['HS256'] });
      const s = Number(payload.s), u = Number(payload.u);
      if (payload.usage !== usage || !Number.isSafeInteger(s) || !Number.isSafeInteger(u)) throw new Error('usage');
      return { session: s, utilisateur: u, usage };
    } catch {
      throw new UnauthorizedException('Lien de l’éditeur invalide ou expiré.');
    }
  }

  /**
   * Configuration de l'éditeur pour une personne (signée : OnlyOffice refuse une configuration modifiée).
   * Chaque personne qui ouvre la session reçoit la même clé : elles modifient le même document ensemble.
   */
  async configuration(p: { session: number; cle: string; nom_fichier: string; mime: string; utilisateur: { id: number; nom: string }; langue: string }) {
    const word = p.mime === MIME_DOCX;
    const base = config.ONLYOFFICE_URL_PHOENIX!.replace(/\/$/, '');
    const [lienFichier, lienRappel] = await Promise.all([
      this.signerLien({ session: p.session, utilisateur: p.utilisateur.id, usage: 'fichier' }),
      this.signerLien({ session: p.session, utilisateur: p.utilisateur.id, usage: 'rappel' }),
    ]);
    const cfg = {
      document: {
        fileType: word ? 'docx' : 'xlsx',
        key: p.cle,
        title: p.nom_fichier,
        url: `${base}/edition/fichier/${lienFichier}`,
        // Pas de téléchargement depuis l'éditeur : le fichier se télécharge dans Phoenix, journalisé
        permissions: { edit: true, download: false, print: true, comment: true, review: true },
      },
      documentType: word ? 'word' : 'cell',
      editorConfig: {
        callbackUrl: `${base}/edition/rappel/${lienRappel}`,
        lang: p.langue,
        mode: 'edit',
        user: { id: String(p.utilisateur.id), name: p.utilisateur.nom },
        customization: { forcesave: true, autosave: true, compactHeader: true, about: false, feedback: false, help: false },
      },
    };
    const token = await new SignJWT(cfg as any).setProtectedHeader({ alg: 'HS256' }).sign(this.secret);
    return {
      script: `${config.ONLYOFFICE_URL_PUBLIQUE!.replace(/\/$/, '')}/web-apps/apps/api/documents/api.js`,
      configuration: { ...cfg, token },
    };
  }

  /**
   * Rappel d'OnlyOffice : la charge est lue dans le jeton signé (en-tête Authorization, ou champ token du corps),
   * jamais dans le corps non signé.
   */
  async verifierRappel(autorisation: string | undefined, corps: any): Promise<{ key: string; status: number; url?: string }> {
    const jeton = autorisation?.startsWith('Bearer ') ? autorisation.slice(7) : typeof corps?.token === 'string' ? corps.token : null;
    if (!jeton) throw new UnauthorizedException('Rappel de l’éditeur sans jeton.');
    try {
      const { payload } = await jwtVerify(jeton, this.secret, { algorithms: ['HS256'] });
      const charge: any = (payload as any).payload ?? payload; // en-tête : { payload: corps } ; corps : le corps lui-même
      if (typeof charge.key !== 'string' || typeof charge.status !== 'number') throw new Error('charge');
      return { key: charge.key, status: charge.status, url: typeof charge.url === 'string' ? charge.url : undefined };
    } catch {
      throw new UnauthorizedException('Rappel de l’éditeur : jeton invalide.');
    }
  }

  /**
   * Garde le document enregistré par OnlyOffice comme brouillon de la session. L'adresse doit être celle
   * d'OnlyOffice (vue par le navigateur ou par l'API) : jamais une autre machine choisie par un tiers.
   */
  async enregistrerBrouillon(sessionId: number, url: string): Promise<void> {
    const r = await fetch(this.adresseInterne(url), { signal: AbortSignal.timeout(config.HTTP_DELAI_MS), redirect: 'error' });
    if (!r.ok) throw new Error(`OnlyOffice : document enregistré illisible (${r.status})`);
    const contenu = Buffer.from(await r.arrayBuffer());
    if (contenu.length === 0 || contenu.length > config.FICHIER_TAILLE_MAX_MO * 1024 * 1024) throw new Error('OnlyOffice : document enregistré vide ou trop gros');
    await mkdir(this.dossierBrouillons, { recursive: true });
    const chemin = this.cheminBrouillon(sessionId);
    await writeFile(`${chemin}.tmp`, contenu);
    await rename(`${chemin}.tmp`, chemin); // jamais un brouillon à moitié écrit
  }

  async lireBrouillon(sessionId: number): Promise<{ contenu: Buffer; date: number } | null> {
    const chemin = this.cheminBrouillon(sessionId);
    try {
      const [contenu, s] = await Promise.all([readFile(chemin), stat(chemin)]);
      return { contenu, date: s.mtimeMs };
    } catch {
      return null;
    }
  }

  /**
   * Demande à OnlyOffice d'enregistrer tout de suite (personnes encore dans l'éditeur), puis attend le brouillon.
   * Renvoie le dernier brouillon, ou null si rien n'a jamais été enregistré.
   */
  async dernierEtat(sessionId: number, cle: string): Promise<{ contenu: Buffer; date: number } | null> {
    const depuis = Date.now();
    const erreur = await this.commande({ c: 'forcesave', key: cle });
    // 0 : enregistrement demandé ; 4 : rien de changé depuis le dernier ; 1 : personne dans l'éditeur
    if (erreur === 0) {
      const limite = depuis + 20_000;
      while (Date.now() < limite) {
        const b = await this.lireBrouillon(sessionId);
        if (b && b.date >= depuis - 1000) return b;
        await new Promise((ok) => setTimeout(ok, 400));
      }
      throw new Error('OnlyOffice n’a pas renvoyé le document à temps');
    }
    if (erreur !== 4 && erreur !== 1) throw new Error(`OnlyOffice : commande refusée (erreur ${erreur})`);
    return this.lireBrouillon(sessionId);
  }

  /**
   * Après figement ou abandon : la session de l'éditeur est fermée et le brouillon effacé ; Phoenix fait foi.
   * Appelé après la validation de la transaction ; un échec est seulement signalé au journal.
   */
  async supprimerCopie(reference: string | null, sessionId?: number): Promise<void> {
    if (!reference || this.mode === 'simulation') return;
    try {
      await this.commande({ c: 'drop', key: reference });
    } catch (e: any) {
      this.log.warn(`session ${sessionId ?? '?'} : fermeture dans OnlyOffice impossible (${e.message})`);
    }
    if (sessionId !== undefined) await rm(this.cheminBrouillon(sessionId), { force: true });
  }

  private async commande(c: { c: string; key: string }): Promise<number> {
    const token = await new SignJWT(c).setProtectedHeader({ alg: 'HS256' }).sign(this.secret);
    const r = await fetch(`${config.ONLYOFFICE_URL_INTERNE!.replace(/\/$/, '')}/coauthoring/CommandService.ashx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...c, token }),
      signal: AbortSignal.timeout(config.HTTP_DELAI_MS),
    });
    if (!r.ok) throw new Error(`OnlyOffice injoignable (${r.status})`);
    const j: any = await r.json();
    return Number(j.error ?? 0);
  }

  /** Ramène une adresse d'OnlyOffice à son adresse interne ; refuse toute autre machine. */
  adresseInterne(url: string): string {
    const u = new URL(url);
    const interne = new URL(config.ONLYOFFICE_URL_INTERNE!);
    const connues = [interne.origin, new URL(config.ONLYOFFICE_URL_PUBLIQUE!).origin];
    if (!connues.includes(u.origin)) throw new Error('OnlyOffice : adresse du document enregistré inconnue');
    return `${interne.origin}${u.pathname}${u.search}`;
  }

  private cheminBrouillon(sessionId: number) {
    return resolve(this.dossierBrouillons, `session-${Math.trunc(sessionId)}.brouillon`);
  }
}
