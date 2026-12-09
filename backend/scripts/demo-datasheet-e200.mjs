// v1.41 · E-172, usage 2 : texte de la datasheet PDF fictive de E200 · FAN-01, lue par l'IA en démonstration.
// Importé par demo-mot01.mjs. Lancé seul, écrit le PDF à déposer à la main sur une base migrée sans réinstallation :
//   node backend/scripts/demo-datasheet-e200.mjs   (depuis la racine du dépôt)
// Même texte, mêmes composants : la réponse enregistrée de l'IA (IA_MODE=rejeu) est retrouvée.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pdf } from '../test/outils.mjs';

// v1.41 · E-172, usage 2 : datasheet fictive d’Orvaine pour les ventilateurs de E200 (FAN-01), lue par l'IA en démonstration.
// La zone ATEX n'y figure pas : l'IA ne doit rien proposer pour elle (rien d'inventé).
export const DATASHEET_FAN01 = [
  ['TECHNICAL DATASHEET - AERATION TOWER FANS, PACKAGE FAN-01', 'Orvaine Industrie, project E200 (demonstration, fictitious data)',
    'Applies to both fans of package FAN-01: F-130A (cell A) and the fan of cell B (client tag to come).', '',
    '1. Duty point', 'Air flow: minimum 42 000 m3/h per fan at duty point.', 'Static pressure: 0.025 bar at duty point.',
    'Rotational speed: maximum 1 480 rpm.', '', '2. Motor', 'Rated motor power: 37 kW, 400 V, 50 Hz, IE3 or better.'],
  ['3. Environment and finish', 'Sound pressure level at 1 m: maximum 82 dB(A).', 'Coating system according to ISO 12944: C4.', '',
    '4. Mechanical', 'Total mass of fan and motor: maximum 1 250 kg.', '', 'Delivery: DDP Antwerpen. Documents: see the RFQ letter.'],
];


if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sortie = 'presentation/demo/DEMO-E200-DS-FAN-001_Datasheet_ventilateurs.pdf';
  writeFileSync(sortie, pdf(DATASHEET_FAN01));
  console.log(`écrit : ${sortie}`);
}
