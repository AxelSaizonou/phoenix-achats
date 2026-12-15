"""Fichiers Word et Excel réels pour montrer la modification en ligne (E-182, OnlyOffice) sur CW500, refaits le 16/12
au format de vrais documents de mise en service : cartouche, révisions, tableaux, critères d'acceptation, visas.

Les classeurs du jeu de démonstration (backend/scripts/demo-cw500.mjs) sont des coquilles qui passent le contrôle de
type mais qu'aucun tableur n'ouvre ; ces deux fichiers-ci s'ouvrent dans OnlyOffice, Excel et Word.
Excel par openpyxl (venv du service de traitement) ; Word écrit à la main (zip et XML), sans autre dépendance.
Données entièrement fictives.
Usage : python generer.py   (écrit les deux fichiers à côté de ce script)
"""
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

ICI = Path(__file__).resolve().parent
BLEU = "1F3A5F"
FIN = Side(style="thin", color="A9A9B0")
CADRE = Border(left=FIN, right=FIN, top=FIN, bottom=FIN)
PROJET = "CW500 · Tour de refroidissement de 8 cellules, raffinerie côtière (fictive)"


# ----------------------------------------------------------------------------- Liste des alarmes et déclenchements
def alarmes():
    lignes = []
    # Par cellule : vibration du ventilateur (VT), température d'huile du réducteur (TT), courant moteur (IT)
    for n in range(1, 9):
        lignes += [
            [f"VT-51{n}", f"Vibration ventilateur, cellule {n}", f"FAN-01 cellule {n}", "CW500-PID-201", "4-20 mA", "0-20", "mm/s", None, None, 4.5, 7.1, "1", f"HH : arrêt moteur M-50{n}", "CE-01", "1"],
            [f"TT-54{n}", f"Température huile réducteur, cellule {n}", f"GBX-01 cellule {n}", "CW500-PID-201", "PT100", "0-150", "°C", None, None, 85, 95, "2", f"HH : arrêt moteur M-50{n}", "CE-02", "0"],
            [f"IT-55{n}", f"Courant moteur ventilateur, cellule {n}", f"MOT-01 cellule {n}", "CW500-SLD-301", "4-20 mA", "0-300", "A", None, None, 245, 260, "2", "H : alarme ; HH : déclenchement par le départ moteur", "CE-03", "0"],
        ]
    lignes += [
        ["TT-501", "Température eau chaude entrée tour", "Collecteur d'entrée", "CW500-PID-200", "PT100", "0-80", "°C", None, None, 42, None, "2", "Alarme salle de contrôle", "—", "0"],
        ["TT-502", "Température eau froide sortie bassin", "Bassin", "CW500-PID-200", "PT100", "0-60", "°C", None, None, 32, 35, "1", "H : démarrage cellule de secours ; HH : alerte procédé", "CE-04", "1"],
        ["LT-520", "Niveau bassin d'eau froide", "Bassin", "CW500-PID-202", "Radar 4-20 mA", "0-100", "%", 15, 35, 85, None, "1", "L : appoint d'eau automatique ; LL : arrêt des pompes PMP-01", "CE-05", "0"],
        ["LT-521", "Niveau bassin d'eau froide (redondant)", "Bassin", "CW500-PID-202", "Radar 4-20 mA", "0-100", "%", 15, None, None, None, "1", "LL : arrêt des pompes PMP-01 (vote 1oo2 avec LT-520)", "CE-05", "1"],
        ["PT-530", "Pression refoulement pompes", "PMP-01", "CW500-PID-203", "4-20 mA", "0-10", "bar", 1.5, 2.5, 6.5, None, "1", "L : démarrage pompe de réserve ; LL : alarme procédé", "CE-06", "0"],
        ["FT-535", "Débit eau de circulation", "Collecteur de départ", "CW500-PID-203", "Électromagnétique", "0-5000", "m³/h", None, 2400, None, None, "2", "Alarme salle de contrôle", "—", "0"],
        ["AT-560", "Conductivité eau du bassin", "Bassin", "CW500-PID-204", "4-20 mA", "0-5000", "µS/cm", None, None, 2200, 2800, "3", "H : purge de déconcentration ; HH : alarme", "CE-07", "0"],
        ["AT-561", "pH eau du bassin", "Bassin", "CW500-PID-204", "4-20 mA", "0-14", "pH", 6.5, 7.0, 8.8, 9.2, "3", "Ajustement du dosage acide", "CE-07", "0"],
        ["AT-562", "Chlore libre", "Bassin", "CW500-PID-204", "4-20 mA", "0-5", "mg/l", None, 0.2, 1.0, None, "3", "Ajustement du dosage biocide", "CE-07", "1"],
    ]
    entetes = ["Repère", "Description", "Équipement", "P&ID / schéma", "Signal", "Étendue", "Unité", "LL", "L", "H", "HH",
               "Priorité", "Action / verrouillage", "Réf. C&E", "Rév."]
    largeurs = [10, 38, 19, 16, 17, 9, 7, 6, 6, 6, 6, 8, 58, 9, 5]
    wb = Workbook()
    ws = wb.active
    ws.title = "Alarmes"
    ws.merge_cells("A1:O1")
    ws["A1"] = "LISTE DES ALARMES ET DÉCLENCHEMENTS"
    ws["A1"].font = Font(bold=True, size=13, color="FFFFFF")
    ws["A1"].fill = PatternFill("solid", fgColor=BLEU)
    for i, (a, b, c, d) in enumerate([("Projet", PROJET, "Document", "CW500-LST-ALM-001"),
                                      ("Établi par", "Bômi Industrie NV, instrumentation", "Révision", "1"),
                                      ("Statut", "IFC, émis pour construction", "Date", "02/12/2026")], start=2):
        ws.cell(i, 1, a).font = Font(bold=True)
        ws.cell(i, 2, b)
        ws.cell(i, 13, c).font = Font(bold=True)
        ws.cell(i, 14, d)
    debut = 6
    for j, (t, l) in enumerate(zip(entetes, largeurs), start=1):
        c = ws.cell(debut, j, t)
        c.font, c.border = Font(bold=True, color="FFFFFF"), CADRE
        c.fill = PatternFill("solid", fgColor=BLEU)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[c.column_letter].width = l
    ws.row_dimensions[debut].height = 30
    for i, valeurs in enumerate(lignes, start=debut + 1):
        for j, v in enumerate(valeurs, start=1):
            c = ws.cell(i, j, v)
            c.border = CADRE
            c.alignment = Alignment(vertical="top", horizontal="center" if 8 <= j <= 12 or j == 15 else "left")
    fin = debut + len(lignes)
    # Révision 1 en jaune ; priorité 1 en rouge clair (lecture rapide, comme dans un vrai registre d'alarmes)
    ws.conditional_formatting.add(f"O{debut + 1}:O{fin}", CellIsRule(operator="equal", formula=['"1"'], fill=PatternFill("solid", fgColor="FFF2CC")))
    ws.conditional_formatting.add(f"L{debut + 1}:L{fin}", CellIsRule(operator="equal", formula=['"1"'], fill=PatternFill("solid", fgColor="F4CCCC")))
    ws.freeze_panes = ws.cell(debut + 1, 3)
    ws.auto_filter.ref = f"A{debut}:O{fin}"
    ws.print_title_rows = f"{debut}:{debut}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.oddFooter.left.text = "CW500-LST-ALM-001 rév. 1 · document fictif"
    ws.oddFooter.right.text = "Page &P / &N"

    rev = wb.create_sheet("Révisions")
    for i, l in enumerate([["Rév.", "Date", "Objet", "Établi", "Vérifié", "Approuvé"],
                           ["0", "14/11/2026", "Première émission, IFC", "Instrumentation", "Procédé", "Chef de projet"],
                           ["1", "02/12/2026", "Seuils de vibration alignés sur ISO 10816-3 ; LT-521 ajouté (vote 1oo2) ; chlore libre ajouté", "Instrumentation", "Procédé", "Chef de projet"]], start=1):
        for j, v in enumerate(l, start=1):
            c = rev.cell(i, j, v)
            c.border = CADRE
            if i == 1:
                c.font = Font(bold=True)
    rev.column_dimensions["C"].width = 80
    legende = wb.create_sheet("Légende")
    for i, (a, b) in enumerate([("LL / L / H / HH", "Seuils très bas, bas, haut, très haut, dans l'unité de la ligne"),
                                ("Priorité 1", "Action immédiate de l'opérateur, déclenchement possible"),
                                ("Priorité 2", "Action dans l'heure"), ("Priorité 3", "Information, action au prochain poste"),
                                ("Réf. C&E", "Ligne de la matrice causes et effets CW500-CE-001"),
                                ("1oo2", "Un sur deux : l'action part dès qu'un des deux capteurs atteint le seuil")], start=1):
        legende.cell(i, 1, a).font = Font(bold=True)
        legende.cell(i, 2, b)
    legende.column_dimensions["A"].width = 18
    legende.column_dimensions["B"].width = 80
    wb.save(ICI / "CW500_Liste_alarmes_rev1.xlsx")


