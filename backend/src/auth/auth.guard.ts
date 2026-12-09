import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { config } from '../config';
import { DbService } from '../db/db.service';
import { PUBLIC, Utilisateur } from './auth.types';
import { JetonsService } from './jetons.service';

/**
 * Garde unique (R-DEV-01, R-DEV-05, R-DEV-12) :
 *  - jeton lu dans l'en-tête Authorization uniquement (jamais un cookie) ;
 *  - /api/interne/... : jetons de l'annuaire Orvaine et comptes internes seulement ;
 *  - /api/fournisseur/... : jetons de l'annuaire fournisseurs et comptes FOU seulement ;
 *  - le compte doit exister et être actif dans Phoenix ; son rôle est lu en base, pas dans le jeton ;
 *  - v1.35 · E-170 : la session ne doit pas être fermée pour inactivité ; la base en décide (toucher_session).
 *    En-tête « X-Phoenix-Activite: non » : interrogation automatique de l'écran, vérifiée sans prolonger la session.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jetons: JetonsService, private readonly db: DbService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const entete: string | undefined = req.headers.authorization;
    if (!entete?.startsWith('Bearer ')) throw new UnauthorizedException('Authentification requise : connectez-vous.');
    const identite = await this.jetons.verifier(entete.slice(7).trim());

    // Jeton Entra : d'abord l'identifiant d'annuaire (oid, G6), puis l'e-mail. Un compte déjà lié à un autre
    // identifiant d'annuaire n'est jamais rapproché par son seul e-mail (adresse réattribuée, homonyme).
    const compte = await this.db.lectureSansUtilisateur((tx) =>
      identite.utilisateurId
        ? tx.one(`SELECT utilisateur_id, role_defaut, organisation_id, nom, prenom FROM utilisateur WHERE utilisateur_id = $1 AND actif`, [identite.utilisateurId])
        : tx.one(
            `SELECT utilisateur_id, role_defaut, organisation_id, nom, prenom FROM utilisateur
              WHERE actif AND (($1::text IS NOT NULL AND id_annuaire = $1)
                    OR ($2::text IS NOT NULL AND lower(email) = lower($2) AND (id_annuaire IS NULL OR id_annuaire = $1)))
              ORDER BY (id_annuaire = $1) DESC NULLS LAST LIMIT 1`,
            [identite.idAnnuaire ?? null, identite.email ?? null],
          ),
    );
    if (!compte) throw new UnauthorizedException('Compte inconnu ou désactivé dans Phoenix : contactez l’administrateur.');

    const estFournisseur = compte.role_defaut === 'FOU';
    if (estFournisseur !== (identite.espace === 'fournisseur')) {
      throw new ForbiddenException('Ce compte n’appartient pas à cet annuaire (interne Orvaine ou fournisseurs).');
    }
    const chemin: string = req.path ?? req.url;
    if (chemin.startsWith('/api/interne') && estFournisseur) {
      throw new ForbiddenException('Espace interne Orvaine : accès refusé aux comptes fournisseurs.');
    }
    if (chemin.startsWith('/api/fournisseur') && !estFournisseur) {
      throw new ForbiddenException('Portail fournisseur : réservé aux comptes fournisseurs invités.');
    }
    // v1.35 · E-170 : session fermée après le délai d'inactivité (30 min, 15 pour l'ADM), décidé par la base ; seule une
    // nouvelle connexion, donc un jeton émis après la fermeture, la rouvre. Un jeton encore valable ne suffit pas.
    // v1.23 · E-146 : habilitation fixée par l'ADM (null : plafond du rôle seul). Jamais lue par l'API fournisseur,
    // dont le rôle de base n'a pas accès aux habilitations (E-127).
    // Une seule transaction pour les deux (mesure de charge du 29/11) : chaque transaction en plus occupe une connexion
    // du pool (DATABASE_POOL_MAX) et réduisait le débit en pointe de 45 %.
    const activite = String(req.headers['x-phoenix-activite'] ?? '').toLowerCase() !== 'non';
    const session = await this.db.tx(compte.utilisateur_id, (tx) =>
      estFournisseur
        ? tx.one(`SELECT toucher_session($1, $2) AS delai, NULL::text AS niveau`, [identite.emisLe ?? null, activite])
        : tx.one(`SELECT toucher_session($1, $2) AS delai, habilitation_de($3) AS niveau`, [identite.emisLe ?? null, activite, compte.utilisateur_id]),
    );
    const habilitation = session?.niveau ?? null;
    if (session?.delai == null) {
      throw new UnauthorizedException({ message: 'Session fermée après une période sans activité : reconnectez-vous.', code: 'SESSION_INACTIVE' });
    }
    const u: Utilisateur = {
      id: compte.utilisateur_id,
      habilitation,
      role: compte.role_defaut,
      organisationId: compte.organisation_id,
      nom: compte.nom,
      prenom: compte.prenom,
      espace: identite.espace,
      modeAuth: config.AUTH_MODE,
      acrs: identite.acrs ?? [],
      authentifieLe: identite.authentifieLe ?? null,
      delaiInactivite: Number(session.delai),
    };
    req.utilisateur = u;
    return true;
  }
}
