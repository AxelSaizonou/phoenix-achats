import { applyDecorators, BadRequestException, CallHandler, ConflictException, ExecutionContext, HttpStatus, Injectable, NestInterceptor, UnprocessableEntityException, UseInterceptors } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { ApiHeader } from '@nestjs/swagger';
import { catchError, from, mergeMap, of, throwError, type Observable } from 'rxjs';
import { DbService } from '../db/db.service';

/**
 * Idempotence des dépôts (C41, docs/technique.md (note « Trajet d'une requête »), partie 4.4 ; base v1.18).
 * Le portail envoie un en-tête Idempotency-Key, le même tant que l'utilisateur recommence la même action
 * après une coupure. La première requête réserve la clé (table cle_idempotence, au nom du compte) ; une requête
 * rejouée avec la même clé reçoit la réponse de la première, sans second dépôt. Si la première est encore en
 * cours : 409 ; si elle a échoué, sa réservation est retirée et l'on peut réessayer. Sans en-tête : inchangé.
 */
const FORMAT = /^[A-Za-z0-9_-]{16,128}$/;
const VALIDITE_S = 24 * 3600; // une clé sert 24 h
const EN_COURS_S = 120; // au-delà, une réservation sans réponse est considérée comme abandonnée

@Injectable()
export class IdempotenceInterceptor implements NestInterceptor {
  constructor(private readonly db: DbService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = ctx.switchToHttp().getRequest();
    const cle = req.headers['idempotency-key'];
    const compte: number | undefined = req.utilisateur?.id;
    if (cle === undefined || !compte) return next.handle();
    if (typeof cle !== 'string' || !FORMAT.test(cle)) {
      throw new BadRequestException({ message: 'En-tête Idempotency-Key invalide : 16 à 128 lettres, chiffres, « - » ou « _ ».', code: 'IDEMPOTENCE' });
    }
    const requete = `${req.method} ${String(req.originalUrl).split('?')[0]}`;
    const statut = Reflect.getMetadata(HTTP_CODE_METADATA, ctx.getHandler()) ?? (req.method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);

    const etat = await this.db.tx(compte, async (tx) => {
      // Le compte est posé par la base (déclencheur a_auteur) : la valeur 0 envoyée ici est remplacée
      if (await tx.one(`INSERT INTO cle_idempotence (utilisateur_id, cle, requete) VALUES (0, $1, $2) ON CONFLICT DO NOTHING RETURNING cle`, [cle, requete])) {
        return { rejeu: false as const };
      }
      const r = await tx.one(
        `SELECT requete, statut_http, reponse, extract(epoch FROM now() - creee_le) AS age FROM cle_idempotence WHERE utilisateur_id = $1 AND cle = $2`,
        [compte, cle],
      );
      if (r.requete !== requete) throw new UnprocessableEntityException({ message: 'Cette clé a déjà servi pour une autre demande.', code: 'IDEMPOTENCE' });
      const age = Number(r.age);
      const expiree = age > VALIDITE_S;
      if (r.statut_http === null && !expiree && age <= EN_COURS_S) {
        throw new ConflictException({ message: 'Le même envoi est déjà en cours : attendez quelques secondes, puis rechargez la page.', code: 'IDEMPOTENCE_EN_COURS' });
      }
      if (r.statut_http !== null && !expiree) return { rejeu: true as const, reponse: r.reponse };
      // Clé expirée, ou réservation abandonnée : elle repart pour cette requête
      await tx.query(`UPDATE cle_idempotence SET statut_http = NULL, reponse = NULL, creee_le = now() WHERE utilisateur_id = $1 AND cle = $2`, [compte, cle]);
      return { rejeu: false as const };
    });

    if (etat.rejeu) {
      ctx.switchToHttp().getResponse().setHeader('Idempotent-Replayed', 'true');
      return of(etat.reponse);
    }
    return next.handle().pipe(
      mergeMap((corps) => from(this.db.tx(compte, (tx) => tx.query(
        `UPDATE cle_idempotence SET statut_http = $3, reponse = $4 WHERE utilisateur_id = $1 AND cle = $2`, [compte, cle, statut, JSON.stringify(corps ?? null)],
      ))).pipe(mergeMap(() => of(corps)))),
      // Échec du dépôt : la réservation est retirée, l'utilisateur peut réessayer avec la même clé
      catchError((e) => from(this.db.tx(compte, (tx) => tx.query(`DELETE FROM cle_idempotence WHERE utilisateur_id = $1 AND cle = $2 AND statut_http IS NULL`, [compte, cle])).catch(() => undefined))
        .pipe(mergeMap(() => throwError(() => e)))),
    );
  }
}

/** À poser sur une route de dépôt : `@Idempotent()`. */
export const Idempotent = () =>
  applyDecorators(
    UseInterceptors(IdempotenceInterceptor),
    ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Même valeur pour une même action rejouée (16 à 128 caractères) : la seconde requête reçoit la réponse de la première, sans second dépôt.' }),
  );
