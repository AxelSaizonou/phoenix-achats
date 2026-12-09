import { ForbiddenException } from '@nestjs/common';
import { config } from '../config';
import type { Utilisateur } from './auth.types';

/** Code d'erreur stable : le portail le reconnaît et relance la connexion au lieu d'afficher un refus. */
export const CODE_SECONDE_AUTHENTIFICATION = 'SECONDE_AUTHENTIFICATION';

/**
 * Seconde authentification avant un export (US-27, TR-37 ; écart de la recette du 18/11).
 *
 * Pourquoi : un export sort tout un package de Phoenix (documents, offres de tous les fournisseurs, prix).
 * Une session ouverte et laissée sans surveillance, ou un jeton volé, ne doit pas suffire : l'export
 * demande une preuve d'authentification récente, donnée au moment de l'export.
 *
 *  - Mode entra : le jeton doit porter le contexte d'authentification dédié (claim acrs, ENTRA_INTERNE_EXPORT_ACRS),
 *    que l'accès conditionnel d'Entra n'accorde qu'après une nouvelle connexion avec MFA. Sans ce réglage,
 *    l'export est refusé : on ne laisse jamais sortir un package sans la preuve exigée.
 *  - Mode dev (connexion simulée) : la connexion doit dater de moins de EXPORT_AUTH_RECENTE_MIN minutes
 *    (claim auth_time du jeton de développement). C'est une simulation, présentée comme telle (DC-01) :
 *    elle montre le parcours, pas la sécurité d'Entra.
 *
 * Le refus est un 403 (pas un 401) : un 401 déconnecterait le portail, alors qu'il suffit de se ré-authentifier.
 */
export function exigerSecondeAuthentification(u: Utilisateur, maintenant = Date.now()): void {
  if (u.modeAuth === 'entra') {
    const contexte = config.ENTRA_INTERNE_EXPORT_ACRS;
    if (!contexte) {
      throw new ForbiddenException({
        message: 'Export indisponible : la seconde authentification avant export n’est pas encore configurée dans Entra ID (contexte d’authentification). Prévenez l’administrateur.',
        code: 'SECONDE_AUTHENTIFICATION_NON_CONFIGUREE',
      });
    }
    if (!(u.acrs ?? []).includes(contexte)) {
      throw new ForbiddenException({ message: 'Confirmez votre identité pour exporter (seconde authentification).', code: CODE_SECONDE_AUTHENTIFICATION });
    }
    return;
  }
  const delaiS = config.EXPORT_AUTH_RECENTE_MIN * 60;
  const age = u.authentifieLe ? Math.floor(maintenant / 1000) - u.authentifieLe : Number.POSITIVE_INFINITY;
  if (!(age >= 0 && age <= delaiS)) {
    throw new ForbiddenException({
      message: `Confirmez votre identité pour exporter : la dernière connexion date de plus de ${config.EXPORT_AUTH_RECENTE_MIN} minutes.`,
      code: CODE_SECONDE_AUTHENTIFICATION,
    });
  }
}
