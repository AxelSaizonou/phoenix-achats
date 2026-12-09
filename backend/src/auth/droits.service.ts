import { ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DbService, Tx } from '../db/db.service';
import type { Role, Utilisateur } from './auth.types';

export const RANG: Record<string, number> = { PUBLIC: 1, RESTRICTED: 2, CONFIDENTIAL: 3, SECRET: 4 };

/**
 * Contrôle d'accès de l'API. v1.24 · R-DEV-06 : la base décide, l'API applique.
 *  - Accès à un projet et confidentialité (rôle sur le projet, matrice des droits, niveau de l'objet, habilitation E-146) :
 *    fonction acces_projet de la base ; l'API traduit sa réponse en statut HTTP.
 *  - Filtrage d'une liste par niveau : fonction niveau_autorise de la base, en une requête.
 *  - Documents : la base les rend invisibles au-dessus du niveau de la personne (sécurité au niveau des lignes).
 * La copie de la matrice chargée au démarrage ne sert qu'aux menus (actionsDe) et aux actions globales sans niveau
 * (exigerGlobal : créer un projet, gérer les comptes), dont les écritures sont de toute façon refusées par la base.
 */
@Injectable()
export class DroitsService implements OnModuleInit {
  private matrice = new Map<string, string | null>(); // « ROLE:ACTION » → niveau_max

  constructor(private readonly db: DbService) {}

  async onModuleInit() {
    await this.recharger();
  }

  async recharger() {
    const lignes = await this.db.lectureSansUtilisateur((tx) => tx.query(`SELECT role_code, action, niveau_max FROM permission`));
    this.matrice = new Map(lignes.map((l) => [`${l.role_code}:${l.action}`, l.niveau_max]));
  }

  actionsDe(role: Role): string[] {
    return [...this.matrice.keys()].filter((k) => k.startsWith(role + ':')).map((k) => k.slice(role.length + 1));
  }

  /** Action globale (sans projet ni niveau) : PROJET_CREER, COMPTE_INTERNE_GERER, JOURNAL_CONSULTER (ADM)… */
  exigerGlobal(u: Utilisateur, action: string) {
    if (!this.matrice.has(`${u.role}:${action}`)) throw new ForbiddenException(`Action réservée : votre profil (${u.role}) n’a pas le droit ${action}.`);
  }

  /** La base décide, pour chaque demande (rôle, action, niveau), si le compte connecté y a droit. */
  async autorises(tx: Tx, u: Utilisateur, demandes: { role: string | null; action: string; niveau: string | null }[]): Promise<boolean[]> {
    if (!demandes.length) return [];
    const lignes = await tx.query(
      `SELECT d.n, COALESCE(niveau_autorise(d.role, d.action, d.niveau, $4), false) AS ok
         FROM unnest($1::text[], $2::text[], $3::text[]) WITH ORDINALITY AS d(role, action, niveau, n) ORDER BY d.n`,
      [demandes.map((d) => d.role), demandes.map((d) => d.action), demandes.map((d) => d.niveau), u.id],
    );
    return lignes.map((l) => l.ok === true);
  }

  /** Garde les lignes que la base autorise. */
  async filtrer<T>(tx: Tx, u: Utilisateur, lignes: T[], demande: (l: T) => { role: string | null; action: string; niveau: string | null }): Promise<T[]> {
    const ok = await this.autorises(tx, u, lignes.map(demande));
    return lignes.filter((_, i) => ok[i]);
  }

  /**
   * Action sur un projet : la base (acces_projet) vérifie l'affectation, le droit du rôle au niveau de l'objet
   * et l'habilitation de la personne. Renvoie le rôle sur le projet.
   */
  async exigerProjet(tx: Tx, u: Utilisateur, projetId: number, action: string | string[], classificationObjet?: string | null): Promise<Role> {
    const actions = Array.isArray(action) ? action : [action];
    const r = await tx.one(`SELECT role, statut, message FROM acces_projet($1, $2::text[], $3)`, [projetId, actions, classificationObjet ?? null]);
    if (!r || r.statut === 404) throw new NotFoundException(r?.message ?? 'Projet introuvable.');
    if (r.statut !== 200) throw new ForbiddenException(r.message);
    return r.role;
  }

  /** Rôle sur le projet, sans contrôle d'action (null si non affecté). */
  async roleSurProjet(tx: Tx, u: Utilisateur, projetId: number): Promise<Role | null> {
    const r = await tx.one(`SELECT role_sur_projet($1, $2) AS role`, [u.id, projetId]);
    return r?.role ?? null;
  }
}
