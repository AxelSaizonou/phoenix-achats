// Projet de démonstration complet CW500 (24/11) : refroidissement d'une raffinerie côtière, lot 5 (tour de
// refroidissement de 8 cellules, bassin de pompage, filtration), six packages menés à des étapes différentes.
//
// Inspiré de la STRUCTURE d'un dossier réel de Bômi (demande d'Axel du 24/11) : découpage du lot 5 en tour, bassin et
// filtration ; spécifications A (bases et normes), B (fonctionnel), C (instrumentation et sécurité), D (essais, O&M,
// repérage) ; notes de calcul, datasheets, checklists, plans d'inspection et d'essais, liste des soumissionnaires, P&ID,
// plan d'ensemble, HAZOP ; contraintes d'un site marin chaud et classé ATEX. ANONYMISÉ (décision d'Axel du 24/11) :
// client, EPC, site, fournisseurs, tags et montants sont inventés ; aucun texte, prix ni nom de fichier réel n'est repris.
// Les textes des PDF sont en anglais, comme les dossiers d'achat de Bômi, et en ASCII (police standard du PDF).

export const CW500 = {
  code: 'CW500',
  nom: 'Refroidissement de la raffinerie côtière de Marsa, lot 5 : tour, bassin et filtration',
  clientNom: 'Marsa Refining (fictif)',
  pm: 'Marie Jansen',
  equipe: [['Marc Gérin', 'ING'], ['Lucas Thiry', 'ING'], ['Nicolas Hermans', 'ING'], ['Aline Noël', 'PM'], ['Karim Haddad', 'SAV'], ['Sarah Kinet', 'SAV']],
  cal: { creation: [240, 236], dossier: [236, 226] },
};

const ATEX = 'II 3G Ex ec IIB T3';
const SITE = ['Site: Marsa coastal refinery (fictitious), EPC Valcor Engineering (fictitious)', 'Ambient up to 45 C, humidity > 90 %, high chloride exposure (marine, C5-M)', `Hazardous area: ATEX Zone 2, marking ${ATEX}`];
const COMMERCIAL = ['Delivery: DDP Marsa; EXW EU acceptable if duly justified', 'Currency EUR, validity 90 days, payment 30 % advance / 60 % on FAT / 10 % on delivery',
  'Warranty: 24 months after commissioning or 36 months after delivery', 'Offers through the Phoenix supplier portal only'];
const lettre = (lotCode, objet, perimetre, exigences) => ({
  titre: `Lettre RFQ ${objet} ${lotCode}`, nom: `RFQ-CW500-${lotCode}.pdf`,
  pages: [[`REQUEST FOR QUOTATION - LOT ${lotCode}`, 'Bômi Industrie, project CW500 (demonstration, fictitious data)', ...perimetre], [...SITE, ...exigences], COMMERCIAL],
});
const numeros = (prefixe, de, nb) => Array.from({ length: nb }, (_, i) => `${prefixe}-${String(de + i).padStart(3, '0')}`);

