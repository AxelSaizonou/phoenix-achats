"""Fichiers Word et Excel réels pour montrer la modification en ligne (E-182, OnlyOffice) sur CW500.

Les classeurs du jeu de démonstration (backend/scripts/demo-cw500.mjs) sont des coquilles qui passent le contrôle de
type mais qu'aucun tableur n'ouvre ; ces deux fichiers-ci s'ouvrent dans OnlyOffice, Excel et Word.
Sans dépendance (zip et XML écrits à la main). Données fictives.
Usage : python generer.py   (écrit les deux fichiers à côté de ce script)
"""
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

ICI = Path(__file__).resolve().parent

RELS_RACINE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
               '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
               '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="{cible}"/>'
               '</Relationships>')


def colonne(i):
    return chr(ord('A') + i)


def classeur(chemin, feuille, lignes, largeurs):
    rangs = []
    for r, ligne in enumerate(lignes, start=1):
        cellules = []
        for c, v in enumerate(ligne):
            ref = f'{colonne(c)}{r}'
            style = ' s="1"' if r == 1 else ''
            if isinstance(v, (int, float)):
                cellules.append(f'<c r="{ref}"{style}><v>{v}</v></c>')
            else:
                cellules.append(f'<c r="{ref}" t="inlineStr"{style}><is><t>{escape(v)}</t></is></c>')
        rangs.append(f'<row r="{r}">{"".join(cellules)}</row>')
    cols = ''.join(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>' for i, w in enumerate(largeurs))
    feuille_xml = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                   f'<cols>{cols}</cols><sheetData>{"".join(rangs)}</sheetData></worksheet>')
    styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
              '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
              '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
              '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
              '<cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>')
    with zipfile.ZipFile(chemin, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                   '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                   '</Types>')
        z.writestr('_rels/.rels', RELS_RACINE.format(cible='xl/workbook.xml'))
        z.writestr('xl/workbook.xml',
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                   f'<sheets><sheet name="{escape(feuille)}" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels',
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                   '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                   '</Relationships>')
        z.writestr('xl/worksheets/sheet1.xml', feuille_xml)
        z.writestr('xl/styles.xml', styles)


def paragraphe(texte, titre=False):
    rpr = '<w:rPr><w:b/><w:sz w:val="28"/></w:rPr>' if titre else ''
    return f'<w:p><w:r>{rpr}<w:t xml:space="preserve">{escape(texte)}</w:t></w:r></w:p>'


def document_word(chemin, paragraphes):
    corps = ''.join(paragraphe(t, titre=(i == 0 or t[:2] in ('1.', '2.', '3.', '4.'))) for i, t in enumerate(paragraphes))
    with zipfile.ZipFile(chemin, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                   '</Types>')
        z.writestr('_rels/.rels', RELS_RACINE.format(cible='word/document.xml'))
        z.writestr('word/document.xml',
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                   f'<w:body>{corps}<w:sectPr/></w:body></w:document>')


ALARMES = [
    ['Repère', 'Description', 'Type', 'Seuil', 'Unité', 'Action'],
    ['TT-501', 'Température eau chaude entrée tour', 'Alarme haute', 42, '°C', 'Alarme salle de contrôle'],
    ['TT-502', 'Température eau froide sortie bassin', 'Alarme haute', 32, '°C', 'Démarrage cellule de secours'],
    ['VT-511', 'Vibration ventilateur cellule 1', 'Déclenchement', 7.1, 'mm/s', 'Arrêt moteur cellule 1'],
    ['VT-512', 'Vibration ventilateur cellule 2', 'Déclenchement', 7.1, 'mm/s', 'Arrêt moteur cellule 2'],
    ['LT-520', 'Niveau bassin d’eau froide', 'Alarme basse', 35, '%', 'Appoint d’eau automatique'],
    ['LT-521', 'Niveau bassin d’eau froide', 'Déclenchement très bas', 15, '%', 'Arrêt des pompes PMP-01'],
    ['PT-530', 'Pression refoulement pompes', 'Alarme basse', 2.5, 'bar', 'Démarrage pompe de réserve'],
    ['TT-541', 'Température huile réducteur GBX-01', 'Alarme haute', 85, '°C', 'Alarme salle de contrôle'],
]

PROCEDURE = [
    'Procédure de mise en service - tour de refroidissement CW500 (fictive)',
    'Projet CW500, raffinerie côtière fictive. Document de démonstration, données fictives.',
    '1. Objet',
    'Décrire les essais à réaliser avant la mise en service des 8 cellules de la tour de refroidissement : '
    'ventilateurs FAN-01, moteurs MOT-01, réducteurs GBX-01 et pompes du bassin PMP-01.',
    '2. Préalables',
    'Montage mécanique terminé et réceptionné ; boucles d’instrumentation vérifiées (liste des alarmes, révision en vigueur) ; '
    'consignation électrique levée par le responsable de site.',
    '3. Essais à vide',
    'Sens de rotation de chaque moteur ; vibrations des ventilateurs inférieures à 4,5 mm/s ; '
    'température d’huile des réducteurs stable après 4 heures.',
    '4. Essais en charge',
    'Débit d’eau nominal sur les 8 cellules ; écart de température entrée-sortie conforme à la note de calcul ; '
    'essai de chaque seuil de la liste des alarmes et déclenchements.',
]

if __name__ == '__main__':
    classeur(ICI / 'CW500_Liste_alarmes_rev1.xlsx', 'Alarmes', ALARMES, [10, 38, 22, 8, 7, 32])
    document_word(ICI / 'CW500_Procedure_mise_en_service.docx', PROCEDURE)
    print('Fichiers écrits dans', ICI)
