// Compte à rebours jusqu'à la date limite d'une consultation (lot C, amélioration 13 du 20/11). Logique sans écran,
// testée par tests/logique.unit.test.mjs. La date limite reste celle de la base ; l'heure du poste ne sert qu'à l'affichage.

export interface TempsRestant { passe: boolean; urgent: boolean; jours: number; heures: number; minutes: number; texte: string }

/** Temps restant avant `limite` ; « urgent » dans les 48 dernières heures. Arrondi à la minute inférieure. */
export function tempsRestant(limite: string | Date, maintenant: Date = new Date()): TempsRestant {
  const ms = new Date(limite).getTime() - maintenant.getTime();
  if (!(ms > 0)) return { passe: true, urgent: false, jours: 0, heures: 0, minutes: 0, texte: 'Date limite passée' };
  const min = Math.floor(ms / 60000);
  const jours = Math.floor(min / 1440); const heures = Math.floor((min % 1440) / 60); const minutes = min % 60;
  const morceaux = jours ? [`${jours} j`, `${heures} h`] : heures ? [`${heures} h`, `${minutes} min`] : [`${minutes} min`];
  return { passe: false, urgent: ms <= 48 * 3600e3, jours, heures, minutes, texte: `Il reste ${morceaux.join(' ')}` };
}

/** Taille lisible d'un fichier (accusé de dépôt). */
export function taille(octets: number | string | null | undefined): string {
  const n = Number(octets ?? 0);
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} Mo`;
}