# ----------------------------------------------------------------------------- Procédure de mise en service (Word)
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def run(texte, gras=False, taille=None, couleur=None):
    rpr = ("<w:b/>" if gras else "") + (f'<w:color w:val="{couleur}"/>' if couleur else "") + (f'<w:sz w:val="{taille}"/>' if taille else "")
    return f'<w:r>{f"<w:rPr>{rpr}</w:rPr>" if rpr else ""}<w:t xml:space="preserve">{escape(texte)}</w:t></w:r>'


def para(texte="", style=None, gras=False, taille=None, couleur=None, aligne=None):
    ppr = (f'<w:pStyle w:val="{style}"/>' if style else "") + (f'<w:jc w:val="{aligne}"/>' if aligne else "")
    return f'<w:p>{f"<w:pPr>{ppr}</w:pPr>" if ppr else ""}{run(texte, gras, taille, couleur) if texte else ""}</w:p>'


def puce(texte):
    return para("•  " + texte, style="Puce")


def table(lignes, largeurs, entete=True):
    grille = "".join(f'<w:gridCol w:w="{l}"/>' for l in largeurs)
    rangs = []
    for i, ligne in enumerate(lignes):
        cellules = []
        for texte, l in zip(ligne, largeurs):
            fond = '<w:shd w:val="clear" w:color="auto" w:fill="DDE3EC"/>' if entete and i == 0 else ""
            cellules.append(f'<w:tc><w:tcPr><w:tcW w:w="{l}" w:type="dxa"/>{fond}</w:tcPr>{para(str(texte), gras=entete and i == 0, taille=18)}</w:tc>')
        rangs.append(f'<w:tr>{"<w:trPr><w:tblHeader/></w:trPr>" if entete and i == 0 else ""}{"".join(cellules)}</w:tr>')
    bord = "".join(f'<w:{c} w:val="single" w:sz="4" w:space="0" w:color="A9A9B0"/>' for c in ("top", "left", "bottom", "right", "insideH", "insideV"))
    return (f'<w:tbl><w:tblPr><w:tblW w:w="{sum(largeurs)}" w:type="dxa"/><w:tblBorders>{bord}</w:tblBorders>'
            f'<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>'
            f'<w:tblGrid>{grille}</w:tblGrid>{"".join(rangs)}</w:tbl>{para()}')


