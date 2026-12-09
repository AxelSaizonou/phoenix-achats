import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export type Role = 'ING' | 'PM' | 'SAV' | 'ADM' | 'FOU';
export type Espace = 'interne' | 'fournisseur';

/** Compte connecté : identité lue dans le jeton puis rapprochée du compte en base (R-DEV-01). */
export interface Utilisateur {
  id: number;
  role: Role;            // groupe RBAC du compte (role_defaut) ; le rôle sur un projet vient de l'affectation
  habilitation: string | null; // v1.23 · E-146 : niveau maximal fixé par l'ADM ; null = plafond du rôle seul
  organisationId: number;
  nom: string;
  prenom: string | null;
  espace: Espace;
  modeAuth: 'dev' | 'entra';
  // US-27 : preuves d'authentification lues dans le jeton (contextes Entra satisfaits, heure de la connexion en dev)
  acrs?: string[];
  authentifieLe?: number | null;
  delaiInactivite?: number; // v1.35 · E-170 : minutes sans activité avant la fermeture de la session (décidé par la base)
}

export const PUBLIC = 'phoenix:public';
/** Route sans jeton (santé, configuration de connexion, téléchargement par lien signé). */
export const Public = () => SetMetadata(PUBLIC, true);

export const Moi = createParamDecorator((_: unknown, ctx: ExecutionContext): Utilisateur => {
  return ctx.switchToHttp().getRequest().utilisateur;
});
