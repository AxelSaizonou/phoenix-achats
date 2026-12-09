import { Controller, Get, NotFoundException, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { config, modeDeveloppement } from '../config';
import { DbService } from '../db/db.service';
import { Corps, DocCorps, id } from '../common/validation';
import { Moi, Public, Utilisateur } from './auth.types';
import { DroitsService } from './droits.service';
import { JetonsService } from './jetons.service';

const ConnexionDev = z.object({ utilisateur_id: id });

@ApiTags('Session')
@Controller()
export class SessionController {
  constructor(private readonly db: DbService, private readonly droits: DroitsService, private readonly jetons: JetonsService) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'État de l’API et de la base' })
  async health() {
    const base = await this.db.sante().catch(() => false);
    return { status: base ? 'ok' : 'degrade', service: 'phoenix-api', base: base ? 'connectee' : 'indisponible' };
  }

  @Public()
  @Get('session/configuration')
  @ApiOperation({ summary: 'Mode d’authentification et paramètres publics de connexion (MSAL), sans secret' })
  configuration() {
    return {
      mode: config.AUTH_MODE,
      avertissement: modeDeveloppement
        ? 'Mode développement : connexion simulée par choix d’un compte de la base. Aucune authentification réelle (ni Entra ID, ni double facteur). Désactivé en production.'
        : null,
      interne: config.ENTRA_INTERNE_CLIENT_ID
        ? { clientId: config.ENTRA_INTERNE_CLIENT_ID, authority: config.ENTRA_INTERNE_AUTHORITY, scope: config.ENTRA_INTERNE_SCOPE,
            // Cyber 6 : contexte MFA (ex. c1) exigé par l'API dans chaque jeton. Entra n'émet la claim acrs que si
            // l'application la demande : le portail la demande dès la connexion (sinon 401 « jeton obtenu sans MFA »).
            contexteMfa: config.ENTRA_INTERNE_MFA_ACRS ?? null,
            // US-27 : contexte que le portail demande à Entra (claims challenge) avant un export
            contexteExport: config.ENTRA_INTERNE_EXPORT_ACRS ?? null }
        : null,
      fournisseur: config.ENTRA_FOURNISSEUR_CLIENT_ID
        ? { clientId: config.ENTRA_FOURNISSEUR_CLIENT_ID, authority: config.ENTRA_FOURNISSEUR_AUTHORITY, scope: config.ENTRA_FOURNISSEUR_SCOPE,
            contexteMfa: config.ENTRA_FOURNISSEUR_MFA_ACRS ?? null }
        : null,
      stockage: config.STORAGE_MODE,
    };
  }

  @ApiBearerAuth()
  @Get('session/moi')
  @ApiOperation({ summary: 'Compte connecté, droits de son groupe et projets affectés (affichage des menus, R-DEV-07)' })
  async moi(@Moi() u: Utilisateur) {
    return this.db.tx(u.id, async (tx) => {
      const compte = await tx.one(
        `SELECT u.utilisateur_id AS id, u.nom, u.prenom, u.role_defaut AS role, u.mfa_active, o.organisation_id, o.nom AS organisation, o.type_organisation
           FROM utilisateur u JOIN organisation o USING (organisation_id) WHERE u.utilisateur_id = $1`,
        [u.id],
      );
      const affectations = await tx.query(
        `SELECT a.projet_id, p.code_projet, p.nom, p.statut, p.classification, a.role_code AS role
           FROM affectation a JOIN projet p USING (projet_id) WHERE a.utilisateur_id = $1 AND a.actif AND p.statut <> 'ANNULE' ORDER BY p.code_projet`,
        [u.id],
      );
      const actionsParRole: Record<string, string[]> = {};
      for (const r of new Set([u.role, ...affectations.map((a) => a.role)])) actionsParRole[r] = this.droits.actionsDe(r as any);
      // v1.23 · E-146 : l'habilitation s'affiche dans le profil (null : plafond du rôle seul)
      // v1.35 · E-170 : délai fixé par la base, lu par la garde d'inactivité des portails (avertissement 2 min avant)
      return { compte, habilitation: u.habilitation, espace: u.espace, mode_auth: u.modeAuth, affectations, actions: actionsParRole,
               inactivite_minutes: u.delaiInactivite };
    });
  }

}