STYLES = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles {W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:lang w:val="fr-BE"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Titre"><w:name w:val="Title"/><w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="{BLEU}"/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="{BLEU}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="{BLEU}"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Puce"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360" w:hanging="220"/><w:spacing w:after="40"/></w:pPr></w:style>
</w:styles>'''

PIED = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr {W}><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs></w:pPr>{run("CW500-PRC-COM-001 rév. 1 · document fictif", taille=16, couleur="777777")}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:tab/><w:t xml:space="preserve">Page </w:t></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText>PAGE</w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>'''


def procedure():
    c = []
    c.append(para("Bômi Industrie NV · Projects & Engineering Department", gras=True, couleur="777777"))
    c.append(para("Procédure de mise en service", style="Titre"))
    c.append(para("Tour de refroidissement CW500 : ventilateurs, moteurs, réducteurs et pompes du bassin", gras=True, taille=24))
    c.append(table([["Document", "CW500-PRC-COM-001"], ["Révision", "1"], ["Statut", "Approuvé pour exécution"], ["Projet", PROJET],
                    ["Équipements", "FAN-01, MOT-01, GBX-01 (8 cellules) ; PMP-01 (3 pompes)"], ["Date", "02/12/2026"]], [2400, 7238], entete=False))
    c.append(table([["Rév.", "Date", "Objet", "Établi", "Vérifié", "Approuvé"],
                    ["0", "14/11/2026", "Première émission", "Mise en service", "Procédé", "Chef de projet"],
                    ["1", "02/12/2026", "Seuils de vibration selon la liste des alarmes rév. 1 ; essai de vote 1oo2 du niveau bassin", "Mise en service", "Procédé", "Chef de projet"]],
                   [700, 1200, 3938, 1300, 1200, 1300]))

    c.append(para("1. Objet", style="Titre1"))
    c.append(para("Décrire les vérifications et les essais à réaliser avant la mise en service des 8 cellules de la tour de refroidissement CW500 "
                  "et des pompes du bassin, avec leurs critères d'acceptation, pour démontrer que l'installation est prête à être remise à l'exploitant."))
    c.append(para("2. Domaine d'application", style="Titre1"))
    c.append(para("La procédure couvre les ventilateurs FAN-01, les moteurs MOT-01, les réducteurs GBX-01 et les pompes PMP-01. "
                  "Elle ne couvre pas le traitement d'eau ni les essais de performance thermique de la tour (procédure CW500-PRC-COM-002)."))
    c.append(para("3. Documents de référence", style="Titre1"))
    c.append(table([["Référence", "Titre", "Rév."], ["CW500-LST-ALM-001", "Liste des alarmes et déclenchements", "1"],
                    ["CW500-CE-001", "Matrice causes et effets", "0"], ["CW500-PID-200 à 204", "Schémas de tuyauterie et d'instrumentation", "1"],
                    ["CW500-SLD-301", "Schéma unifilaire des départs moteurs", "0"], ["ISO 10816-3", "Vibrations des machines, évaluation sur parties non tournantes", "—"],
                    ["Notices fournisseurs", "Ventilateurs, moteurs, réducteurs, pompes", "—"]], [2600, 6038, 1000]))
    c.append(para("4. Abréviations", style="Titre1"))
    c.append(table([["Abréviation", "Signification"], ["C&E", "Causes et effets"], ["LOTO", "Consignation, cadenas et étiquette"],
                    ["PV", "Procès-verbal"], ["1oo2", "Vote un sur deux"], ["HH / LL", "Seuil très haut / très bas"]], [2400, 7238]))
    c.append(para("5. Responsabilités", style="Titre1"))
    c.append(table([["Rôle", "Responsabilités"],
                    ["Responsable de la mise en service (Bômi)", "Organise les essais, tient ce document à jour, signe les PV"],
                    ["Représentant de l'exploitant", "Assiste aux essais, accepte ou refuse chaque critère"],
                    ["Techniciens des fournisseurs", "Réglages de leur équipement, présents aux essais qui les concernent"],
                    ["Responsable sécurité du site", "Délivre les permis de travail, valide les consignations"]], [3400, 6238]))
    c.append(para("6. Sécurité", style="Titre1"))
    for t in ["Permis de travail délivré avant chaque essai ; analyse de risques de la tâche signée par l'équipe.",
              "Consignation électrique (LOTO) de chaque départ moteur avant toute intervention mécanique ; vérification d'absence de tension.",
              "Accès aux cellules interdit pendant la rotation des ventilateurs ; trappes de visite fermées et verrouillées.",
              "Équipements de protection : casque, lunettes, gants, chaussures de sécurité, protection auditive au-delà de 80 dB(A).",
              "Arrêt d'urgence de chaque cellule essayé avant le premier démarrage."]:
        c.append(puce(t))
    c.append(para("7. Préalables", style="Titre1"))
    c.append(table([["N°", "Vérification", "Réf.", "OK", "Visa"],
                    ["7.1", "Montage mécanique terminé et réceptionné, réserves bloquantes levées", "PV de montage", "", ""],
                    ["7.2", "Alignement moteur-réducteur contrôlé et consigné (écart ≤ 0,05 mm)", "Notice GBX-01", "", ""],
                    ["7.3", "Réducteurs remplis d'huile au bon niveau, type d'huile conforme", "Notice GBX-01", "", ""],
                    ["7.4", "Calage des pales vérifié au gabarit sur chaque ventilateur", "Notice FAN-01", "", ""],
                    ["7.5", "Boucles d'instrumentation vérifiées, seuils conformes à la liste des alarmes rév. 1", "CW500-LST-ALM-001", "", ""],
                    ["7.6", "Isolement des moteurs mesuré (≥ 100 MΩ sous 1 000 V)", "IEC 60034-1", "", ""],
                    ["7.7", "Bassin rempli au niveau normal, vannes en position de mise en service", "CW500-PID-202", "", ""]],
                   [700, 5338, 1800, 700, 1100]))
    c.append(para("8. Essais à vide (ventilateurs découplés puis accouplés)", style="Titre1"))
    c.append(table([["N°", "Essai", "Critère d'acceptation", "Mesure", "Visa"],
                    ["8.1", "Sens de rotation de chaque moteur, découplé", "Conforme à la flèche du réducteur", "", ""],
                    ["8.2", "Courant à vide de chaque moteur", "Écart ≤ 10 % entre les 8 moteurs", "", ""],
                    ["8.3", "Vibrations du ventilateur, accouplé, vitesse nominale", "≤ 4,5 mm/s eff. (zone B, ISO 10816-3)", "", ""],
                    ["8.4", "Température d'huile du réducteur après 4 h", "Stable, ≤ 80 °C", "", ""],
                    ["8.5", "Bruit à 1 m du moteur", "≤ 85 dB(A)", "", ""]],
                   [700, 3600, 3138, 1100, 1100]))
    c.append(para("9. Essais en charge", style="Titre1"))
    c.append(table([["N°", "Essai", "Critère d'acceptation", "Mesure", "Visa"],
                    ["9.1", "Démarrage des pompes PMP-01 en séquence (2 en service, 1 en secours)", "Pression de refoulement 4,0 à 5,0 bar", "", ""],
                    ["9.2", "Débit d'eau nominal sur les 8 cellules", "4 800 m³/h ± 5 % (FT-535)", "", ""],
                    ["9.3", "Écart de température entrée-sortie", "Conforme à la note de calcul, ± 1 °C", "", ""],
                    ["9.4", "Basculement sur la pompe de secours (arrêt d'une pompe en service)", "Reprise en moins de 10 s, pas de LL pression", "", ""],
                    ["9.5", "Marche continue de 72 h", "Aucun déclenchement, vibrations stables", "", ""]],
                   [700, 3600, 3138, 1100, 1100]))
    c.append(para("10. Essais des alarmes et déclenchements", style="Titre1"))
    c.append(para("Chaque seuil de la liste des alarmes est essayé par injection de signal au transmetteur, ou par variation réelle quand elle est possible. "
                  "L'action attendue (alarme, démarrage, arrêt) est constatée en salle de contrôle et sur l'équipement."))
    c.append(table([["Repère", "Seuil essayé", "Action attendue", "Constatée", "Visa"],
                    ["VT-511 à VT-518", "HH 7,1 mm/s", "Arrêt du moteur de la cellule", "", ""],
                    ["TT-541 à TT-548", "HH 95 °C", "Arrêt du moteur de la cellule", "", ""],
                    ["LT-520 / LT-521", "LL 15 %, un capteur à la fois", "Arrêt des pompes PMP-01 (vote 1oo2)", "", ""],
                    ["PT-530", "L 2,5 bar", "Démarrage de la pompe de réserve", "", ""],
                    ["TT-502", "H 32 °C", "Démarrage de la cellule de secours", "", ""]],
                   [1800, 2000, 3738, 1100, 1000]))
    c.append(para("11. Réception", style="Titre1"))
    c.append(para("La mise en service est prononcée quand tous les essais sont acceptés ou qu'une réserve non bloquante est notée avec son délai de levée."))
    c.append(table([["Réserve", "Description", "Bloquante", "Délai", "Levée le"], ["", "", "", "", ""], ["", "", "", "", ""]], [1000, 4638, 1200, 1400, 1400]))
    c.append(table([["Pour", "Nom", "Date", "Signature"], ["Bômi Industrie NV, mise en service", "", "", ""],
                    ["L'exploitant", "", "", ""], ["Responsable sécurité du site", "", "", ""]], [3400, 2600, 1400, 2238]))
    c.append(para("Document fictif, créé pour la démonstration de l'application Phoenix.", taille=16, couleur="888888"))

    section = ('<w:sectPr><w:footerReference w:type="default" r:id="rIdPied" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>'
               '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>')
    document = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W} '
                f'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>{"".join(c)}{section}</w:body></w:document>')
    with zipfile.ZipFile(ICI / "CW500_Procedure_mise_en_service.docx", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                   '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
                   '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
                   '</Types>')
        z.writestr("_rels/.rels",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
                   '</Relationships>')
        z.writestr("word/_rels/document.xml.rels",
                   '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                   '<Relationship Id="rIdPied" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
                   '</Relationships>')
        z.writestr("word/document.xml", document)
        z.writestr("word/styles.xml", STYLES)
        z.writestr("word/footer1.xml", PIED)


if __name__ == "__main__":
    alarmes()
    procedure()
    print("Fichiers écrits dans", ICI)
