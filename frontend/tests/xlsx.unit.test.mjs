// Aperçu des classeurs .xlsx (xlsx.ts) : vrais fichiers du dépôt, classeurs fabriqués et archives piégées.
// Lancer : npm run test:xlsx -w frontend
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, test } from 'node:test';
import { ApercuImpossible, colonne, dateExcel, decoder, LIMITES, lettres, lireClasseur, styles } from '../src/xlsx.ts';

const fichier = (chemin) => { const b = readFileSync(new URL(chemin, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/** Archive zip minimale (deflate), assez pour un classeur : en-têtes locaux, répertoire central, fin de répertoire. */
function zip(fichiers, { tailleAnnoncee } = {}) {
  const locaux = [], central = [];
  let decalage = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const brut = Buffer.from(contenu), comp = deflateRawSync(brut), n = Buffer.from(nom);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(tailleAnnoncee ?? brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(decalage, 42);
    locaux.push(l, n, comp); central.push(c, n);
    decalage += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(decalage, 16);
  const b = Buffer.concat([...locaux, cd, fin]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}

const classeur = (feuilles, extra = {}) => zip({
  'xl/workbook.xml': `<workbook xmlns:r="r"><sheets>${feuilles.map((f, i) => `<sheet name="${f.nom}" sheetId="${i + 1}" r:id="rId${i + 1}"${f.etat ? ` state="${f.etat}"` : ''}/>`).join('')}</sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships>${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  ...Object.fromEntries(feuilles.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${f.xml}</sheetData></worksheet>`])),
  ...extra,
});

describe('xlsx : vrais classeurs du dépôt', () => {
  test('datasheet de démonstration (openpyxl) : feuilles et texte lus', async () => {
    const c = await lireClasseur(fichier('../../presentation/demo/datasheet_E200.xlsx'));
    assert.ok(c.feuilles.length >= 1);
    assert.ok(c.feuilles.some((f) => f.lignes.flat().some((v) => v.trim() !== '')), 'au moins une valeur');
  });
  test('liste de composants de démonstration', async () => {
    const c = await lireClasseur(fichier('../../presentation/demo/liste_E200.xlsx'));
    assert.ok(c.feuilles[0].lignes.length >= 2, 'en-tête et au moins une ligne');
  });
  test('matrice RBAC (enregistrée par Excel) : chaînes partagées et styles', async () => {
    const c = await lireClasseur(fichier('../../database/Phoenix_Matrice_RBAC_v1.2.xlsx'));
    const tout = c.feuilles.flatMap((f) => f.lignes.flat()).join(' ');
    assert.match(tout, /PM|ING|ADM/);
  });
});

describe('xlsx : valeurs', () => {
  test('chaîne partagée, texte en ligne, nombre, booléen, erreur, cellule vide sautée', async () => {
    const c = await lireClasseur(classeur([{ nom: 'Prix', xml:
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Délai &amp; prix</t></is></c></row>' +
      '<row r="3"><c r="A3"><v>1234.5</v></c><c r="B3" t="b"><v>1</v></c><c r="C3" t="e"><v>#DIV/0!</v></c><c r="D3"><f>A3*2</f></c></row>' }],
      { 'xl/sharedStrings.xml': '<sst><si><t>Référence</t></si></sst>' }));
    const f = c.feuilles[0];
    assert.deepEqual(f.lignes[0], ['Référence', '', 'Délai & prix']);
    assert.deepEqual(f.lignes[1], ['', '', '']);
    assert.equal(f.lignes[2][0].replace(/\s/g, ' '), '1 234,5');
    assert.equal(f.lignes[2][1], 'VRAI');
    assert.equal(f.lignes[2][2], '#DIV/0!');
    assert.equal(f.nbColonnes, 3, 'une formule sans valeur calculée n’ajoute pas de colonne');
  });
  test('texte riche : morceaux concaténés, phonétique ignorée', async () => {
    const c = await lireClasseur(classeur([{ nom: 'A', xml: '<row r="1"><c r="A1" t="s"><v>0</v></c></row>' }],
      { 'xl/sharedStrings.xml': '<sst><si><r><t>Moteur </t></r><r><rPr><b/></rPr><t xml:space="preserve">IE3</t></r><rPh><t>X</t></rPh></si></sst>' }));
    assert.equal(c.feuilles[0].lignes[0][0], 'Moteur IE3');
  });
  test('dates et pourcentages selon le style de la cellule', async () => {
    const st = '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;J+&quot;0"/></numFmts>' +
      '<cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/><xf numFmtId="14"/><xf numFmtId="165"/></cellXfs></styleSheet>';
    const c = await lireClasseur(classeur([{ nom: 'A', xml: '<row r="1"><c r="A1" s="1"><v>46348</v></c><c r="B1" s="2"><v>0.25</v></c><c r="C1" s="3"><v>46348.5</v></c><c r="D1" s="4"><v>7</v></c></row>' }],
      { 'xl/styles.xml': st }));
    assert.deepEqual(c.feuilles[0].lignes[0].map((v) => v.replace(/\s/g, ' ')), ['22/11/2026', '25 %', '22/11/2026 12:00', '7']);
  });
  test('feuilles dans l’ordre du classeur ; feuille masquée par macro (veryHidden) écartée', async () => {
    const c = await lireClasseur(classeur([{ nom: 'Offre', xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row>' }, { nom: 'Calcul', etat: 'veryHidden', xml: '' }, { nom: 'Notes', xml: '' }]));
    assert.deepEqual(c.feuilles.map((f) => f.nom), ['Offre', 'Notes']);
    assert.equal(c.feuilles[1].lignes.length, 0);
  });
  test('au-delà des limites : tronquée, dimensions réelles annoncées', async () => {
    const lignes = Array.from({ length: LIMITES.lignes + 5 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c><c r="BZ${i + 1}"><v>1</v></c></row>`).join('');
    const f = (await lireClasseur(classeur([{ nom: 'Grande', xml: lignes }]))).feuilles[0];
    assert.equal(f.tronquee, true);
    assert.equal(f.lignes.length, LIMITES.lignes);
    assert.equal(f.lignes[0].length, LIMITES.colonnes);
    assert.equal(f.nbLignes, LIMITES.lignes + 5);
    assert.equal(f.nbColonnes, colonne('BZ') + 1);
  });
});

describe('xlsx : fichiers refusés sans planter', () => {
  test('pas une archive (ancien .xls, classeur chiffré, PDF)', async () => {
    await assert.rejects(lireClasseur(new TextEncoder().encode('%PDF-1.7 pas un zip').buffer), ApercuImpossible);
  });
  test('archive sans classeur (un .docx par exemple)', async () => {
    await assert.rejects(lireClasseur(zip({ 'word/document.xml': '<w/>' })), /pas un classeur/);
  });
  test('bombe de décompression : arrêtée à la limite même si la taille annoncée ment', async () => {
    const bombe = classeur([{ nom: 'A', xml: `<row r="1"><c r="A1" t="inlineStr"><is><t>${'0'.repeat(LIMITES.decompresse + 1024)}</t></is></c></row>` }]);
    await assert.rejects(lireClasseur(bombe), /trop volumineuse/);
    const menteuse = zip({ 'xl/workbook.xml': '0'.repeat(LIMITES.decompresse + 1024) }, { tailleAnnoncee: 10 });
    await assert.rejects(lireClasseur(menteuse), /trop volumineuse/);
  });
  test('archive tronquée', async () => {
    const b = new Uint8Array(classeur([{ nom: 'A', xml: '' }]));
    await assert.rejects(lireClasseur(b.slice(0, b.length - 30).buffer), ApercuImpossible);
  });
});

describe('xlsx : petites fonctions', () => {
  test('lettres et colonnes', () => {
    assert.deepEqual([0, 25, 26, 701, 702].map(lettres), ['A', 'Z', 'AA', 'ZZ', 'AAA']);
    assert.deepEqual(['A1', 'Z9', 'AA3', 'AAA1'].map(colonne), [0, 25, 26, 702]);
  });
  test('entités XML, y compris numériques ; entité inconnue laissée telle quelle', () => {
    assert.equal(decoder('&lt;a&gt; &#233;t&#xE9; &foo; &#99999999;'), '<a> été &foo; &#99999999;');
  });
  test('date Excel', () => assert.equal(dateExcel(45658), '01/01/2025'));
  test('styles sans styles.xml : tout en nombre', () => assert.deepEqual(styles(''), []));
});
