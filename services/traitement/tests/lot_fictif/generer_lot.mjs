// Lot de test fictif de l'extraction (TACHES C28, décision E-126) : 6 offres PDF inventées et les valeurs attendues.
// Aucune donnée réelle : fournisseurs, références, montants et délais sont fictifs. Chaque offre éprouve un cas réaliste.
// Régénérer : node services/traitement/tests/lot_fictif/generer_lot.mjs   (depuis la racine du dépôt)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdf } from '../../../../backend/test/outils.mjs';

const ici = dirname(fileURLToPath(import.meta.url));
const LOT = [
  {
    fichier: 'offre_1_anglais_propre.pdf', cas: 'Offre propre en anglais, une page',
    pages: [['Nordwind Moteurs GmbH', 'OFFER No. NM-2026-0117', 'Date: 2026-10-12', 'Total price: EUR 88 400,00', 'Delivery terms: DDP Antwerpen', 'Lead time: 22 weeks ARO']],
    attendu: { FOURNISSEUR: 'Nordwind Moteurs GmbH', REFERENCE: 'NM-2026-0117', DATE_OFFRE: '2026-10-12', PRIX_TOTAL: '88 400,00', DEVISE: 'EUR', INCOTERM: 'DDP Antwerpen', DELAI: '22 weeks ARO' },
  },
  {
    fichier: 'offre_2_francais.pdf', cas: 'Offre en français (le symbole € ne passe pas par ce générateur latin-1 : devise écrite EUR)',
    pages: [['Elmotec Industrie SA', 'Offre n° EI-26-044', 'Date : 14/10/2026', 'Montant total : 84 800,00 EUR', 'Conditions : DAP Anvers', 'Délai de livraison : 26 semaines']],
    attendu: { FOURNISSEUR: 'Elmotec Industrie SA', REFERENCE: 'EI-26-044', DATE_OFFRE: '14/10/2026', PRIX_TOTAL: '84 800,00', DEVISE: 'EUR', INCOTERM: 'DAP Anvers', DELAI: '26 semaines' },
  },
  {
    fichier: 'offre_3_prix_page_2.pdf', cas: 'En-tête en page 1, total en page 2 (format anglo-saxon)',
    pages: [
      ['Voltara Drives Ltd', 'QUOTATION No. VD/2026/031', 'Dated: 09/10/2026', 'Scope: 3 pump motors 45 kW, 3 agitator motors 22 kW', 'Incoterm: FCA Hamburg'],
      ['Commercial summary', 'Grand total EUR 73,800.00', 'Lead time: 15 weeks'],
    ],
    attendu: { FOURNISSEUR: 'Voltara Drives Ltd', REFERENCE: 'VD/2026/031', DATE_OFFRE: '09/10/2026', PRIX_TOTAL: '73,800.00', DEVISE: 'EUR', INCOTERM: 'FCA Hamburg', DELAI: '15 weeks' },
  },
  {
    fichier: 'offre_4_format_europeen.pdf', cas: 'Montant 91.900,00 suivi de la devise ; forme juridique non reconnue (Ltda) ; délai en fourchette',
    pages: [['Atlas Rotors Ltda', 'Proposal ref. AR-PR-2026-12', 'Date: 2026-10-20', 'Total: 91.900,00 EUR', 'Delivery terms: CIP Rotterdam', 'Delivery period: 6-8 weeks ARO']],
    attendu: { FOURNISSEUR: 'Atlas Rotors Ltda', REFERENCE: 'AR-PR-2026-12', DATE_OFFRE: '2026-10-20', PRIX_TOTAL: '91.900,00', DEVISE: 'EUR', INCOTERM: 'CIP Rotterdam', DELAI: '6-8 weeks ARO' },
  },
  {
    fichier: 'offre_5_piege_total.pdf', cas: 'Un « total » de poids avant le prix ; date écrite en toutes lettres',
    pages: [['Kestrel Pompes SAS', 'Devis n° KP-2026-0503', 'Le 15 octobre 2026', 'Total weight: 1 250 kg', 'Total price: EUR 69 900,00', 'Incoterm : EXW Lyon', 'Délai : 12 semaines']],
    attendu: { FOURNISSEUR: 'Kestrel Pompes SAS', REFERENCE: 'KP-2026-0503', DATE_OFFRE: '15 octobre 2026', PRIX_TOTAL: '69 900,00', DEVISE: 'EUR', INCOTERM: 'EXW Lyon', DELAI: '12 semaines' },
  },
  {
    fichier: 'offre_6_sans_texte.pdf', cas: 'PDF sans couche texte (comme un scan) : rien ne doit être inventé',
    pages: [[]],
    attendu: { FOURNISSEUR: null, REFERENCE: null, DATE_OFFRE: null, PRIX_TOTAL: null, DEVISE: null, INCOTERM: null, DELAI: null },
  },
];

for (const o of LOT) writeFileSync(join(ici, o.fichier), pdf(o.pages));
writeFileSync(join(ici, 'attendu.json'), JSON.stringify(LOT.map(({ fichier, cas, attendu }) => ({ fichier, cas, attendu })), null, 2) + '\n');
console.log(`${LOT.length} offres fictives écrites dans ${ici}`);
