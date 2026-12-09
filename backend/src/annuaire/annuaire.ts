import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

// Deux annuaires d'identité : les fournisseurs (Entra External ID) et les employés Orvaine (Entra ID).
// Un jeton ne vaut que pour l'annuaire qui l'a émis (R-DEV-01 : l'identité vient du jeton).
// Socle C1 (30/10), repris dans l'application v2 le 02/11 : JetonsService s'appuie sur ces fonctions.
export type Annuaire = 'fournisseur' | 'interne';

export interface ConfigAnnuaire {
  annuaire: Annuaire;
  emetteur: string; // « iss » attendu dans le jeton
  audience: string; // « aud » attendu dans le jeton
  cles: JWTVerifyGetKey; // clés publiques pour vérifier la signature
  // Contexte d'authentification exigé (claim « acrs »), par exemple « c1 » = « MFA requis » dans l'accès
  // conditionnel Entra. Défini : un jeton obtenu sans ce contexte est refusé (réponse Cyber 6 du 03/11).
  contexteMfa?: string;
}

export interface UtilisateurJeton {
  sub: string;
  annuaire: Annuaire;
  email?: string; // adresse du compte, rapprochée du compte Phoenix par JetonsService
  oid?: string; // identifiant Entra du compte, stable dans le tenant : rapprochement prioritaire (G6, base v1.7)
  acrs?: string[]; // contextes d'authentification satisfaits (MFA, seconde authentification avant export, US-27)
  emisLe?: Date;   // v1.35 · E-170 : émission du jeton (iat) ; un jeton émis avant la fermeture d'une session reste refusé
}

// Jeton de type injection, conservé pour les modules qui veulent une configuration par annuaire.
export const CONFIG_ANNUAIRE = Symbol('CONFIG_ANNUAIRE');

export class JetonRefuse extends Error {}

function variableRequise(env: NodeJS.ProcessEnv, nom: string): string {
  const valeur = env[nom];
  if (!valeur) throw new Error(`Variable d'environnement manquante : ${nom}`);
  return valeur;
}

// Lit la configuration d'un annuaire dans l'environnement (aucun secret dans le code, R-DEV-16).
// Mêmes variables que .env.example : ENTRA_INTERNE_* et ENTRA_FOURNISSEUR_*.
// Échoue au démarrage si une variable manque : on préfère ne pas démarrer plutôt que d'accepter des jetons sans contrôle.
export function chargerConfigAnnuaire(annuaire: Annuaire, env: NodeJS.ProcessEnv = process.env): ConfigAnnuaire {
  const prefixe = `ENTRA_${annuaire.toUpperCase()}`;
  return {
    annuaire,
    emetteur: variableRequise(env, `${prefixe}_ISSUER`),
    audience: variableRequise(env, `${prefixe}_AUDIENCE`),
    // Délai maximum pour lire les clés de l'annuaire (05/11) : 10 s par défaut, HTTP_DELAI_MS sinon
    cles: createRemoteJWKSet(new URL(variableRequise(env, `${prefixe}_JWKS_URI`)), { timeoutDuration: Number(env.HTTP_DELAI_MS ?? 10000) }),
    ...(env[`${prefixe}_MFA_ACRS`] ? { contexteMfa: env[`${prefixe}_MFA_ACRS`] } : {}),
  };
}

// Vérifie un en-tête « Authorization: Bearer <jeton> ».
// Refuse : jeton absent, signature fausse, jeton expiré, mauvais émetteur (= autre annuaire), mauvaise audience.
export async function verifierJeton(enTeteAutorisation: string | undefined, config: ConfigAnnuaire): Promise<UtilisateurJeton> {
  const correspondance = /^Bearer (\S+)$/.exec(enTeteAutorisation ?? '');
  if (!correspondance) throw new JetonRefuse('jeton absent');

  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(correspondance[1], config.cles, {
      issuer: config.emetteur,
      audience: config.audience,
      algorithms: ['RS256'],
    }));
  } catch {
    throw new JetonRefuse('jeton invalide');
  }

  if (typeof payload.sub !== 'string' || payload.sub === '') throw new JetonRefuse('identifiant absent du jeton');
  if (config.contexteMfa) {
    // Preuve du MFA : le jeton doit porter le contexte d'authentification exigé par l'accès conditionnel.
    // Pas la claim « amr », absente des jetons d'accès v2.0 d'Entra.
    const acrs = (payload as Record<string, unknown>).acrs;
    if (!Array.isArray(acrs) || !acrs.includes(config.contexteMfa)) throw new JetonRefuse('jeton obtenu sans MFA');
  }
  const email = emailDe(payload);
  const oid = typeof payload.oid === 'string' && payload.oid !== '' ? payload.oid : undefined;
  const brutAcrs = (payload as Record<string, unknown>).acrs;
  const acrs = Array.isArray(brutAcrs) ? brutAcrs.filter((a): a is string => typeof a === 'string') : [];
  const emisLe = typeof payload.iat === 'number' ? new Date(payload.iat * 1000) : undefined;
  return { sub: payload.sub, annuaire: config.annuaire, ...(email ? { email } : {}), ...(oid ? { oid } : {}), ...(acrs.length ? { acrs } : {}), ...(emisLe ? { emisLe } : {}) };
}

function emailDe(p: JWTPayload): string | undefined {
  const brut = p as Record<string, unknown>;
  const v = brut.email ?? brut.preferred_username ?? brut.upn ?? (Array.isArray(brut.emails) ? brut.emails[0] : undefined);
  return typeof v === 'string' ? v.toLowerCase() : undefined;
}
