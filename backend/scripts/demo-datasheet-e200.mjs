// v1.41 · E-172, usage 2 : datasheet PDF fictive de Bômi pour les ventilateurs de E200 (FAN-01), lue par l'IA en
// démonstration. Refaite le 16/12 en vraie fiche technique : cartouche, tableau par sections, notes, pied de page.
// Importé par demo-mot01.mjs. Lancé seul, écrit le PDF à déposer à la main sur une base migrée sans réinstallation :
//   node backend/scripts/demo-datasheet-e200.mjs   (depuis la racine du dépôt)
// Valeurs clés inchangées (débit, pression, vitesse, moteur, bruit, peinture, masse, livraison). La zone ATEX n'y figure
// pas : l'IA ne doit rien proposer pour elle (rien d'inventé). PDF écrit à la main (Helvetica, WinAnsi), sans dépendance.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CARTOUCHE = [
  ['Document', 'DEMO-E200-DS-FAN-001', 'Revision', '0'],
  ['Project', 'E200 · Drinking water station extension', 'Date', '25-11-2026'],
  ['Client', 'Port de Vellmar (fictitious)', 'Status', 'IFC'],
  ['Package', 'FAN-01 · Aeration tower fans', 'Prepared / checked', 'L. T. / M. G.'],
];

// [numéro, caractéristique, exigence, remarque] ; une ligne sans numéro est un titre de section
export const SPECIFICATION = [
  ['1. General'],
  ['1.1', 'Service', 'Aeration tower fans, drinking water station E200', ''],
  ['1.2', 'Tags', 'F-130A (cell A); cell B: client tag to come', 'Both fans identical'],
  ['1.3', 'Quantity', '2 (one per cell)', ''],
  ['1.4', 'Fan type', 'Axial, induced draft, vertical shaft', ''],
  ['1.5', 'Drive', 'Direct drive, motor on fan shaft', 'No gearbox, no belts'],
  ['1.6', 'Handled medium', 'Humid air, saturated, 5 to 35 °C', ''],
  ['1.7', 'Location', 'Outdoor, on tower deck', ''],
  ['2. Duty point'],
  ['2.1', 'Air flow', 'Minimum 42 000 m3/h per fan', 'At duty point'],
  ['2.2', 'Static pressure', '0.025 bar', 'At duty point'],
  ['2.3', 'Rotational speed', 'Maximum 1 480 rpm', ''],
  ['2.4', 'Air density', '1.18 kg/m3', 'For selection'],
  ['2.5', 'Control', 'Fixed speed, start/stop from control room', ''],
  ['3. Motor'],
  ['3.1', 'Rated motor power', '37 kW', ''],
  ['3.2', 'Power supply', '400 V, 50 Hz, 3 phases', 'TN-S network'],
  ['3.3', 'Efficiency class', 'IE3 or better', 'IEC 60034-30-1'],
  ['3.4', 'Degree of protection', 'IP55 minimum', 'IEC 60034-5'],
  ['3.5', 'Insulation class', 'F, temperature rise B', ''],
  ['3.6', 'Thermal protection', '3 PTC thermistors in winding', ''],
  ['4. Environment and finish'],
  ['4.1', 'Sound pressure level at 1 m', 'Maximum 82 dB(A)', 'Free field'],
  ['4.2', 'Coating system (ISO 12944)', 'C4', 'Durability H'],
  ['4.3', 'Colour', 'RAL 6011', ''],
  ['5. Mechanical'],
  ['5.1', 'Total mass of fan and motor', 'Maximum 1 250 kg', 'For structure check'],
  ['5.2', 'Impeller', 'Aluminium blades, pitch adjustable at standstill', ''],
  ['5.3', 'Balancing', 'ISO 21940-11, grade G 6.3', ''],
  ['5.4', 'Vibration', 'ISO 14694, category BV-3', ''],
  ['5.5', 'Bearing life', 'L10h of at least 50 000 h', ''],
  ['6. Tests, documents and delivery'],
  ['6.1', 'Performance', 'ISO 5801 test report or type test certificate', ''],
  ['6.2', 'Documents', 'See the RFQ letter', ''],
  ['6.3', 'Delivery', 'DDP Antwerpen', 'Incoterms 2020'],
];
const NOTES = [
  'Values are the minimum requirements of Bômi Industrie NV; the bidder confirms each value or states the deviation.',
  'Fictitious document, created for the demonstration of the Phoenix procurement application.',
];

// ------------------------------------------------------------------ PDF minimal : texte, traits, aplats
const largeurTexte = (s, taille) => s.length * taille * 0.5;
function couper(texte, taille, largeur) {
  const lignes = [''];
  for (const mot of texte.split(' ')) {
    const essai = lignes.at(-1) ? `${lignes.at(-1)} ${mot}` : mot;
    if (largeurTexte(essai, taille) > largeur && lignes.at(-1)) lignes.push(mot);
    else lignes[lignes.length - 1] = essai;
  }
  return lignes;
}
const echapper = (s) => {
  if ([...s].some((c) => c.charCodeAt(0) > 0xff)) throw new Error(`caractère hors WinAnsi : ${s}`);
  return s.replace(/[\\()]/g, (c) => '\\' + c);
};

