import { Injectable, UnauthorizedException } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { chargerConfigAnnuaire, JetonRefuse, verifierJeton, type ConfigAnnuaire } from '../annuaire/annuaire';
import { config, espaceActif, espacesActifs } from '../config';
import type { Espace } from './auth.types';

/** Ce que le jeton prouve : l'espace (annuaire émetteur) et l'identité du compte. */
export interface IdentiteJeton {
  espace: Espace;
  utilisateurId?: number; // jeton de développement : identifiant du compte Phoenix
  email?: string;         // jeton Entra : adresse du compte de l'annuaire
  idAnnuaire?: string;    // jeton Entra : « oid », rapproché en priorité de utilisateur.id_annuaire (G6)
  acrs?: string[];        // jeton Entra : contextes d'authentification satisfaits (US-27)
  authentifieLe?: number; // jeton de développement : heure de la dernière connexion confirmée (s, claim auth_time)
  emisLe?: Date;          // v1.35 · E-170 : émission du jeton (iat), pour la fin de session décidée par la base
}

const EMETTEUR_DEV = 'phoenix-dev-local';

/**
 * Vérification des jetons (R-DEV-01, R-DEV-05).
 * Mode entra : la vérification par annuaire du socle C1 (annuaire.ts) est appliquée, uniquement pour
 * les espaces servis par ce processus (ESPACE). L'API interne ne charge donc même pas la configuration
 * de l'annuaire fournisseurs : un jeton fournisseur y est refusé avant toute lecture en base.
 * Le démarrage échoue si la configuration d'un annuaire actif manque.
 */
@Injectable()
export class JetonsService {
  private readonly cleDev = config.DEV_JWT_SECRET ? new TextEncoder().encode(config.DEV_JWT_SECRET) : null;
  private readonly annuaires: ConfigAnnuaire[] =
    config.AUTH_MODE === 'entra' ? espacesActifs.map((espace) => chargerConfigAnnuaire(espace)) : [];

  /** Vérifie signature, expiration, émetteur et audience ; ne lit jamais une identité ailleurs que dans le jeton. */
  async verifier(jeton: string): Promise<IdentiteJeton> {
    if (config.AUTH_MODE === 'dev') return this.verifierDev(jeton);
    return this.verifierEntra(jeton);
  }

  private async verifierDev(jeton: string): Promise<IdentiteJeton> {
    let identite: IdentiteJeton;
    try {
      const { payload } = await jwtVerify(jeton, this.cleDev!, { issuer: EMETTEUR_DEV, algorithms: ['HS256'] });
      const id = Number(payload.sub);
      const espace: Espace = payload.esp === 'fournisseur' ? 'fournisseur' : 'interne';
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('sub');
      identite = {
        espace, utilisateurId: id,
        ...(typeof payload.auth_time === 'number' ? { authentifieLe: payload.auth_time } : {}),
        ...(typeof payload.iat === 'number' ? { emisLe: new Date(payload.iat * 1000) } : {}),
      };
    } catch {
      throw new UnauthorizedException('Session expirée ou jeton invalide : reconnectez-vous.');
    }
    if (!espaceActif(identite.espace)) throw new UnauthorizedException('Jeton d’un autre espace : refusé par cette API.');
    return identite;
  }

  private async verifierEntra(jeton: string): Promise<IdentiteJeton> {
    for (const annuaire of this.annuaires) {
      try {
        const u = await verifierJeton(`Bearer ${jeton}`, annuaire);
        if (!u.email && !u.oid) throw new UnauthorizedException('Jeton sans identifiant de compte (claim oid, email, preferred_username ou upn).');
        return { espace: u.annuaire, email: u.email, idAnnuaire: u.oid, acrs: u.acrs ?? [], emisLe: u.emisLe };
      } catch (e) {
        if (e instanceof UnauthorizedException) throw e;
        if (!(e instanceof JetonRefuse)) throw e;
        // jeton d'un autre annuaire : essai suivant
      }
    }
    throw new UnauthorizedException('Jeton refusé : signature, émetteur, audience ou expiration invalide, ou annuaire non servi par cette API.');
  }

  /** Jeton de la connexion de développement, signé par le serveur (le navigateur ne peut pas le fabriquer). */
  async emettreDev(utilisateurId: number, espace: Espace): Promise<string> {
    if (config.AUTH_MODE !== 'dev' || !this.cleDev) throw new UnauthorizedException('Connexion de développement désactivée.');
    if (!espaceActif(espace)) throw new UnauthorizedException('Ce compte appartient à l’autre espace : connectez-vous sur l’autre portail.');
    // auth_time : heure de cette connexion, lue par la seconde authentification avant export (US-27)
    return new SignJWT({ esp: espace, auth_time: Math.floor(Date.now() / 1000) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(utilisateurId))
      .setIssuer(EMETTEUR_DEV)
      .setIssuedAt()
      .setExpirationTime('8h')
      .sign(this.cleDev);
  }
}