/**
 * Connexion simulée, développement uniquement. Contrôleur séparé : il n'est enregistré que si
 * AUTH_MODE=dev (app.module.ts). En mode entra, comme en production, ces routes n'existent pas ;
 * sinon la validation du corps répondrait avant le refus et révélerait la route (test routes.test.mjs).
 * Le refus 404 dans chaque méthode reste une seconde barrière.
 */
/**
 * Comptes proposés par la connexion simulée selon l'API (pôle Cyber, 07/11) : l'API fournisseur ne liste que
 * les comptes fournisseurs, l'API interne que les comptes internes. Avant, chaque portail listait les 21 comptes,
 * avec les noms et les projets des employés, alors que la connexion d'un compte de l'autre espace y est refusée.
 */
export function filtreComptesDev(espace: string): string {
  if (espace === 'fournisseur') return `u.role_defaut = 'FOU'`;
  if (espace === 'interne') return `u.role_defaut <> 'FOU'`;
  return 'true';
}

@ApiTags('Session')
@Controller()
export class ConnexionDevController {
  constructor(private readonly db: DbService, private readonly jetons: JetonsService) {}

  @Public()
  @Get('dev/comptes')
  @ApiOperation({ summary: '[DÉVELOPPEMENT] Comptes actifs proposés par la connexion simulée (404 hors mode dev)' })
  async comptesDev() {
    if (!modeDeveloppement) throw new NotFoundException();
    return this.db.lectureSansUtilisateur((tx) =>
      tx.query(
        `SELECT u.utilisateur_id, u.prenom, u.nom, u.role_defaut AS role, o.nom AS organisation,
                (SELECT string_agg(p.code_projet || ' (' || a.role_code || ')', ', ' ORDER BY p.code_projet)
                   FROM affectation a JOIN projet p USING (projet_id) WHERE a.utilisateur_id = u.utilisateur_id AND a.actif) AS projets,
                CASE WHEN u.role_defaut = 'FOU' THEN (SELECT count(*) FROM invitation i JOIN rfq r USING (rfq_id)
                   WHERE i.utilisateur_id = u.utilisateur_id AND r.statut <> 'BROUILLON' AND i.statut <> 'DECLINEE') END AS consultations_publiees
           FROM utilisateur u JOIN organisation o USING (organisation_id)
          WHERE u.actif AND ${filtreComptesDev(config.ESPACE)} ORDER BY CASE u.role_defaut WHEN 'ING' THEN 1 WHEN 'PM' THEN 2 WHEN 'SAV' THEN 3 WHEN 'FOU' THEN 4 ELSE 5 END, u.nom`,
      ),
    );
  }

  @Public()
  @Post('dev/connexion')
  @DocCorps(ConnexionDev)
  @ApiOperation({ summary: '[DÉVELOPPEMENT] Connexion simulée : jeton signé par le serveur pour un compte actif (404 hors mode dev)' })
  async connexionDev(@Corps(ConnexionDev) corps: z.infer<typeof ConnexionDev>) {
    if (!modeDeveloppement) throw new NotFoundException();
    const c = await this.db.lectureSansUtilisateur((tx) => tx.one(`SELECT utilisateur_id, role_defaut FROM utilisateur WHERE utilisateur_id = $1 AND actif`, [corps.utilisateur_id]));
    if (!c) throw new NotFoundException('Compte inconnu ou désactivé.');
    const espace = c.role_defaut === 'FOU' ? 'fournisseur' : 'interne';
    return { jeton: await this.jetons.emettreDev(c.utilisateur_id, espace), espace, simulation: true };
  }
}