function page() {
  const ops = [];
  return {
    ops,
    texte(x, y, s, taille = 8.5, gras = false) { ops.push(`BT /${gras ? 'F2' : 'F1'} ${taille} Tf ${x} ${y} Td (${echapper(s)}) Tj ET`); },
    trait(x1, y1, x2, y2, epaisseur = 0.5) { ops.push(`${epaisseur} w ${x1} ${y1} m ${x2} ${y2} l S`); },
    cadre(x, y, l, h) { ops.push(`0.5 w ${x} ${y} ${l} ${h} re S`); },
    aplat(x, y, l, h, gris) { ops.push(`${gris} g ${x} ${y} ${l} ${h} re f 0 g`); },
  };
}

function assembler(pages) {
  const objets = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`];
  const polices = 3 + pages.length * 2;
  pages.forEach((p, i) => {
    const flux = p.ops.join('\n');
    objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${polices} 0 R /F2 ${polices + 1} 0 R >> >> >>`);
    objets.push(`<< /Length ${Buffer.byteLength(flux, 'latin1')} >>\nstream\n${flux}\nendstream`);
  });
  objets.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objets.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  let sortie = '%PDF-1.4\n';
  const positions = [];
  objets.forEach((o, i) => {
    positions.push(Buffer.byteLength(sortie, 'latin1'));
    sortie += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(sortie, 'latin1');
  sortie += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` + positions.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('');
  sortie += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(sortie, 'latin1');
}

/** La datasheet FAN-01 en PDF (deux pages A4), toujours identique à l'octet près. */
export function datasheetFan01() {
  const G = 40, D = 555, COLS = [G, 72, 228, 420, D];
  const pages = [];
  let p, y;
  const nouvellePage = () => {
    p = page();
    pages.push(p);
    // En-tête : société, titre, cartouche
    p.aplat(G, 790, D - G, 22, 0.13);
    p.ops.push('1 g');
    p.texte(G + 8, 797, 'Bômi Industrie NV  ·  Projects & Engineering Department', 10, true);
    p.ops.push('0 g');
    p.texte(G, 772, 'TECHNICAL DATASHEET  ·  AERATION TOWER FANS', 13, true);
    y = 760;
    for (const [a, b, c, d] of CARTOUCHE) {
      p.cadre(G, y - 14, D - G, 14);
      p.texte(G + 4, y - 10, a, 7.5, true); p.texte(G + 80, y - 10, b, 8);
      p.texte(360, y - 10, c, 7.5, true); p.texte(450, y - 10, d, 8);
      y -= 14;
    }
    y -= 12;
    p.aplat(G, y - 15, D - G, 15, 0.82);
    ['No.', 'Parameter', 'Requirement', 'Remark / reference'].forEach((t, i) => p.texte(COLS[i] + 4, y - 11, t, 8, true));
    p.cadre(G, y - 15, D - G, 15);
    y -= 15;
  };
  nouvellePage();
  for (const ligne of SPECIFICATION) {
    if (ligne.length === 1) {
      if (y < 120) nouvellePage();
      p.aplat(G, y - 15, D - G, 15, 0.92);
      p.cadre(G, y - 15, D - G, 15);
      p.texte(G + 4, y - 11, ligne[0], 8.5, true);
      y -= 15;
      continue;
    }
    const cellules = ligne.map((t, i) => couper(t, 8.5, COLS[i + 1] - COLS[i] - 8));
    const h = Math.max(...cellules.map((c) => c.length)) * 10.5 + 5;
    if (y - h < 70) nouvellePage();
    cellules.forEach((c, i) => c.forEach((t, k) => p.texte(COLS[i] + 4, y - 11 - k * 10.5, t, 8.5, i === 2)));
    p.cadre(G, y - h, D - G, h);
    COLS.slice(1, -1).forEach((x) => p.trait(x, y, x, y - h));
    y -= h;
  }
  y -= 16;
  p.texte(G, y, 'Notes', 9, true);
  NOTES.forEach((n, i) => { y -= 12; p.texte(G, y, `${i + 1}. ${n}`, 7.5); });
  pages.forEach((q, i) => {
    q.trait(G, 50, D, 50, 0.4);
    q.texte(G, 38, 'DEMO-E200-DS-FAN-001 rev. 0  ·  fictitious document', 7);
    q.texte(D - 52, 38, `Page ${i + 1} / ${pages.length}`, 7);
  });
  return assembler(pages);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sortie = 'presentation/demo/DEMO-E200-DS-FAN-001_Datasheet_ventilateurs.pdf';
  writeFileSync(sortie, datasheetFan01());
  console.log(`écrit : ${sortie}`);
}
