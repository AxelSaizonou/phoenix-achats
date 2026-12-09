// Aperçu des documents Word (.docx), anciens classeurs Excel (.xls) et vignettes de dessins DWG : docx.ts, xls.ts, dwg.ts.
// Fichiers fabriqués octet par octet (zip, conteneur OLE + BIFF8, en-tête DWG), cas refusés et fichiers piégés.
// Lancer : npm run test:formats -w frontend
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { buildSync } from 'esbuild';

// Les modules importent './xlsx' sans extension (Vite) : esbuild les assemble pour Node.
async function charger(fichier) {
  const r = buildSync({ entryPoints: [fileURLToPath(new URL(`../src/${fichier}`, import.meta.url))], bundle: true, format: 'esm', write: false, platform: 'neutral', logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}
const { lireCorps, lireDocumentWord, niveauTitre, LIMITE_BLOCS } = await charger('docx.ts');
const { lireClasseurXls, lireConteneurOle, rk } = await charger('xls.ts');
const { lireDessin, bmpDepuisDib } = await charger('dwg.ts');
const { LIMITES } = await charger('xlsx.ts');

const tampon = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

// ------------------------------------------------------------------ docx
function zip(fichiers) {
  const locaux = [], central = [];
  let decalage = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const brut = Buffer.from(contenu), comp = deflateRawSync(brut), n = Buffer.from(nom);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(decalage, 42);
    locaux.push(l, n, comp); central.push(c, n);
    decalage += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(decalage, 16);
  return tampon(Buffer.concat([...locaux, cd, fin]));
}
const W = (corps) => `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${corps}<w:sectPr/></w:body></w:document>`;
const par = (runs, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`;
const run = (t, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;

describe('docx : structure du document', () => {
  test('titres, gras, italique, souligné, saut de ligne, entités', async () => {
    const d = await lireDocumentWord(zip({ 'word/document.xml': W(
      par(run('Spécification MOT-01'), '<w:pStyle w:val="Heading1"/>') +
      par(run('Texte ') + run('gras', '<w:b/>') + run(' et ') + run('italique', '<w:i/>') + run(' et ') + run('souligné', '<w:u w:val="single"/>') +
        '<w:r><w:br/><w:t>ligne 2 &amp; suite</w:t></w:r>') +
      par(run('non gras', '<w:b w:val="0"/>'), '<w:pStyle w:val="Titre2"/>')) }));
    assert.equal(d.blocs.length, 3);
    assert.equal(d.blocs[0].titre, 1);
    assert.equal(d.blocs[0].morceaux[0].t, 'Spécification MOT-01');
    const m = d.blocs[1].morceaux;
    assert.deepEqual(m.map((x) => x.t), ['Texte ', 'gras', ' et ', 'italique', ' et ', 'souligné', '\nligne 2 & suite']);
    assert.equal(m[1].gras, true); assert.equal(m[3].italique, true); assert.equal(m[5].souligne, true);
    assert.equal(d.blocs[2].titre, 2);
    assert.equal(d.blocs[2].morceaux[0].gras, false);
  });
  test('liste, tableau (avec tableau imbriqué), paragraphe vide', () => {
    const d = lireCorps(W(
      par(run('Puissance 30 kW'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') + '<w:p/>' +
      `<w:tbl><w:tblPr/><w:tr><w:tc>${par(run('Caractéristique'))}</w:tc><w:tc>${par(run('Valeur'))}</w:tc></w:tr>` +
      `<w:tr><w:tc>${par(run('Tension'))}</w:tc><w:tc><w:tbl><w:tr><w:tc>${par(run('400 V'))}</w:tc></w:tr></w:tbl>${par('')}</w:tc></w:tr></w:tbl>` +
      par(run('Après le tableau'))));
    assert.equal(d.blocs[0].liste, true);
    assert.equal(d.blocs[1].morceaux.length, 0);
    const t = d.blocs[2];
    assert.equal(t.k, 'table');
    assert.equal(t.lignes.length, 2);
    assert.equal(t.lignes[0][1][0].morceaux[0].t, 'Valeur');
    assert.equal(t.lignes[1][1][0].k, 'table', 'tableau imbriqué dans la cellule');
    assert.equal(t.lignes[1][1][0].lignes[0][0][0].morceaux[0].t, '400 V');
    assert.equal(d.blocs[3].morceaux[0].t, 'Après le tableau', 'retour à la racine après le tableau');
  });
  test('texte supprimé, codes de champ et dessins ignorés ; images comptées', () => {
    const d = lireCorps(W(par(run('gardé') + '<w:del><w:r><w:delText>supprimé</w:delText></w:r></w:del>' +
      '<w:r><w:instrText> PAGE </w:instrText></w:r>' + '<w:r><w:drawing><wp:inline><a:t>texte du dessin</a:t></wp:inline></w:drawing></w:r>')));
    assert.deepEqual(d.blocs[0].morceaux.map((x) => x.t), ['gardé']);
    assert.equal(d.images, 1);
  });
  test('au-delà de la limite de blocs : tronqué', () => {
    const d = lireCorps(W(par(run('x')).repeat(LIMITE_BLOCS + 3)));
    assert.equal(d.blocs.length, LIMITE_BLOCS);
    assert.equal(d.tronque, true);
  });
  test('styles de titre reconnus', () => {
    assert.deepEqual(['Heading1', 'heading 3', 'Titre2', 'Title', 'Normal', undefined, 'Heading9'].map(niveauTitre), [1, 3, 2, 1, 0, 0, 6]);
  });
  test('refus : archive sans document Word, bombe de décompression, pas une archive', async () => {
    await assert.rejects(lireDocumentWord(zip({ 'xl/workbook.xml': '<w/>' })), /pas un document Word/);
    await assert.rejects(lireDocumentWord(zip({ 'word/document.xml': W(par(run('0'.repeat(LIMITES.decompresse + 1024)))) })), /trop volumineuse/);
    await assert.rejects(lireDocumentWord(tampon(Buffer.from('%PDF-1.7 pas un zip'))), /pas lisible/);
  });
});

// ------------------------------------------------------------------ xls : conteneur OLE + BIFF8 fabriqués
const rec = (type, ...parts) => { const d = Buffer.concat(parts.map((p) => Buffer.isBuffer(p) ? p : Buffer.from(p))); const h = Buffer.alloc(4); h.writeUInt16LE(type, 0); h.writeUInt16LE(d.length, 2); return Buffer.concat([h, d]); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const f64 = (n) => { const b = Buffer.alloc(8); b.writeDoubleLE(n); return b; };
/** Chaîne Unicode d'Excel : longueur, options, caractères (1 octet en Latin-1, 2 octets sinon). */
const xlStr = (s, lg16 = true) => { const large = [...s].some((c) => c.charCodeAt(0) > 255); return Buffer.concat([lg16 ? u16(s.length) : Buffer.from([s.length]), Buffer.from([large ? 1 : 0]), Buffer.from(s, large ? 'utf16le' : 'latin1')]); };
const cell = (l, c, xf) => Buffer.concat([u16(l), u16(c), u16(xf)]);
const rkInt = (n) => u32((n << 2) | 2);

/** Flux « Workbook » : globaux (formats, XF, SST, feuilles), puis une sous-partie par feuille. */
function classeurBiff({ globaux = [], sst = null, feuilles }) {
  const bof = (dt) => rec(0x0809, u16(0x0600), u16(dt), Buffer.alloc(12));
  const xfs = [0, 0, 14, 9].map((ifmt) => rec(0x00e0, u16(0), u16(ifmt), Buffer.alloc(16))); // XF 2 = date intégrée, XF 3 = pourcentage
  const decl = (f, pos) => rec(0x0085, u32(pos), Buffer.from([f.etat ?? 0, f.type ?? 0]), xlStr(f.nom, false));
  const avant = Buffer.concat([bof(0x0005), ...globaux, ...xfs, ...(sst ?? [])]);
  const longueurDecl = feuilles.reduce((s, f) => s + decl(f, 0).length, 0);
  let pos = avant.length + longueurDecl + 4; // + EOF des globaux
  const corps = [];
  const decls = feuilles.map((f) => { const d = decl(f, pos); const s = Buffer.concat([bof(f.type === 2 ? 0x0020 : 0x0010), ...f.cellules, rec(0x000a)]); corps.push(s); pos += s.length; return d; });
  return Buffer.concat([avant, ...decls, rec(0x000a), ...corps]);
}

/** Conteneur OLE v3 (secteurs de 512 octets) : FAT, répertoire, flux en secteurs ordinaires ou dans le mini-flux. */
function conteneurOle(flux, { boucle = false } = {}) {
  const S = 512, FIN = 0xfffffffe, LIBRE = 0xffffffff;
  const secteurs = [Buffer.alloc(S), Buffer.alloc(S)]; // 0 : FAT, 1 : répertoire
  const fat = [0xfffffffd, FIN];
  const entrees = [{ nom: 'Root Entry', type: 5, debut: FIN, taille: 0 }];
  const placer = (donnees) => {
    const n = Math.max(1, Math.ceil(donnees.length / S)), debut = secteurs.length;
    for (let i = 0; i < n; i++) { const b = Buffer.alloc(S); donnees.copy(b, 0, i * S, (i + 1) * S); secteurs.push(b); fat.push(i === n - 1 ? FIN : debut + i + 1); }
    return debut;
  };
  const petits = [];
  for (const [nom, donnees] of Object.entries(flux)) {
    if (donnees.length >= 4096) entrees.push({ nom, type: 2, debut: placer(donnees), taille: donnees.length });
    else { petits.push([nom, donnees]); }
  }
  let debutMiniFat = FIN, nbMiniFat = 0;
  if (petits.length) {
    const blocs = [], miniFat = [];
    for (const [nom, donnees] of petits) {
      const n = Math.max(1, Math.ceil(donnees.length / 64)), debut = blocs.length;
      for (let i = 0; i < n; i++) { const b = Buffer.alloc(64); donnees.copy(b, 0, i * 64, (i + 1) * 64); blocs.push(b); miniFat.push(i === n - 1 ? FIN : debut + i + 1); }
      entrees.push({ nom, type: 2, debut, taille: donnees.length });
    }
    const mf = Buffer.alloc(Math.ceil(miniFat.length * 4 / S) * S, 0xff);
    miniFat.forEach((v, i) => mf.writeUInt32LE(v, i * 4));
    debutMiniFat = placer(mf); nbMiniFat = mf.length / S;
    const conteneur = Buffer.concat(blocs);
    entrees[0].debut = placer(conteneur); entrees[0].taille = conteneur.length;
  }
  if (boucle) fat[entrees[1].debut] = entrees[1].debut; // chaîne qui se reboucle sur elle-même
  // Répertoire (4 entrées par secteur ; un seul secteur ici)
  entrees.forEach((e, i) => {
    const b = secteurs[1], d = i * 128, nom = Buffer.from(e.nom + '\0', 'utf16le');
    nom.copy(b, d); b.writeUInt16LE(nom.length, d + 0x40); b[d + 0x42] = e.type;
    b.writeUInt32LE(LIBRE, d + 0x44); b.writeUInt32LE(LIBRE, d + 0x48); b.writeUInt32LE(LIBRE, d + 0x4c);
    b.writeUInt32LE(e.debut, d + 0x74); b.writeUInt32LE(e.taille, d + 0x78);
  });
  fat.forEach((v, i) => secteurs[0].writeUInt32LE(v, i * 4));
  for (let i = fat.length; i < S / 4; i++) secteurs[0].writeUInt32LE(LIBRE, i * 4);
  const h = Buffer.alloc(512, 0);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(h);
  h.writeUInt16LE(0x3e, 0x18); h.writeUInt16LE(3, 0x1a); h.writeUInt16LE(0xfffe, 0x1c); h.writeUInt16LE(9, 0x1e); h.writeUInt16LE(6, 0x20);
  h.writeUInt32LE(1, 0x2c); h.writeUInt32LE(1, 0x30); h.writeUInt32LE(4096, 0x38); h.writeUInt32LE(debutMiniFat, 0x3c); h.writeUInt32LE(nbMiniFat, 0x40);
  h.writeUInt32LE(FIN, 0x44); h.writeUInt32LE(0, 0x48); h.writeUInt32LE(0, 0x4c);
  for (let i = 1; i < 109; i++) h.writeUInt32LE(LIBRE, 0x4c + i * 4);
  return tampon(Buffer.concat([h, ...secteurs]));
}

// SST : 3 chaînes, la troisième coupée au milieu par un CONTINUE qui passe en caractères sur 2 octets
const sstDemo = [
  rec(0x00fc, u32(3), u32(3), xlStr('Référence'), xlStr('Moteur'), u16(6), Buffer.from([0]), Buffer.from('Pui', 'latin1')),
  rec(0x003c, Buffer.from([1]), Buffer.from('ssΩ', 'utf16le')),
];
const feuilleDemo = {
  nom: 'Données',
  cellules: [
    rec(0x00fd, cell(0, 0, 0), u32(0)), rec(0x00fd, cell(0, 1, 0), u32(1)), rec(0x00fd, cell(0, 2, 0), u32(2)),
    rec(0x0203, cell(1, 0, 0), f64(1234.5)), rec(0x027e, cell(1, 1, 0), rkInt(42)), rec(0x027e, cell(1, 2, 0), u32(((314 << 2) | 2 | 1) >>> 0)),
    rec(0x0203, cell(2, 0, 2), f64(46348)), rec(0x0203, cell(2, 1, 3), f64(0.25)), rec(0x0204, cell(2, 2, 0), xlStr('Libellé direct')),
    rec(0x00bd, u16(3), u16(0), u16(0), rkInt(7), u16(0), rkInt(8), u16(0), rkInt(9), u16(2)),
    rec(0x0205, cell(4, 0, 0), Buffer.from([1, 0])), rec(0x0205, cell(4, 1, 0), Buffer.from([0x07, 1])),
    rec(0x0006, cell(5, 0, 0), f64(2469), Buffer.alloc(10)),
    rec(0x0006, cell(5, 1, 0), Buffer.from([0, 0, 0, 0, 0, 0, 0xff, 0xff]), Buffer.alloc(10)), rec(0x0207, xlStr('Moteur IE3')),
  ],
};

describe('xls : conteneur OLE et BIFF8', () => {
  test('valeurs : chaînes partagées (coupées par CONTINUE), nombres, RK, MULRK, date, pourcentage, booléen, erreur, formules', async () => {
    for (const taille of ['mini-flux', 'secteurs']) {
      let wb = classeurBiff({ sst: sstDemo, feuilles: [feuilleDemo] });
      if (taille === 'secteurs') wb = Buffer.concat([wb, Buffer.alloc(5000)]); // fin du flux remplie de zéros, comme Excel
      const c = await lireClasseurXls(conteneurOle({ Workbook: wb }));
      const l = c.feuilles[0].lignes.map((x) => x.map((v) => v.replace(/\s/g, ' ')));
      assert.equal(c.feuilles[0].nom, 'Données', taille);
      assert.deepEqual(l[0], ['Référence', 'Moteur', 'PuissΩ'], taille);
      assert.deepEqual(l[1], ['1 234,5', '42', '3,14'], taille);
      assert.deepEqual(l[2], ['22/11/2026', '25 %', 'Libellé direct'], taille);
      assert.deepEqual(l[3], ['7', '8', '9'], taille);
      assert.deepEqual(l[4].slice(0, 2), ['VRAI', '#DIV/0!'], taille);
      assert.deepEqual(l[5].slice(0, 2), ['2 469', 'Moteur IE3'], taille);
    }
  });
  test('feuilles : ordre gardé, feuille masquée par macro et feuille graphique écartées, calendrier 1904', async () => {
    const wb = classeurBiff({ globaux: [rec(0x0022, u16(1))], feuilles: [
      { nom: 'Offre', cellules: [rec(0x0203, cell(0, 0, 2), f64(0))] },
      { nom: 'Secret', etat: 2, cellules: [rec(0x0204, cell(0, 0, 0), xlStr('caché'))] },
      { nom: 'Graphique', type: 2, cellules: [] },
      { nom: 'Notes', cellules: [] },
    ] });
    const c = await lireClasseurXls(conteneurOle({ Workbook: wb }));
    assert.deepEqual(c.feuilles.map((f) => f.nom), ['Offre', 'Notes']);
    assert.equal(c.feuilles[0].lignes[0][0], '01/01/1904', 'date au calendrier 1904');
  });
  test('au-delà des limites : tronquée, dimensions réelles', async () => {
    const cellules = Array.from({ length: LIMITES.lignes + 4 }, (_, i) => rec(0x027e, cell(i, 0, 0), rkInt(i)));
    cellules.push(rec(0x027e, cell(0, 70, 0), rkInt(1)));
    const f = (await lireClasseurXls(conteneurOle({ Workbook: classeurBiff({ feuilles: [{ nom: 'Grande', cellules }] }) }))).feuilles[0];
    assert.equal(f.tronquee, true); assert.equal(f.lignes.length, LIMITES.lignes); assert.equal(f.nbLignes, LIMITES.lignes + 4); assert.equal(f.nbColonnes, 71);
  });
  test('RK : entier, entier divisé par 100, double tronqué', () => {
    assert.equal(rk((5 << 2) | 2), 5);
    assert.equal(rk(((-3 << 2) | 2) >>> 0), -3);
    assert.equal(rk((150 << 2) | 3), 1.5);
    const d = Buffer.alloc(8); d.writeDoubleLE(2.5); assert.equal(rk(d.readUInt32LE(4)), 2.5);
  });
  test('refus : mot de passe (FILEPASS), classeur Office chiffré, Excel 95, pas un .xls, tronqué', async () => {
    const protege = classeurBiff({ globaux: [rec(0x002f, u16(1), Buffer.alloc(52))], feuilles: [feuilleDemo] });
    await assert.rejects(lireClasseurXls(conteneurOle({ Workbook: protege })), /mot de passe/);
    await assert.rejects(lireClasseurXls(conteneurOle({ EncryptedPackage: Buffer.alloc(100), EncryptionInfo: Buffer.alloc(100) })), /mot de passe/);
    await assert.rejects(lireClasseurXls(conteneurOle({ Book: Buffer.alloc(100) })), /Excel 95/);
    const biff5 = Buffer.concat([rec(0x0809, u16(0x0500), u16(5), Buffer.alloc(4)), rec(0x000a)]);
    await assert.rejects(lireClasseurXls(conteneurOle({ Workbook: biff5 })), /Excel 95/);
    await assert.rejects(lireClasseurXls(tampon(Buffer.from('PK\u0003\u0004 un xlsx renommé'))), /pas un classeur Excel 97-2003/);
    const entier = new Uint8Array(conteneurOle({ Workbook: Buffer.concat([classeurBiff({ feuilles: [feuilleDemo] }), Buffer.alloc(5000)]) }));
    await assert.rejects(lireClasseurXls(tampon(Buffer.from(entier.subarray(0, 1500)))), /tronqué|abîmé/);
  });
  test('chaîne de secteurs qui boucle : refusée sans boucler', () => {
    const wb = Buffer.concat([classeurBiff({ feuilles: [feuilleDemo] }), Buffer.alloc(5000)]);
    assert.throws(() => lireConteneurOle(conteneurOle({ Workbook: wb }, { boucle: true })), /abîmé/);
  });
});

// ------------------------------------------------------------------ dwg : vignette
const SENTINELLE = Buffer.from([0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]);
function dib8bits() { const b = Buffer.alloc(40 + 256 * 4 + 16); b.writeUInt32LE(40, 0); b.writeInt32LE(4, 4); b.writeInt32LE(4, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(8, 14); return b; }
function dessin(version, images, { adresse } = {}) {
  const entete = Buffer.alloc(0x80); entete.write(version, 0, 'latin1');
  const debutZone = 0x80, nbOctetsZone = 16 + 4 + 1 + images.length * 9;
  let debutImage = debutZone + nbOctetsZone;
  const entrees = [], donnees = [];
  for (const [code, octets] of images) { entrees.push(Buffer.concat([Buffer.from([code]), u32(debutImage), u32(octets.length)])); donnees.push(octets); debutImage += octets.length; }
  entete.writeUInt32LE(adresse ?? debutZone, 0x0d);
  return tampon(Buffer.concat([entete, SENTINELLE, u32(0), Buffer.from([images.length]), ...entrees, ...donnees]));
}

describe('dwg : vignette enregistrée dans le dessin', () => {
  test('PNG préféré au BMP, version reconnue', () => {
    const d = lireDessin(dessin('AC1032', [[1, Buffer.alloc(80)], [2, dib8bits()], [6, PNG]]));
    assert.equal(d.version, 'AC1032'); assert.match(d.libelle, /2018/);
    assert.equal(d.vignette.type, 'png'); assert.equal(d.vignette.octets[1], 0x50);
  });
  test('BMP seul : en-tête de fichier reconstruit (taille, début des pixels après la palette)', () => {
    const d = lireDessin(dessin('AC1018', [[2, dib8bits()]]));
    assert.equal(d.vignette.type, 'bmp');
    const b = Buffer.from(d.vignette.octets);
    assert.equal(b.toString('latin1', 0, 2), 'BM');
    assert.equal(b.readUInt32LE(2), b.length);
    assert.equal(b.readUInt32LE(10), 14 + 40 + 1024);
    const dib24 = Buffer.alloc(40 + 48); dib24.writeUInt32LE(40, 0); dib24.writeUInt16LE(24, 14); // 24 bits : pas de palette
    assert.equal(Buffer.from(bmpDepuisDib(dib24)).readUInt32LE(10), 54);
  });
  test('sans vignette : sentinelle absente, ou image qui sort du fichier', () => {
    assert.equal(lireDessin(dessin('AC1027', [[6, PNG]], { adresse: 0x20 })).vignette, null);
    const hors = new Uint8Array(dessin('AC1027', [[6, PNG]]));
    assert.equal(lireDessin(tampon(Buffer.from(hors.subarray(0, hors.length - 10)))).vignette, null);
  });
  test('refus : pas un DWG, fichier trop court', () => {
    assert.throws(() => lireDessin(tampon(Buffer.from('%PDF-1.7 plan.pdf renommé en .dwg'))), /pas un dessin DWG/);
    assert.throws(() => lireDessin(tampon(Buffer.from('AC1018'))), /pas un dessin DWG/);
  });
});