// Dossier du projet (avant les packages) : ce que l'EPC, le client et Bômi ont écrit
export const DOSSIER = [
  ['SPEC', 'A1 - Bases de conception du lot 5', 'EPC', 'TECH-SPEC-A1 Design basis: 8-cell induced draft cooling tower, pumping basin, side-stream filtration'],
  ['SPEC', 'A2 - Codes et normes applicables', 'EPC', 'TECH-SPEC-A2 Codes: IEC 60079, IEC 60204, ISO 12944 (C5-M), ISO 1940, ISO 3746, EN ISO 12100'],
  ['SPEC', 'A4 - Compatibilité des matériaux et corrosion', 'EPC', 'TECH-SPEC-A4 Materials: SS 316L, duplex for wetted parts, A4-80 fasteners, C5-M >= 200 um'],
  ['SPEC', 'B1 - Spécification fonctionnelle de la tour', 'INTERNE', 'TECH-SPEC-B1 Cooling tower: 8 cells, 1 axial fan per cell, gearbox drive, VFD-ready motors'],
  ['SPEC', 'B2 - Spécification fonctionnelle du pompage', 'INTERNE', 'TECH-SPEC-B2 Pumping basin: 3 x 50 % circulating pumps, 2 duty + 1 standby'],
  ['SPEC', 'B5 - Limites de bruit et de vibrations', 'EPC', 'TECH-SPEC-B5 Noise < 85 dB(A) at 1 m; vibration alarm and trip on every fan'],
  ['SPEC', 'C5 - Logique d’alarmes et de sécurité', 'EPC', 'TECH-SPEC-C5 Alarm and trip logic, fail-safe emergency stop, cause and effect'],
  ['SPEC', 'D1 - Procédure d’essais en usine (FAT)', 'INTERNE', 'TECH-SPEC-D1 FAT procedure: witness points, balancing, noise, run test'],
  ['SPEC', 'D5 - Repérage et traçabilité P&ID', 'CLIENT', 'TECH-SPEC-D5 Tagging: 51CT- tower, 51CW- cooling water; client tags MRS-CT5-'],
  ['CALC', 'Note de calcul - puissance des ventilateurs', 'INTERNE', 'Fan power: 420 000 m3/h at 160 Pa, absorbed power about 48 kW, motor 55 kW'],
  ['CALC', 'Note de calcul - tour de refroidissement (8 cellules)', 'INTERNE', 'Cooling duty and approach, 8 cells, design wet bulb 30 C'],
  ['CALC', 'Note de calcul - pompes centrifuges du bassin', 'INTERNE', 'Circulating pumps: 2 600 m3/h at 4.5 bar, NPSH margin, motor 160 kW'],
  ['LST', 'Liste des équipements du lot 5', 'INTERNE', 'Equipment list: fans, motors, gearboxes, pumps, filter, instruments, valves'],
  ['LST', 'Liste des alarmes et déclenchements', 'EPC', 'Alarm and trip summary: vibration, oil level, motor temperature, basin level'],
  ['PID', 'P&ID de la tour et du bassin', 'EPC', 'P&ID cooling tower and pumping basin, sheet 1 of 2'],
  ['GA', 'Plan d’ensemble de la tour (8 cellules)', 'INTERNE', 'General arrangement, 8 cells, fan deck, access ladders'],
  ['HAZ', 'HAZOP de la tour de refroidissement', 'EPC', 'HAZOP worksheet, nodes 1 to 6', 'RESTRICTED'],
  ['SAL', 'Conditions vendues au client (proposition technique)', 'INTERNE', 'Sold conditions: guaranteed duty, noise, availability, spares'],
];
// Un document SECRET, déposé par un ING habilité : un PM (plafond CONFIDENTIAL) ne le voit pas et les compteurs non plus (N42)
export const SECRET = ['SPEC', 'Plan de sûreté du site (accès et zones protégées)', 'CLIENT', 'Site security plan: restricted access zones (fictitious)'];

const ventilateurs = numeros('51CT-FAN', 1, 8);
const moteursVentilateurs = numeros('51CT-MOT', 1, 8);
const moteursPompes = numeros('51CW-MOT', 101, 3);
const reducteurs = numeros('51CT-GBX', 1, 8);
const pompes = numeros('51CW-PMP', 101, 3);
const capteurs = numeros('51CT-VT', 1, 8);
const pressions = numeros('51CW-PT', 101, 3);
const vannes = numeros('51CW-FV', 101, 2);

