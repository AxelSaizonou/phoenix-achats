import { applyDecorators, ExecutionContext, HttpException, HttpStatus, Injectable, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * Limitation du débit des routes sensibles (C39, docs/technique.md (note « Trajet d'une requête »), partie 4.3).
 * Second niveau, dans l'API : le premier est la règle par adresse IP de Front Door (pôle Cloud).
 * La garde s'exécute après la garde d'identité (globale) : la limite se compte **par compte**, ce qui
 * ne pénalise pas tous les fournisseurs derrière le même proxy d'entreprise. Sans compte identifié, elle se
 * compte par adresse. La connexion simulée n'est pas limitée : elle n'existe qu'en développement, les tests
 * de bout en bout s'y connectent des dizaines de fois par minute, et la vraie connexion passe par Entra ID.
 * Compteurs en mémoire, propres à chaque instance de l'API : suffisant pour quelques dizaines d'utilisateurs ;
 * avec plusieurs instances, la limite effective est multipliée par leur nombre (Front Door reste le garde-fou global).
 */
@Injectable()
export class LimiteDebitGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return req.utilisateur?.id ? `compte:${req.utilisateur.id}` : `adresse:${req.ip}`;
  }

  protected async throwThrottlingException(_ctx: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    const secondes = Math.max(1, Math.ceil(detail.timeToBlockExpire ?? detail.timeToExpire ?? 60));
    throw new HttpException(
      { message: `Trop de demandes en peu de temps : réessayez dans ${secondes} s. Si vous n'avez rien fait d'inhabituel, prévenez l'équipe Phoenix.`, code: 'LIMITE_DEBIT' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** Valeurs par type d'action : nombre de requêtes admises par minute et par compte. */
export const LIMITES = {
  activation: 5, // activation ou déclin d'une invitation fournisseur
  depot: 30, // dépôt d'un fichier : version d'offre, pièce, document, révision
  message: 20, // envoi d'un message
} as const;

/** À poser sur une route sensible : `@LimiteDebit('depot')`. */
export const LimiteDebit = (type: keyof typeof LIMITES) =>
  applyDecorators(UseGuards(LimiteDebitGuard), Throttle({ default: { limit: LIMITES[type], ttl: 60_000 } }));
