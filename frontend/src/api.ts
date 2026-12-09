// Client de l'API : jeton dans l'en-tête Authorization (jamais un cookie, R-DEV-12).
// Le navigateur n'envoie jamais d'identité ou de rôle : l'API les lit dans le jeton et la base.
import { debutEnvoi, finEnvoi } from './inactivite';

export class ErreurApi extends Error {
  constructor(public statut: number, message: string, public code?: string) {
    super(message);
  }
}

type FournisseurJeton = () => Promise<string | null>;
let fournirJeton: FournisseurJeton = async () => null;
let surNonAutorise: (code?: string) => void = () => undefined;

export function configurerApi(f: FournisseurJeton, nonAutorise: (code?: string) => void) {
  fournirJeton = f;
  surNonAutorise = nonAutorise;
}

// Idempotence des dépôts (C41) : clé de l'action en cours, posée par useAction juste avant l'appel.
let cleCourante: string | undefined;
export function poserCleIdempotence(cle: string | undefined) { cleCourante = cle; }
export function nouvelleCleIdempotence(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => o.toString(16).padStart(2, '0')).join('');
}

// v1.35 · E-170 : `automatique` = interrogation faite par l'écran sans la personne (cloche, suivi d'un import) :
// la base vérifie la session sans la prolonger (en-tête X-Phoenix-Activite: non).
export async function api<T = any>(methode: string, chemin: string, corps?: unknown, automatique = false): Promise<T> {
  // Lue avant toute attente : deux actions simultanées ne peuvent pas échanger leur clé
  const cle = methode === 'POST' && corps instanceof FormData ? cleCourante : undefined;
  cleCourante = undefined;
  const jeton = await fournirJeton();
  const enTetes: Record<string, string> = {};
  if (jeton) enTetes.Authorization = `Bearer ${jeton}`;
  if (cle) enTetes['Idempotency-Key'] = cle;
  if (automatique) enTetes['X-Phoenix-Activite'] = 'non';
  let body: BodyInit | undefined;
  if (corps instanceof FormData) body = corps;
  else if (corps !== undefined) {
    enTetes['Content-Type'] = 'application/json';
    body = JSON.stringify(corps);
  }
  let r: Response;
  // N59 : un envoi de fichier en cours suspend la déconnexion après inactivité
  const envoi = corps instanceof FormData;
  if (envoi) debutEnvoi();
  try {
    r = await fetch('/api' + chemin, { method: methode, headers: enTetes, body });
  } catch {
    throw new ErreurApi(0, 'Serveur injoignable : vérifiez votre connexion ou que l’API est démarrée.');
  } finally {
    if (envoi) finEnvoi();
  }
  const type = r.headers.get('content-type') ?? '';
  const donnees = type.includes('application/json') ? await r.json().catch(() => null) : await r.text();
  if (!r.ok) {
    if (r.status === 401) surNonAutorise((donnees as any)?.code);
    const message = (donnees && typeof donnees === 'object' && (donnees as any).message) || `Erreur ${r.status}`;
    throw new ErreurApi(r.status, message, (donnees as any)?.code);
  }
  return donnees as T;
}

export const lire = <T = any>(chemin: string) => api<T>('GET', chemin);
/** Lecture répétée par l'écran (cloche, suivi d'un traitement) : ne prolonge pas la session (E-170). */
export const lireAuto = <T = any>(chemin: string) => api<T>('GET', chemin, undefined, true);

/** Téléchargement : l'API contrôle les droits, l'antivirus, journalise, puis délivre un lien de 5 minutes. */
export async function telecharger(chemin: string, page?: number) {
  const lien = await api<{ url: string; nom: string }>('GET', chemin);
  const a = document.createElement('a');
  a.href = page ? `${lien.url}#page=${page}` : lien.url;
  a.rel = 'noopener';
  a.download = lien.nom ?? '';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return lien;
}

/** Contenu d'un fichier pour l'aperçu dans le portail : même lien que le téléchargement (droits, antivirus, journal), lu en octets. */
export async function lireOctets(chemin: string): Promise<{ nom: string; octets: ArrayBuffer }> {
  const lien = await api<{ url: string; nom: string }>('GET', chemin);
  let r: Response;
  try {
    r = await fetch(lien.url);
  } catch {
    throw new ErreurApi(0, 'Fichier injoignable : vérifiez votre connexion ou téléchargez-le.');
  }
  if (!r.ok) throw new ErreurApi(r.status, `Fichier indisponible (erreur ${r.status}) : redemandez l’aperçu.`);
  return { nom: lien.nom ?? '', octets: await r.arrayBuffer() };
}

/** Export CSV (texte) téléchargé avec le jeton. */
export async function exporter(chemin: string, nom: string) {
  const texte = await api<string>('GET', chemin);
  const url = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.click();
  URL.revokeObjectURL(url);
}

/** Export binaire (zip d'un package, US-27) : lu en Blob, jamais en texte, sinon l'archive est corrompue. */
export async function exporterBinaire(chemin: string, nom: string) {
  const jeton = await fournirJeton();
  let r: Response;
  try {
    r = await fetch('/api' + chemin, { headers: jeton ? { Authorization: `Bearer ${jeton}` } : {} });
  } catch {
    throw new ErreurApi(0, 'Serveur injoignable : vérifiez votre connexion ou que l’API est démarrée.');
  }
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    if (r.status === 401) surNonAutorise(d?.code);
    throw new ErreurApi(r.status, d?.message ?? `Erreur ${r.status}`, d?.code);
  }
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.click();
  URL.revokeObjectURL(url);
}

export function formulaire(champs: Record<string, unknown>, fichier?: File | null) {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) if (v !== undefined && v !== null && v !== '') f.append(k, String(v));
  if (fichier) f.append('fichier', fichier, fichier.name);
  return f;
}