/** Les six packages, du plus avancé au moins avancé. `ex` et `eur` viennent de demo-mot01.mjs. */
export function lotsCW500(ex, eur) {
  const fan = {
    type: 'FAN', nom: 'Ventilateurs axiaux de la tour (8 cellules)', budget: [950000, 1250000], incoterm: 'DDP Marsa', prefixeOffre: 'Offer_FAN-01',
    composants: ventilateurs.map((tag, i) => ({ tag, designation: `Ventilateur axial à tirage induit, cellule ${i + 1}`, type: 'VENTILATEUR',
      alias: `MRS-CT5-F0${i + 1}`,
      exigences: [ex('ATEX', 'EGAL', ATEX, true), ex('SYSTEME_PEINTURE', 'EGAL', 'C5-M', true), ex('NIVEAU_SONORE', 'MAX', 85, true),
        ex('DEBIT', 'MIN', 420000), ex('PUISSANCE_NOMINALE', 'MAX', 55), ex('VITESSE', 'MAX', 160)] })),
    ds: { titre: 'Datasheet ventilateurs FAN-01', nom: 'DEMO-CW500-DS-FAN-001_Datasheet_ventilateurs.xlsx', texte: 'Datasheet ventilateurs CW500 (fictive)' },
    lettre: lettre('FAN-01', 'ventilateurs', ['Scope: 8 x axial induced draft fan, 1 per cooling tower cell (51CT-FAN-001 to 008)',
      'Accessories: mounting base, ATEX cable glands, blade guards (EN ISO 12100), A4-80 bolts, anti-vibration mounts',
      'Tag plate SS 316L, laser engraved, with ATEX marking; housing colour RAL 5012'],
    ['Airflow >= 420 000 m3/h per fan, absorbed power <= 55 kW, speed <= 160 rpm', 'Noise < 85 dB(A) at 1 m (ISO 3746); balancing ISO 1940 G6.3',
      'Paint C5-M, >= 200 um DFT, epoxy primer + polyurethane topcoat', 'Documents with offer: filled datasheet, GA drawing, ITP, compliance matrix, CE declaration']),
    pieces: [
      { titre: 'Plan d’inspection et d’essais - ventilateurs', famille: 'ITP', nom: 'ITP-CW500-FAN-01.xlsx' },
      { titre: 'Checklist de la datasheet ventilateurs', famille: 'CKL', nom: 'CKL-CW500-FAN-01.xlsx' },
      { titre: 'Liste des soumissionnaires et budget - FAN-01', famille: 'BID', nom: 'BID-CW500-FAN-01.xlsx' },
    ],
    annonce: 'Merci de joindre la datasheet remplie, la matrice de conformité et le plan d’ensemble. Livraison DDP Marsa ; EXW UE accepté si justifié.',
    criteres: [['Conformité technique (ATEX, C5-M)', 0.2], ['Performance aéraulique', 0.15], ['Bruit (< 85 dB(A) à 1 m)', 0.1], ['Prix (total normalisé)', 0.2],
      ['Coût de l’énergie sur 15 ans', 0.1], ['Références en milieu marin', 0.1], ['Délai de livraison', 0.15]],
    postures: {
      A: { base: 1184000, complement: 0, delai: 22, notes: [5, 4, 5, 2, 4, 5, 3], posture: 'Fully compliant, highest price' },
      B: { base: 1012000, complement: 46000, delai: 26, notes: [2, 3, 1, 4, 3, 2, 2], posture: 'Paint C4 instead of C5-M, 88 dB(A) at 1 m' },
      C: { base: 968000, complement: 18000, delai: 20, notes: [4, 5, 4, 5, 5, 4, 5], notesFinales: [5, 5, 5, 5, 5, 4, 5], // finale : 84 dB(A)
        posture: 'Compliant except noise 86 dB(A); low-noise blades as option' },
    },
    questionB: 'Notre système de peinture standard est C4 (ISO 12944). Le C5-M est-il impératif pour les pales et le moyeu ? Option chiffrée séparément.',
    offert: (l, c, finale) => ({
      SYSTEME_PEINTURE: l === 'B' ? { valeur_texte: 'C4' } : undefined,
      NIVEAU_SONORE: l === 'B' ? { valeur_num: 88 } : l === 'C' ? { valeur_num: finale ? 84 : 86 } : undefined,
    })[c.caracteristique],
    complement: { B: 'mise à niveau peinture C5-M et silencieux', C: 'essai de bruit témoin en usine' },
    preselection: ['Meilleur score (4,60) et seul délai dans les 20 semaines', 'D’accord ; obtenir la garantie de 84 dB(A) avec les pales faible bruit',
      'Nous garantissons 84 dB(A) à 1 m avec nos pales faible bruit ; version finale à suivre.'],
    option: { montant: 24000, libelle: 'option pales faible bruit', ligne: 'Includes low-noise blades: 84 dB(A) at 1 m guaranteed' },
    attribution: 'Version finale conforme (84 dB(A) garantis, C5-M, ATEX zone 2) ; 192 000 € de moins que l’offre conforme suivante',
    commande: (num, total) => [['PURCHASE ORDER', num, 'Lot FAN-01: 8 axial fans with accessories and low-noise blades', `EUR ${eur(total)} DDP Marsa`,
      'Payment 30/60/10; warranty 24 months after commissioning']],
    finaux: [
      { reference: 'FOU-CW500-OM-FAN', titre: 'Manuel O&M des ventilateurs axiaux', famille: 'OM', nom: 'OM_ventilateurs_CW500.pdf',
        pages: [['Operation and maintenance manual', 'Axial fans 51CT-FAN-001 to 008', 'Blade pitch setting, balancing, inspection intervals']], tags: ventilateurs },
      { reference: 'FOU-CW500-PDR-FAN', titre: 'Pièces de rechange recommandées (2 ans) - ventilateurs', famille: 'PDR', nom: 'PDR_ventilateurs_CW500.pdf',
        pages: [['Recommended spare parts, 2 years of operation', '1 set of blades, 2 hub bolts kits, 8 anti-vibration mounts']], tags: ventilateurs },
      { reference: 'FOU-CW500-FAT-FAN', titre: 'Rapport d’essais en usine signé - ventilateurs', famille: 'ITP', nom: 'FAT_ventilateurs_CW500.pdf',
        pages: [['Factory acceptance test report, witnessed', 'Balancing G6.3 achieved, noise 83.5 dB(A) at 1 m']], tags: ventilateurs },
    ],
    serie: ['51CT-FAN-001', 'AR-AXF-2026-0417'],
  };

  const exMoteur = (kw, ip, poles) => [ex('PUISSANCE_NOMINALE', 'EGAL', kw), ex('CLASSE_RENDEMENT', 'EGAL', 'IE4', true), ex('ATEX', 'EGAL', ATEX, true),
    ex('INDICE_PROTECTION', 'EGAL', ip, true), ex('SYSTEME_PEINTURE', 'EGAL', 'C5-M', true), ex('TENSION', 'EGAL', 400), ex('FREQUENCE', 'EGAL', 50),
    ex('NOMBRE_POLES', 'EGAL', poles), ex('CLASSE_ISOLATION', 'EGAL', 'F')];
  const mot = {
    type: 'MOT', nom: 'Moteurs des ventilateurs et des pompes', budget: [220000, 300000], incoterm: 'DDP Marsa', prefixeOffre: 'Offer_MOT-01',
    composants: [
      ...moteursVentilateurs.map((tag, i) => ({ tag, designation: `Moteur de ventilateur 55 kW, cellule ${i + 1}`, type: 'MOTEUR', exigences: exMoteur(55, 'IP56', 6) })),
      ...moteursPompes.map((tag, i) => ({ tag, designation: `Moteur de pompe de circulation 160 kW, pompe ${i + 1}`, type: 'MOTEUR', exigences: exMoteur(160, 'IP55', 4) })),
    ],
    ds: { titre: 'Datasheet moteurs MOT-01', nom: 'DEMO-CW500-DS-MOT-001_Datasheet_moteurs.xlsx', texte: 'Datasheet moteurs CW500 (fictive)' },
    lettre: lettre('MOT-01', 'moteurs', ['Scope: 8 x fan motor 55 kW 6 poles (51CT-MOT-001 to 008), 3 x pump motor 160 kW 4 poles (51CW-MOT-101 to 103)',
      'Converter-fed duty: insulated bearing, shaft grounding'],
    ['Efficiency IE4, insulation class F, 400 V 50 Hz', 'Protection IP56 for fan motors (wet fan deck), IP55 for pump motors', 'Paint C5-M']),
    pieces: [
      { titre: 'Plan d’inspection et d’essais - moteurs', famille: 'ITP', nom: 'ITP-CW500-MOT-01.xlsx' },
      { titre: 'Liste des soumissionnaires et budget - MOT-01', famille: 'BID', nom: 'BID-CW500-MOT-01.xlsx' },
    ],
    annonce: 'Merci de joindre la datasheet remplie et les rapports d’essais de type disponibles. Livraison DDP Marsa.',
    criteres: [['Conformité technique à la RFQ', 0.15], ['Adaptation au service (variateur, zone 2)', 0.2], ['Références sur des installations comparables', 0.1],
      ['Prix (total normalisé)', 0.15], ['Coût de l’énergie sur 10 ans', 0.2], ['Rebobinage, pièces et service local', 0.05], ['Délai de livraison', 0.15]],
    postures: {
      A: { base: 268000, complement: 0, delai: 18, notes: [5, 5, 4, 3, 5, 5, 3], posture: 'Fully compliant, highest price' },
      B: { base: 231000, complement: 19500, delai: 22, notes: [2, 3, 3, 4, 3, 3, 2], posture: 'Fan motors IP55 / C4 instead of IP56 / C5-M' },
      C: { base: 238000, complement: 6800, delai: 14, notes: [4, 5, 5, 5, 4, 4, 5], posture: 'IE3 on pump motors, IE4 as option' },
    },
    questionB: 'Nos moteurs de ventilateur standard sont IP55 avec peinture C4. L’IP56 est-il exigé par la spécification A4 ?',
    offert: (l, c, finale) => ({
      INDICE_PROTECTION: l === 'B' ? { valeur_texte: 'IP55' } : undefined,
      SYSTEME_PEINTURE: l === 'B' ? { valeur_texte: 'C4' } : undefined,
      CLASSE_RENDEMENT: l === 'C' && c.tag.startsWith('51CW-MOT') && !finale ? { valeur_texte: 'IE3' } : undefined,
    })[c.caracteristique],
    complement: { B: 'mise à niveau IP56 et C5-M', C: 'essai de type témoin' },
    preselection: ['Meilleur score et délai le plus court (14 semaines)', 'D’accord ; demander l’IE4 sur les moteurs de pompe',
      'Nous proposons l’IE4 sur les trois moteurs de pompe ; version finale à suivre.'],
    option: { montant: 9600, libelle: 'option IE4 sur les moteurs de pompe', ligne: 'Includes IE4 on pump motors 51CW-MOT-101 to 103' },
    attribution: 'Version finale conforme, IE4 sur les 11 moteurs : environ 38 MWh économisés par an (3 x 160 kW, +1 point de rendement, 8 000 h)',
    commande: (num, total) => [['PURCHASE ORDER', num, 'Lot MOT-01: 11 motors', `EUR ${eur(total)} DDP Marsa`]],
    finaux: [], serie: [moteursPompes[0], 'VD-160-2026-0088'],
  };

  const gbx = {
    type: 'GBX', nom: 'Réducteurs des ventilateurs', budget: [300000, 380000], incoterm: 'DDP Marsa', prefixeOffre: 'Offer_GBX-01',
    composants: reducteurs.map((tag, i) => ({ tag, designation: `Réducteur à angle droit, cellule ${i + 1}`, type: 'REDUCTEUR',
      exigences: [ex('PUISSANCE_NOMINALE', 'MIN', 55), ex('VITESSE', 'EGAL', 148), ex('SYSTEME_PEINTURE', 'EGAL', 'C5-M', true), ex('MASSE', 'MAX', 1900)] })),
    ds: { titre: 'Datasheet réducteurs GBX-01', nom: 'DEMO-CW500-DS-GBX-001_Datasheet_reducteurs.xlsx', texte: 'Datasheet réducteurs CW500 (fictive)' },
    lettre: lettre('GBX-01', 'réducteurs', ['Scope: 8 x right-angle gearbox for cooling tower fans (51CT-GBX-001 to 008)',
      'Interface with fan shaft and coupling: see interface note (fan supplier selected)'],
    ['Rated power >= 55 kW, output speed 148 rpm, AGMA service factor >= 2.0', 'Mass <= 1 900 kg (fan deck load)', 'Paint C5-M, oil level and vibration monitoring']),
    pieces: [
      { titre: 'Note d’interface ventilateur et réducteur (arbre, accouplement)', famille: 'SPEC', nom: 'INT-CW500-FAN-GBX.pdf',
        pages: [['Interface note fan / gearbox', 'Fan shaft diameter, coupling type and alignment confirmed by the fan supplier']] },
      { titre: 'Plan d’inspection et d’essais - réducteurs', famille: 'ITP', nom: 'ITP-CW500-GBX-01.xlsx' },
    ],
    annonce: 'Merci de joindre la datasheet remplie et la note d’interface signée. Livraison DDP Marsa.',
    criteres: [['Conformité technique', 0.2], ['Facteur de service (AGMA >= 2,0)', 0.15], ['Interface avec le ventilateur', 0.15], ['Prix (total normalisé)', 0.2],
      ['Maintenance et vidange', 0.1], ['Références en tour de refroidissement', 0.05], ['Délai de livraison', 0.15]],
    postures: {
      A: { base: 352000, complement: 0, delai: 24, notes: [5, 5, 3, 3, 4, 5, 3], posture: 'Fully compliant, highest price' },
      B: { base: 318000, complement: 27000, delai: 28, notes: [2, 3, 2, 4, 3, 2, 2], posture: 'Paint C4, mass 2 050 kg' },
      C: { base: 329000, complement: 8000, delai: 20, notes: [4, 4, 5, 4, 4, 4, 5], posture: 'Same supplier as fans; output speed 150 rpm, ratio to adjust' },
    },
    questionB: 'Notre réducteur standard pèse 2 050 kg avec peinture C4. La limite de 1 900 kg est-elle impérative ?',
    offert: (l, c) => ({
      SYSTEME_PEINTURE: l === 'B' ? { valeur_texte: 'C4' } : undefined,
      MASSE: l === 'B' ? { valeur_num: 2050 } : undefined,
      VITESSE: l === 'C' ? { valeur_num: 150 } : undefined,
    })[c.caracteristique],
    complement: { B: 'mise à niveau peinture C5-M', C: 'essai de charge témoin' },
    preselection: ['Meilleur score ; interface simplifiée avec le ventilateur du même fournisseur', 'D’accord ; faire ajuster le rapport pour 148 tr/min',
      'Nous ajustons le rapport de réduction pour 148 tr/min ; version finale en préparation.'],
    option: { montant: 0, libelle: 'rapport ajusté', ligne: 'Gear ratio adjusted for 148 rpm' },
    attribution: '', commande: () => [], finaux: [], serie: [reducteurs[0], ''],
  };

  const pmp = {
    type: 'PMP', nom: 'Pompes de circulation et filtration', budget: [400000, 500000], incoterm: 'DDP Marsa', prefixeOffre: 'Offer_PMP-01',
    composants: [
      ...pompes.map((tag, i) => ({ tag, designation: `Pompe de circulation centrifuge, ${i < 2 ? 'service' : 'secours'} ${i + 1}`, type: 'POMPE',
        exigences: [ex('DEBIT', 'MIN', 2600), ex('PRESSION', 'MIN', 4.5), ex('PUISSANCE_NOMINALE', 'MAX', 160), ex('ATEX', 'EGAL', ATEX, true)] })),
      { tag: '51CW-FLT-101', designation: 'Filtre de dérivation (5 % du débit)', type: 'FILTRE', exigences: [ex('DEBIT', 'MIN', 400), ex('PRESSION', 'MIN', 10)] },
    ],
    ds: { titre: 'Datasheet pompes PMP-01', nom: 'DEMO-CW500-DS-PMP-001_Datasheet_pompes.xlsx', texte: 'Datasheet pompes CW500 (fictive)' },
    lettre: lettre('PMP-01', 'pompes', ['Scope: 3 x circulating pump 50 % (2 duty + 1 standby, 51CW-PMP-101 to 103), 1 x side-stream filter (51CW-FLT-101)',
      'Motors supplied under lot MOT-01'],
    ['Flow >= 2 600 m3/h at 4.5 bar, absorbed power <= 160 kW', 'Wetted parts suited to brackish water (duplex or equivalent)', 'Filter 400 m3/h, design pressure 10 bar']),
    pieces: [
      { titre: 'Checklist de la datasheet pompes', famille: 'CKL', nom: 'CKL-CW500-PMP-01.xlsx' },
      { titre: 'Plan d’inspection et d’essais - pompes', famille: 'ITP', nom: 'ITP-CW500-PMP-01.xlsx' },
    ],
    annonce: 'Merci de joindre la courbe de performance et la datasheet remplie. Livraison DDP Marsa.',
    criteres: [['Conformité technique', 0.2], ['Rendement au point de fonctionnement', 0.2], ['NPSH et marge de cavitation', 0.1], ['Prix (total normalisé)', 0.2],
      ['Pièces et service local', 0.05], ['Matériaux (eau saumâtre)', 0.1], ['Délai de livraison', 0.15]],
    postures: {
      A: { base: 455000, complement: 0, delai: 26, notes: [5, 4, 5, 3, 4, 5, 3], posture: 'Fully compliant, highest price' },
      B: { base: 398000, complement: 31000, delai: 30, notes: [3, 3, 2, 4, 3, 2, 2], posture: 'Flow 2 450 m3/h, bronze impellers' },
      C: { base: 412000, complement: 12000, delai: 22, notes: [4, 5, 4, 5, 4, 4, 4], posture: 'Compliant, duplex impellers' },
    },
    questionB: 'Notre pompe standard donne 2 450 m3/h au point demandé. Une pompe plus grande est chiffrable : faut-il la proposer ?',
    offert: (l, c) => (c.caracteristique === 'DEBIT' && l === 'B' && c.tag.startsWith('51CW-PMP') ? { valeur_num: 2450, ...(c.unite_exigee ? { unite: c.unite_exigee } : {}) } : undefined),
    complement: { B: 'roues en duplex au lieu du bronze', C: 'essai de performance témoin' },
    preselection: ['', '', ''], option: { montant: 0, libelle: '', ligne: '' }, attribution: '', commande: () => [], finaux: [], serie: [pompes[0], ''],
  };

  const inst = {
    type: 'INST', nom: 'Instrumentation de terrain (vibrations, pression, niveau)', budget: [60000, 90000], incoterm: 'DDP Marsa',
    composants: [
      ...capteurs.map((tag, i) => ({ tag, designation: `Capteur de vibrations du ventilateur, cellule ${i + 1}`, type: 'CAPTEUR_VIBRATION',
        exigences: [ex('ATEX', 'EGAL', ATEX, true), ex('INDICE_PROTECTION', 'EGAL', 'IP66', true), ex('TEMPERATURE_AMBIANTE_MAX', 'MIN', 55)] })),
      ...pressions.map((tag, i) => ({ tag, designation: `Transmetteur de pression au refoulement, pompe ${i + 1}`, type: 'INSTRUMENT',
        exigences: [ex('ATEX', 'EGAL', ATEX, true), ex('INDICE_PROTECTION', 'EGAL', 'IP66', true), ex('TEMPERATURE_AMBIANTE_MAX', 'MIN', 55)] })),
      { tag: '51CW-LT-101', designation: 'Transmetteur de niveau du bassin (radar)', type: 'INSTRUMENT',
        exigences: [ex('ATEX', 'EGAL', ATEX, true), ex('INDICE_PROTECTION', 'EGAL', 'IP66', true), ex('TEMPERATURE_AMBIANTE_MAX', 'MIN', 55)] },
    ],
    ds: { titre: 'Datasheet instruments INST-01', nom: 'DEMO-CW500-DS-INST-001_Datasheet_instruments.xlsx', texte: 'Datasheet instruments CW500 (fictive)' },
    lettre: lettre('INST-01', 'instruments', ['Scope: 8 x fan vibration transmitter, 3 x pressure transmitter, 1 x radar level transmitter', '4-20 mA HART, signals per I/O list'],
      ['IP66, ambient up to 55 C under sun', 'Vibration alarm and trip as per alarm and trip summary']),
    pieces: [{ titre: 'Plan d’inspection et d’essais - instruments', famille: 'ITP', nom: 'ITP-CW500-INST-01.xlsx' }],
    annonce: 'Merci de joindre les certificats ATEX et la datasheet remplie. Livraison DDP Marsa.',
    criteres: [['Conformité technique', 0.25], ['Certificats ATEX et SIL', 0.15], ['Prix (total normalisé)', 0.25], ['Intégration au système de contrôle', 0.15], ['Délai de livraison', 0.2]],
  };

  const vlv = {
    type: 'VLV', nom: 'Vannes de régulation du circuit', budget: [70000, 110000], incoterm: 'DDP Marsa',
    composants: vannes.map((tag, i) => ({ tag, designation: `Vanne de régulation de débit, ligne ${i + 1}`, type: 'VANNE',
      exigences: [ex('ATEX', 'EGAL', ATEX, true), ex('DEBIT', 'MIN', 1300), ex('PRESSION', 'MIN', 10)] })),
    ds: { titre: 'Datasheet vannes VLV-01', nom: 'DEMO-CW500-DS-VLV-001_Datasheet_vannes.xlsx', texte: 'Datasheet vannes CW500 (fictive)' },
    lettre: lettre('VLV-01', 'vannes', ['Scope: 2 x flow control valve with actuator (51CW-FV-101, 102)'], ['Cv per calculation note, fail-safe position on air failure']),
    pieces: [],
    criteres: [['Conformité technique', 0.3], ['Prix (total normalisé)', 0.3], ['Délai de livraison', 0.2], ['Service local', 0.2]],
  };

  // Étape et calendrier de chaque package (jours avant aujourd'hui) ; avancement attendu du projet :
  // (100 + 90 + 70 + 60 + 40 + 20) / 6 = 63 %
  return [
    { L: fan, etape: 'commandee', fournisseurs: { A: 'Boreal Aero', B: 'Skyfan Axial', C: 'Atlas Rotors' },
      cal: { package: [226, 222], documents: [222, 205], publication: [204, 203], offres: [203, 182], analyse: [180, 170], preselection: [169, 158],
        attribution: [157, 150], commande: [149, 148], finaux: [147, 20] } },
    { L: mot, etape: 'attribuee', fournisseurs: { A: 'Nordwind Moteurs', B: 'Elmotec Industrie', C: 'Voltara Drives' },
      cal: { package: [200, 198], documents: [198, 180], publication: [178, 177], offres: [177, 156], analyse: [154, 140], preselection: [139, 20], attribution: [12, 5] } },
    { L: gbx, etape: 'negociation', fournisseurs: { A: 'Gearwell Transmissions', B: 'Elmotec Industrie', C: 'Atlas Rotors' },
      cal: { package: [150, 148], documents: [148, 120], publication: [118, 117], offres: [117, 95], analyse: [93, 80], preselection: [78, 6] } },
    { L: pmp, etape: 'analyse', fournisseurs: { A: 'Elmotec Industrie', B: 'Atlas Rotors', C: 'Kestrel Pompes' },
      cal: { package: [130, 128], documents: [128, 100], publication: [98, 97], offres: [97, 70], analyse: [68, 2] } },
    { L: inst, etape: 'publiee', fournisseurs: { A: 'Fjord Instruments', B: 'Lumen Mesure', C: 'Elmotec Industrie' },
      cal: { package: [90, 88], documents: [88, 22], publication: [20, 19] } },
    { L: vlv, etape: 'brouillon', fournisseurs: { A: 'Corvane Valves', B: 'Kestrel Pompes', C: 'Atlas Rotors' },
      cal: { package: [60, 58], documents: [58, 3] } },
  ];
}
