# Fichiers Excel fictifs de la démonstration du 22/11 (import de liste et de datasheet, E-152). Lancer depuis la racine du dépôt.
from openpyxl import Workbook
wb = Workbook(); ws = wb.active; ws.title = "Composants"
for l in [["Liste des moteurs E200"], ["Tag", "Désignation", "Type"], ["M-901A", "Moteur de pompe 30 kW, ligne A", "Moteur"],
          ["M-901B", "Moteur de pompe 30 kW, ligne B", "MOTEUR"], ["M-901A", "Doublon", "Moteur"], ["M-902", "Pompe doseuse", "Pompe inconnue"], [None, "", "Moteur"]]:
    ws.append(l)
wb.save("presentation/demo/liste_E200.xlsx")
wb = Workbook(); ws = wb.active; ws.title = "Datasheet"
for l in [["Caractéristique", "Valeur"], ["Puissance nominale (kW)", "30 kW"], ["Indice de protection", "IP66"], ["Classe de rendement (IE)", "IE3"], ["Tension d'alimentation", 400]]:
    ws.append(l)
wb.save("presentation/demo/datasheet_E200.xlsx")
print("ok")
