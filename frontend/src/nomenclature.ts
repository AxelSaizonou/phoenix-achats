/**
 * Aide à la saisie de la nomenclature (E-66, US-28, TACHES C10).
 *
 * Décode un tag selon les conventions relevées dans l'inventaire AS-IS
 * (PHOENIX_Conventions_tags_equipements_instruments_AS_IS, 26/09/2026) et explique chaque partie.
 * C'est une aide : la base reste seule juge de l'unicité (forme normalisée, R-DEV-15), et une
 * écriture non reconnue reste acceptée (les tags existants ne sont jamais renommés, E-98).
 */

export interface Partie { segment: string; sens: string }
export interface Lecture {
  convention: string | null;   // nom de la convention reconnue, ou null
  parties: Partie[];
  avertissements: string[];
  format: string;              // format attendu de la convention reconnue, ou des formats connus
}

/** Segments observés dans l'AS-IS (partie 3 de l'inventaire), complétés des fonctions ISA usuelles. */
const SEGMENTS: Record<string, string> = {
  PMP: 'pompe ou sous-système de pompage',
  CWS: "système d'eau de refroidissement (Cooling Water System)",
  FLT: 'filtration',
  MTR: 'moteur', M: 'moteur',
  FAN: 'ventilateur', FN: 'ventilateur',
  TE: 'élément de température', TT: 'transmetteur de température',
  PT: 'transmetteur de pression', PDT: 'transmetteur de pression différentielle', DP: 'pression différentielle',
  LT: 'transmetteur de niveau', LS: 'interrupteur de niveau', LSL: 'interrupteur de niveau bas', LG: 'indicateur de niveau',
  LIC: 'régulateur-indicateur de niveau', PSV: 'soupape de sûreté', P: 'pompe', CT: 'tour de refroidissement',
  FT: 'transmetteur de débit', FV: 'vanne de régulation de débit', XV: 'vanne tout ou rien', GB: 'réducteur',
};
const SOUS_SYSTEMES_EQUIPEMENT: Record<string, string[]> = { PMP: ['FAN'], FLT: ['FAN', 'MTR'] };

const sens = (s: string) => SEGMENTS[s] ?? 'code non répertorié dans l’inventaire AS-IS';

const CONVENTIONS: { nom: string; format: string; motif: RegExp; lire: (m: RegExpMatchArray) => Partie[] }[] = [
  {
    nom: 'Règle D5 et P&ID (client)',
    format: '<zone 2 chiffres><sous-système>-<fonction>-<numéro><repère>[-<sous-élément>] · ex. 42CWS-FAN-040A',
    motif: /^(\d{2})([A-Z]{3})-([A-Z]{1,4})-(\d{3,4})([A-Z]?)(?:-([A-Z]{2,4}\d?))?$/,
    lire: (m) => [
      { segment: m[1], sens: 'zone ou système de l’installation' },
      { segment: m[2], sens: sens(m[2]) },
      { segment: m[3], sens: sens(m[3]) },
      { segment: m[4], sens: 'numéro de boucle ou d’équipement' },
      ...(m[5] ? [{ segment: m[5], sens: 'cellule ou équipement redondant' }] : []),
      ...(m[6] ? [{ segment: m[6], sens: 'sous-élément du tag principal' }] : []),
    ],
  },
  {
    nom: 'ISA (Orvaine Industrie ou autre client)',
    format: '<fonction>-<numéro de boucle><repère> · ex. M-201A, LT-2101',
    motif: /^([A-Z]{1,4})-(\d{3,4})([A-Z]?)(?:\/([A-Z]))?$/,
    lire: (m) => [
      { segment: m[1], sens: sens(m[1]) },
      { segment: m[2], sens: m[2].length === 3 ? `unité ${m[2][0]}, équipement ${m[2].slice(1)}` : `unité ${m[2][0]}, boucle ${m[2].slice(1)}` },
      ...(m[3] ? [{ segment: m[3], sens: 'équipement redondant ou parallèle' }] : []),
      ...(m[4] ? [{ segment: m[4], sens: 'second équipement redondant' }] : []),
    ],
  },
];

export function lireTag(saisie: string): Lecture {
  const t = saisie.trim().toUpperCase().replace(/\s+/g, '');
  const formats = CONVENTIONS.map((c) => c.format).join(' ; ');
  if (!t) return { convention: null, parties: [], avertissements: [], format: formats };
  for (const c of CONVENTIONS) {
    const m = t.match(c.motif);
    if (!m) continue;
    const parties = c.lire(m);
    const avertissements: string[] = [];
    if (c.nom.startsWith('Règle D5') && SOUS_SYSTEMES_EQUIPEMENT[m[2]]?.includes(m[3])) {
      avertissements.push(`« ${m[2]} » (${sens(m[2])}) avec « ${m[3]} » (${sens(m[3])}) : combinaison incohérente selon la règle D5, à vérifier sur le P&ID.`);
    }
    for (const p of parties) if (p.sens === sens('§')) avertissements.push(`« ${p.segment} » : code absent de l’inventaire AS-IS.`);
    return { convention: c.nom, parties, avertissements, format: c.format };
  }
  return { convention: null, parties: [], avertissements: ['Aucune convention connue reconnue : le tag sera gardé tel quel.'], format: formats };
}
