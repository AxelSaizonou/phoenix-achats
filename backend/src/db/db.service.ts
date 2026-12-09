import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { config } from '../config';
import './types';

/** Client limité à une transaction ouverte par le service : impossible d'oublier l'utilisateur. */
export interface Tx {
  query<T extends QueryResultRow = any>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T extends QueryResultRow = any>(sql: string, params?: unknown[]): Promise<T | undefined>;
}

/**
 * Service de transaction unique (R-DEV-02). Toute requête de l'API passe par ici :
 * BEGIN, set_config('phoenix.utilisateur_id', <compte du jeton>, true) — équivalent de
 * SET LOCAL, donc limité à la transaction même quand la connexion retourne au pool —,
 * requêtes métier, COMMIT (ou ROLLBACK au moindre refus de la base).
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly log = new Logger('Base');
  private readonly pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL_MAX,
    application_name: 'phoenix-api',
    // Délais maximum (05/11) : requête SQL, attente d'une connexion, transaction ouverte et inactive.
    // Une requête trop longue est annulée par la base (code 57014) et l'API répond 503 avec un message clair.
    statement_timeout: config.DB_REQUETE_DELAI_MS,
    connectionTimeoutMillis: config.DB_CONNEXION_DELAI_MS,
    idle_in_transaction_session_timeout: config.DB_TRANSACTION_INACTIVE_DELAI_MS,
  });

  constructor() {
    this.pool.on('error', (e) => this.log.error(`Connexion du pool en erreur : ${e.message}`));
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  /** Transaction au nom de l'utilisateur authentifié (identifiant lu dans le jeton, jamais dans la requête). */
  async tx<T>(utilisateurId: number, travail: (tx: Tx) => Promise<T>): Promise<T> {
    if (!Number.isSafeInteger(utilisateurId) || utilisateurId <= 0) {
      throw new Error('Transaction sans utilisateur authentifié');
    }
    return this.executer(String(utilisateurId), travail);
  }

  /**
   * Lecture sans utilisateur : uniquement pour la résolution de l'identité à partir du jeton
   * (correspondance e-mail → compte) et la page de connexion de développement. Aucune écriture :
   * la transaction est en lecture seule.
   */
  async lectureSansUtilisateur<T>(travail: (tx: Tx) => Promise<T>): Promise<T> {
    return this.executer(null, travail, true);
  }

  private async executer<T>(uid: string | null, travail: (tx: Tx) => Promise<T>, lectureSeule = false): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query(lectureSeule ? 'BEGIN READ ONLY' : 'BEGIN');
      // Toujours posé (vide si aucun utilisateur) : une connexion réutilisée ne garde rien
      await client.query("SELECT set_config('phoenix.utilisateur_id', $1, true), set_config('phoenix.auto', '', true)", [uid ?? '']);
      const tx: Tx = {
        query: async (sql, params) => (await client.query(sql, params as any[])).rows,
        one: async (sql, params) => (await client.query(sql, params as any[])).rows[0],
      };
      const resultat = await travail(tx);
      await client.query('COMMIT');
      return resultat;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  async sante(): Promise<boolean> {
    const r = await this.pool.query('SELECT 1 AS ok');
    return r.rows[0]?.ok === 1;
  }
}
