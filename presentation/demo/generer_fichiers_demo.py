"""Fichiers Excel fictifs du projet E200 (import de liste et de datasheet, E-152), refaits le 16/12 au format d'un vrai
document d'ingénierie : cartouche, révisions, notes, mise en forme et mise en page d'impression.

- liste_E200.xlsx : liste des moteurs du projet. Garde volontairement quatre lignes que l'import doit refuser ou
  signaler (tag en double, type inconnu, désignation vide) : c'est ce que la démonstration montre.
- datasheet_E200.xlsx : fiche technique des moteurs BT de Bômi (exigences). Chaque libellé de caractéristique est
  celui du référentiel de la base (« Puissance nominale », « Indice de protection (IP) »…) et n'y paraît qu'une fois ;
  la valeur est dans la cellule juste à droite (règle de lecture de services/traitement/datasheet.py).
Données entièrement fictives. Lancer depuis la racine du dépôt, avec openpyxl (venv du service de traitement) :
  python presentation/demo/generer_fichiers_demo.py
"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

BLEU = "1F3A5F"
FIN = Side(style="thin", color="A9A9B0")
CADRE = Border(left=FIN, right=FIN, top=FIN, bottom=FIN)
ENTETE = PatternFill("solid", fgColor=BLEU)
CLAIR = PatternFill("solid", fgColor="EEF0F4")
SECTION = PatternFill("solid", fgColor="DDE3EC")
CHANGE = PatternFill("solid", fgColor="FFF2CC")  # ligne modifiée à la dernière révision
PROJET = "E200 · Extension de la station d'eau potable"
CLIENT = "Port de Vellmar (fictif)"


def cartouche(ws, titre, numero, rev, date, colonnes):
    """Cartouche en tête de feuille (lignes 1 à 6), sur la largeur du tableau."""
    fin = chr(ord("A") + colonnes - 1)
    ws.merge_cells(f"A1:{fin}1")
    ws["A1"] = "Bômi Industrie NV · Projects & Engineering Department"
    ws["A1"].font = Font(bold=True, size=13, color="FFFFFF")
    ws["A1"].fill = ENTETE
    ws.merge_cells(f"A2:{fin}2")
    ws["A2"] = titre
    ws["A2"].font = Font(bold=True, size=12, color=BLEU)
    infos = [("Projet", PROJET, "Document", numero), ("Client", CLIENT, "Révision", rev),
             ("Statut", "IFC, émis pour construction", "Date", date)]
    for i, (a, b, c, d) in enumerate(infos, start=3):
        ws.cell(i, 1, a).font = Font(bold=True)
        ws.cell(i, 2, b)
        ws.cell(i, colonnes - 1, c).font = Font(bold=True)
        ws.cell(i, colonnes, d)
    ws.row_dimensions[1].height = 22
    ws.oddFooter.left.text = f"{numero} rév. {rev} · document fictif"
    ws.oddFooter.right.text = "Page &P / &N"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def tableau(ws, ligne, entetes, lignes, largeurs, changees=()):
    for j, (t, l) in enumerate(zip(entetes, largeurs), start=1):
        c = ws.cell(ligne, j, t)
        c.font, c.fill, c.border = Font(bold=True, color="FFFFFF"), ENTETE, CADRE
        c.alignment = Alignment(wrap_text=True, vertical="center")
        ws.column_dimensions[chr(ord("A") + j - 1)].width = l
    ws.row_dimensions[ligne].height = 30
    for i, valeurs in enumerate(lignes, start=ligne + 1):
        for j, v in enumerate(valeurs, start=1):
            c = ws.cell(i, j, v)
            c.border = CADRE
            c.alignment = Alignment(vertical="top")  # une ligne par enregistrement, comme une vraie liste
            if (i - ligne) in changees:
                c.fill = CHANGE
    ws.freeze_panes = ws.cell(ligne + 1, 1)
    ws.auto_filter.ref = f"A{ligne}:{chr(ord('A') + len(entetes) - 1)}{ligne + len(lignes)}"
    ws.print_title_rows = f"{ligne}:{ligne}"


def revisions(wb, lignes):
    ws = wb.create_sheet("Révisions")
    tableau(ws, 1, ["Rév.", "Date", "Objet de la révision", "Établi", "Vérifié", "Approuvé"], lignes, [7, 12, 52, 14, 14, 14])


def notes(wb, textes):
    ws = wb.create_sheet("Notes")
    ws.column_dimensions["A"].width = 6
    ws.column_dimensions["B"].width = 110
    ws["A1"] = "Notes"
    ws["A1"].font = Font(bold=True, size=12, color=BLEU)
    for i, t in enumerate(textes, start=1):
        ws.cell(i + 1, 1, i)
        ws.cell(i + 1, 2, t).alignment = Alignment(wrap_text=True)


# ----------------------------------------------------------------------------- Liste des moteurs
def liste():
    wb = Workbook()
    ws = wb.active
    ws.title = "Liste moteurs"
    entetes = ["Tag", "Désignation", "Type", "Service", "P&ID", "Qté", "Puissance (kW)", "Tension (V)", "Démarrage",
               "Zone ATEX", "Statut", "Remarque"]
    lignes = [
        ["M-901A", "Moteur de pompe d'eau brute, ligne A", "Moteur", "Pompe P-901A", "E200-PID-101", 1, 30, 400, "Variateur", "Non classée", "Actif", ""],
        ["M-901B", "Moteur de pompe d'eau brute, ligne B", "MOTEUR", "Pompe P-901B", "E200-PID-101", 1, 30, 400, "Variateur", "Non classée", "Actif", "Secours de M-901A"],
        ["M-903A", "Moteur de pompe de lavage des filtres, A", "Moteur", "Pompe P-903A", "E200-PID-104", 1, 22, 400, "Direct", "Non classée", "Actif", ""],
        ["M-903B", "Moteur de pompe de lavage des filtres, B", "Moteur", "Pompe P-903B", "E200-PID-104", 1, 22, 400, "Direct", "Non classée", "Actif", ""],
        ["M-905", "Moteur du surpresseur d'air de lavage", "Moteur", "Surpresseur K-905", "E200-PID-104", 1, 37, 400, "Démarreur progressif", "Non classée", "Actif", "Capot acoustique fourni avec le surpresseur"],
        ["M-907A", "Moteur d'agitateur du floculateur 1", "Moteur", "Agitateur A-907A", "E200-PID-102", 1, 5.5, 400, "Variateur", "Non classée", "Actif", ""],
        ["M-907B", "Moteur d'agitateur du floculateur 2", "Moteur", "Agitateur A-907B", "E200-PID-102", 1, 5.5, 400, "Variateur", "Non classée", "Actif", ""],
        ["M-909", "Moteur de pompe de reprise d'eau traitée", "Moteur", "Pompe P-909", "E200-PID-106", 1, 45, 400, "Variateur", "Non classée", "Rév. B", "Puissance portée de 37 à 45 kW (note de calcul rév. B)"],
        ["M-901A", "Moteur de pompe d'eau brute, ligne A", "Moteur", "Pompe P-901A", "E200-PID-101", 1, 30, 400, "Variateur", "Non classée", "Doublon", "Ligne recopiée par erreur à la fusion des listes"],
        ["M-902", "Pompe doseuse d'hypochlorite", "Pompe doseuse", "Dosage chlore X-902", "E200-PID-105", 1, 0.37, 230, "Direct", "Non classée", "À vérifier", "Équipement complet du fournisseur de dosage, pas un moteur à acheter"],
        ["M-911", "", "Moteur", "Ventilation du local électrique", "E200-PID-110", 1, 1.1, 400, "Direct", "Non classée", "À compléter", "Désignation à compléter par l'électricité"],
    ]
    cartouche(ws, "LISTE DES MOTEURS ÉLECTRIQUES BT", "DEMO-E200-LST-001", "B", "18/11/2026", len(entetes))
    tableau(ws, 8, entetes, lignes, [10, 40, 14, 28, 15, 6, 11, 9, 19, 12, 12, 66], changees=(8, 9, 10, 11))
    types = DataValidation(type="list", formula1='"Moteur,Pompe,Ventilateur,Réducteur,Instrument,Autre"', allow_blank=True,
                           showErrorMessage=False)  # proposée, pas imposée : la liste reçue peut contenir autre chose
    ws.add_data_validation(types)
    types.add("C9:C200")
    for ligne in ws.iter_rows(min_row=9, min_col=7, max_col=7):
        for c in ligne:
            c.number_format = "0.0#"
    revisions(wb, [["A", "28/10/2026", "Première émission, pour revue interne", "L. T.", "M. G.", "M. J."],
                   ["B", "18/11/2026", "Fusion avec la liste de l'électricité ; M-909 portée à 45 kW (en jaune : lignes modifiées)", "L. T.", "M. G.", "M. J."]])
    notes(wb, ["Un tag par moteur ; le tag de l'équipement entraîné est donné dans la colonne Service.",
               "Puissances à l'arbre, selon les notes de calcul hydrauliques de la révision en vigueur.",
               "Les moteurs sont achetés par package (MOT-01) ; les équipements complets de fournisseurs (dosage, ventilation) n'y entrent pas.",
               "Les lignes en jaune ont changé à la révision B ; elles sont à relire avant import dans Phoenix."])
    wb.save("presentation/demo/liste_E200.xlsx")


# ----------------------------------------------------------------------------- Fiche technique des moteurs BT
def datasheet():
    wb = Workbook()
    ws = wb.active
    ws.title = "Datasheet"
    cartouche(ws, "FICHE TECHNIQUE · MOTEURS ASYNCHRONES BASSE TENSION", "DEMO-E200-DS-MOT-001", "B", "18/11/2026", 4)
    ws["A6"] = "Repères concernés : M-901A et M-901B (pompes d'eau brute)"
    ws["A6"].font = Font(italic=True)
    sections = [
        ("1. Conditions de service", [
            ("Machine entraînée", "Pompe centrifuge, couple quadratique", ""),
            ("Service", "S1, fonctionnement continu", "IEC 60034-1"),
            ("Installation", "Intérieur, local de pompage ventilé", ""),
            ("Température ambiante maximale", "40 °C", "Minimum 5 °C, local hors gel"),
            ("Altitude", "< 1 000 m", ""),
            ("Zone ATEX", "Non classée", "Local hors zone"),
        ]),
        ("2. Caractéristiques électriques", [
            ("Puissance nominale", "30 kW", "Puissance à l'arbre"),
            ("Tension d'alimentation", 400, "V, réseau TN-S"),
            ("Fréquence", "50 Hz", ""),
            ("Nombre de pôles", 4, ""),
            ("Vitesse de rotation", "1 475 rpm", "Nominale, à 50 Hz"),
            ("Classe de rendement (IE)", "IE3", "IEC 60034-30-1 ; IE4 accepté"),
            ("Mode de démarrage", "Variateur de fréquence (fourni par l'électricité)", "Roulement côté opposé isolé"),
            ("Classe d'isolation", "F", "Échauffement classe B"),
            ("Protection thermique", "3 sondes PTC dans le bobinage", ""),
        ]),
        ("3. Construction", [
            ("Carcasse", "IEC 200L, fonte", ""),
            ("Forme de construction", "IM B3", "Pattes, arbre horizontal"),
            ("Indice de protection (IP)", "IP66", "IEC 60034-5"),
            ("Mode de refroidissement", "IC 411", ""),
            ("Roulements", "À billes, regraissables", "Durée L10h ≥ 40 000 h"),
            ("Boîte à bornes", "En haut, entrées M40", ""),
            ("Résistances de réchauffage", "230 V", "Si arrêt prolongé"),
        ]),
        ("4. Finition et essais", [
            ("Système de peinture (ISO 12944)", "C4", "Durabilité H"),
            ("Épaisseur du système de peinture", "160 µm", "Épaisseur sèche minimale"),
            ("Teinte", "RAL 5010", ""),
            ("Essais", "Essais individuels IEC 60034-1, procès-verbal par moteur", ""),
            ("Documents", "Fiche technique remplie, plan d'encombrement, notice, déclaration UE", "Selon la lettre RFQ"),
        ]),
    ]
    ligne = 8
    for j, (t, l) in enumerate(zip(["N°", "Caractéristique", "Valeur exigée", "Remarque / référence"], [6, 38, 46, 40]), start=1):
        c = ws.cell(ligne, j, t)
        c.font, c.fill, c.border = Font(bold=True, color="FFFFFF"), ENTETE, CADRE
        ws.column_dimensions[chr(ord("A") + j - 1)].width = l
    numero = 0
    for titre, lignes in sections:
        ligne += 1
        ws.merge_cells(start_row=ligne, start_column=1, end_row=ligne, end_column=4)
        c = ws.cell(ligne, 1, titre)
        c.font, c.fill = Font(bold=True, color=BLEU), SECTION
        for libelle, valeur, remarque in lignes:
            ligne += 1
            numero += 1
            for j, v in enumerate([numero, libelle, valeur, remarque], start=1):
                c = ws.cell(ligne, j, v if v != "" else None)
                c.border = CADRE
                c.alignment = Alignment(wrap_text=True, vertical="top", horizontal="left")
            ws.cell(ligne, 3).fill = CLAIR
    ws.freeze_panes = "A9"
    ws.print_title_rows = "8:8"
    revisions(wb, [["A", "28/10/2026", "Première émission", "L. T.", "M. G.", "M. J."],
                   ["B", "18/11/2026", "Peinture portée de C3 à C4 (local humide) ; IE4 accepté", "L. T.", "M. G.", "M. J."]])
    notes(wb, ["Valeurs exigées par Bômi pour les deux moteurs des pompes d'eau brute ; le fournisseur complète sa propre fiche technique.",
               "Toute valeur différente est signalée comme écart dans l'offre.",
               "Document fictif, créé pour la démonstration de l'application Phoenix."])
    wb.save("presentation/demo/datasheet_E200.xlsx")


if __name__ == "__main__":
    liste()
    datasheet()
    print("ok : liste_E200.xlsx et datasheet_E200.xlsx")
