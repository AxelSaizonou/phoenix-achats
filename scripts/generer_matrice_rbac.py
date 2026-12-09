"""Génère database/Phoenix_Matrice_RBAC_v1.2.xlsx à partir de database/Phoenix_BDD_v1.41.sql (matrice des droits).

Pourquoi : la matrice Excel était tenue à la main et a pris du retard sur la base (v1.0 du
20/10 contre droits v1.1 du 03/11). Désormais le script SQL est la seule source des droits ;
l'Excel en est une vue lisible, régénérée par cette commande :
    python scripts/generer_matrice_rbac.py
Les libellés et conditions viennent de la matrice d'origine (archive/docs/Phoenix_Matrice_RBAC_V1.xlsx,
non modifiée), corrigés par CORRECTIONS ci-dessous pour les décisions postérieures au 20/10.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

RACINE = Path(__file__).resolve().parent.parent
SQL = RACINE / "database" / "Phoenix_BDD_v1.41.sql"
ORIGINE = RACINE / "archive" / "docs" / "Phoenix_Matrice_RBAC_V1.xlsx"
SORTIE = RACINE / "database" / "Phoenix_Matrice_RBAC_v1.2.xlsx"
ROLES = ["ING", "PM", "SAV", "ADM", "FOU"]
NIVEAUX = ["PUBLIC", "RESTRICTED", "CONFIDENTIAL", "SECRET"]

# Actions ajoutées par la v1.1 (libellés), et user story de chaque action (US v2.0)
NOUVELLES = {
    "DATASHEET_VALIDER": ("Documents", "Valider une révision de datasheet (auteur, vérificateur, approbateur)", "Trois personnes distinctes ; une nouvelle révision n'hérite pas de la validation"),
    "DEROGATION_ACCORDER": ("Décision", "Accorder la dérogation écrite qui permet de retenir une offre incomplète", "Plafond de classification à confirmer par le pôle Cyber (Cyber 17)"),
    "PROJET_CLOTURER": ("Structure", "Clôturer un projet, le reprendre s'il est archivé", "Date d'installation obligatoire ; archivage posé par Phoenix seul"),
    "COMPTE_ANONYMISER": ("Comptes et accès", "Anonymiser un compte fournisseur à la fin de la relation (RGPD)", "Nom, prénom et e-mail effacés ; journal intact"),
}
US = {
    "COMPTE_INTERNE_GERER": "US-25", "COMPTE_FOU_INVITER": "US-06, US-07", "AFFECTATION_GERER": "US-25",
    "REFERENCE_GERER": "US-30", "JOURNAL_CONSULTER": "US-26", "PROJET_CREER": "US-01", "PACKAGE_GERER": "US-01, US-04",
    "COMPOSANT_GERER": "US-02, US-28, US-32", "DOCUMENT_DEPOSER": "US-03", "DOCUMENT_LIRE": "US-03, US-08, US-24",
    "EXPORT_PACKAGE": "US-27", "DOC_FINAL_DEPOSER": "US-22, US-23", "DOC_FINAL_VALIDER": "US-23", "PANEL_GERER": "US-04",
    "RFQ_CONSTITUER": "US-05", "POIDS_FIXER": "US-05, US-16", "RFQ_PUBLIER": "US-06", "RFQ_CONSULTER": "US-08",
    "OFFRE_DEPOSER": "US-10, US-18", "OFFRE_LIRE": "US-10, US-12", "OFFRE_STATUT": "US-13, US-17", "EXTRACTION_VALIDER": "US-11",
    "PRIX_NORMALISE": "US-16", "NOTER": "US-16", "CLASSEMENT_LIRE": "US-16", "PRESELECTION_PROPOSER": "US-16",
    "PRESELECTION_VALIDER": "US-17", "ATTRIBUTION_PROPOSER": "US-19", "ATTRIBUTION_VALIDER": "US-19",
    "COMMANDE_ENREGISTRER": "US-20", "COMMANDE_LIRE": "US-20, US-21, US-24", "MSG_GENERAL": "US-09", "MSG_PRIVE": "US-13, US-14",
    "MSG_INTERNE": "US-15", "SAV_CONSULTER": "US-24", "ENVOI_IA_EXTERNE": "aucune (hors V1)",
    "DATASHEET_VALIDER": "US-29", "DEROGATION_ACCORDER": "US-19", "PROJET_CLOTURER": "US-33", "COMPTE_ANONYMISER": "US-34",
}
# Droit ajouté en v1.2 (05/11) sur une action qui existait déjà
AJOUT_V12 = {"AFFECTATION_GERER": "Le PM affecte et retire les ingénieurs et le SAV de son projet (E-109, droits v1.2)"}
# Conditions à réécrire depuis le 20/10 (décision entre parenthèses)
CORRECTIONS = {
    "AFFECTATION_GERER": "ADM : tous les projets, tous les rôles. PM (droits v1.2, E-109) : son projet seulement, ingénieurs et SAV ; jamais un autre PM ni sa propre affectation (règle de la base)",
    "COMPTE_FOU_INVITER": "ING / PM : fournisseur du panel du package, à la publication ; MFA obligatoire ; l'ADM n'invite plus (droits v1.1)",
    "COMPOSANT_GERER": "Projet affecté ; référence générée par Phoenix (E-97) ; tag client facultatif, unique dans le projet quand il existe (E-98)",
    "DOCUMENT_DEPOSER": "Référence générée, famille en fin (E-97) ; la révision précédente est conservée ; quarantaine jusqu'au verdict antivirus",
    "POIDS_FIXER": "Total = 100 % ; modifiables après le dépôt des offres, figés à la première note (E-99)",
    "RFQ_PUBLIER": "Dossier complet pour la phase « offre » et au bon format ; datasheets approuvées ; poids non exigés à ce stade (E-99, E-100)",
    "OFFRE_DEPOSER": "FOU invité seulement : avant la date limite, ensuite sur demande. ING et PM retirés le 03/11 (droits v1.1 ; V-12 non validé, Cyber 19)",
    "PRESELECTION_PROPOSER": "Dérogation écrite si l'offre est incomplète (droit DEROGATION_ACCORDER)",
    "ATTRIBUTION_PROPOSER": "Dérogation écrite si l'offre est incomplète (droit DEROGATION_ACCORDER)",
    "ENVOI_IA_EXTERNE": "Aucun rôle en V1 (droits v1.1, D-02) ; après la V1 : jamais au-delà de RESTRICTED (P-05)",
    "SAV_CONSULTER": "Recherche universelle (E-85) ; sans prix, budget, offres non retenues ni évaluations ; projets archivés compris",
}


def lire_droits_sql():
    texte = SQL.read_text(encoding="utf-8")
    debut = texte.index("INSERT INTO permission")
    ins = texte[debut:texte.index("ON CONFLICT", debut)]
    droits = {(r, a): (None if n == "NULL" else n.strip("'"))
              for r, a, n in re.findall(r"\('(\w+)','(\w+)',(NULL|'\w+')\)", ins)}
    debut = texte.index("DELETE FROM permission")
    sup = texte[debut:texte.index("ENABLE TRIGGER", debut)]
    retires = set(re.findall(r"\('(\w+)','(\w+)'\)", sup))
    for k in retires:
        droits.pop(k, None)
    attendu = int(re.search(r"(\d+) droits attendus", texte).group(1))
    if len(droits) != attendu:
        sys.exit(f"Lecture du SQL : {len(droits)} droits au lieu de {attendu}")
    return droits, retires


def lire_origine():
    wb = load_workbook(ORIGINE, data_only=True)
    ws = wb["N3 Permissions"]
    actions, statut = {}, {}
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row[0]:
            continue
        code = row[0]
        actions[code] = {"domaine": row[1], "libelle": row[2], "condition": row[8], "controle": row[9]}
        for i, r in enumerate(ROLES):
            statut[(r, code)] = row[3 + i]
    return wb, actions, statut


def main():
    droits, retires = lire_droits_sql()
    origine, actions, statut0 = lire_origine()
    for code, (dom, lib, cond) in NOUVELLES.items():
        actions[code] = {"domaine": dom, "libelle": lib, "condition": cond, "controle": "Base v1.7 et API (testé)"}
    for code, cond in CORRECTIONS.items():
        actions[code]["condition"] = cond
    for a in actions.values():
        a["controle"] = (a["controle"] or "").replace("Base v1.2", "Base v1.7")
    codes_sql = {a for _, a in droits} | {a for _, a in retires}
    ordre = [c for c in actions if c in codes_sql or c == "ENVOI_IA_EXTERNE"]
    manquantes = codes_sql - set(ordre)
    if manquantes:
        sys.exit(f"Actions du SQL sans libellé : {sorted(manquantes)}")
    # Regrouper par domaine dans l'ordre d'origine
    domaines = list(dict.fromkeys(actions[c]["domaine"] for c in ordre))
    ordre = [c for d in domaines for c in ordre if actions[c]["domaine"] == d]

    def statut(r, c):
        if (r, c) not in droits:
            return "—"
        s0 = statut0.get((r, c))
        return "C" if s0 == "C" else "A"

    wb = Workbook()
    gras, titre = Font(bold=True), Font(bold=True, size=14)
    entete = PatternFill("solid", fgColor="1F2A33")
    blanc = Font(bold=True, color="FFFFFF")
    fin = Side(style="thin", color="C9CDD1")
    cadre = Border(bottom=fin)
    couleurs = {"A": "DCEBDD", "C": "FFF1C2", "—": "FFFFFF"}
    nouveau = PatternFill("solid", fgColor="F3D9CB")

    def table(ws, lignes, largeurs):
        for i, ligne in enumerate(lignes, 1):
            ws.append(ligne)
            for j, _ in enumerate(ligne, 1):
                c = ws.cell(row=ws.max_row, column=j)
                c.alignment = Alignment(wrap_text=True, vertical="top")
                c.border = cadre
                if i == 1:
                    c.fill, c.font = entete, blanc
        for j, w in enumerate(largeurs, 1):
            ws.column_dimensions[get_column_letter(j)].width = w
        ws.freeze_panes = ws.cell(row=ws.max_row - len(lignes) + 2, column=1)

    # 1. Lisez-moi
    ws = wb.active
    ws.title = "Lisez-moi"
    ws.append(["Phoenix — Matrice des droits (RBAC) du MVP V1, en 3 niveaux"])
    ws["A1"].font = titre
    lignes_lm = [
        ("Version", "1.2 du 05/11/2026, générée par scripts/generer_matrice_rbac.py depuis database/Phoenix_BDD_v1.11.sql (matrice des droits). Ne pas modifier à la main : corriger le SQL, puis relancer le script."),
        ("Remplace", "Matrice v1.1 du 03/11/2026 (archive/docs/cyber/Phoenix_Matrice_RBAC_v1.1.xlsx) ; à l’origine, la matrice v1.0 du 20/10/2026 (archive/docs/Phoenix_Matrice_RBAC_V1.xlsx, conservée telle quelle)."),
        ("Ce qui a changé", "v1.2 du 05/11 : le PM reçoit AFFECTATION_GERER sur son projet (E-109, réunion du 04/11), 69 droits au total ; à valider par le pôle Cyber (Questions v3.19). v1.1 du 03/11 : 7 corrections du pôle Cyber validées le 03/11 : 5 droits retirés, 6 ajoutés, 68 droits (onglet « Changements »). Conditions réécrites pour les décisions E-97 à E-100 (identifiants générés, tag facultatif, grille figée à la première note, pièces par phase)."),
        ("RBAC", "Role-Based Access Control : contrôle d'accès par rôle. Les droits sont donnés à un rôle, jamais à une personne."),
        ("Niveau 1 — Groupe", "Rôle par défaut du compte = son groupe dans l'annuaire (Entra ID pour Orvaine, Entra External ID pour les fournisseurs). Onglet « N1 Groupes »."),
        ("Niveau 2 — Affectation", "Rôle effectif sur un projet (ING, PM ou SAV), posé par l'ADM, ou par le PM du projet pour ses ingénieurs et son SAV (E-109, v1.2). Un ingénieur peut être PM sur un autre projet sans second compte. Onglet « N2 Affectations »."),
        ("Niveau 3 — Droit", "(rôle, action, niveau de classification maximal), lu par l'API dans la table PERMISSION ; la base revérifie les règles métier. Onglet « N3 Droits »."),
        ("Légende", "A = autorisé · C = autorisé sous condition (colonne Condition) · — = refusé. Ligne saumon = action ajoutée en v1.1."),
        ("Classification", "PUBLIC < RESTRICTED < CONFIDENTIAL < SECRET (procédure Orvaine SEC-CLASS-001, P-05). Le fournisseur ne dépasse jamais CONFIDENTIAL. Une case vide = pas de plafond (action sans contenu classifié, ou contrôlée par la base)."),
        ("Points ouverts", "Cyber 17 : plafond de DEROGATION_ACCORDER. Cyber 18 et 18 bis : PM plafonné à CONFIDENTIAL, donc bloqué sur un projet SECRET ; refus de SECRET sur un projet à valider par le client. Cyber 20 : droit AFFECTATION_GERER du PM (v1.2) à valider. Cyber 19 et V-12 : dépôt d'une offre pour le compte d'un fournisseur (non autorisé aujourd'hui)."),
        ("Totaux", f"{len(droits)} droits · {len(ordre)} actions · 5 rôles."),
    ]
    for k, v in lignes_lm:
        ws.append([k, v])
        ws.cell(row=ws.max_row, column=1).font = gras
        ws.cell(row=ws.max_row, column=2).alignment = Alignment(wrap_text=True, vertical="top")
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 24, 120

    # 2 et 3. N1 et N2 : repris de l'origine, mises à jour ponctuelles
    for nom in ("N1 Groupes", "N2 Affectations"):
        src = origine[nom]
        lignes = [[("" if v is None else str(v)) for v in r] for r in src.iter_rows(values_only=True) if any(r)]
        lignes = [[v.replace("Base v1.2", "Base v1.7").replace("Entra External ID ou Amazon Cognito, selon le cloud retenu", "Entra External ID (Azure retenu)")
                   .replace("ORV-2026-CW200", "ORV-2026-001") for v in l] for l in lignes]
        ws = wb.create_sheet(nom)
        table(ws, lignes, [22, 24, 26, 30, 30, 30, 26][: len(lignes[0])])

    # 4. N3 Droits
    ws = wb.create_sheet("N3 Droits")
    tete = ["Code action", "Domaine", "Action"] + ROLES + ["Condition", "User stories", "Contrôlé par"] + [f"Niveau max {r}" for r in ROLES]
    lignes = [tete]
    for c in ordre:
        a = actions[c]
        lignes.append([c, a["domaine"], a["libelle"]] + [statut(r, c) for r in ROLES]
                      + [a["condition"] or "", US.get(c, ""), a["controle"]]
                      + [(droits.get((r, c)) or "") for r in ROLES])
    table(ws, lignes, [24, 16, 40, 6, 6, 6, 6, 6, 52, 16, 20, 14, 14, 14, 14, 14])
    for i, c in enumerate(ordre, 2):
        for j in range(4, 9):
            cell = ws.cell(row=i, column=j)
            cell.fill = PatternFill("solid", fgColor=couleurs[cell.value])
            cell.alignment = Alignment(horizontal="center", vertical="top")
        if c in NOUVELLES:
            for j in (1, 2, 3):
                ws.cell(row=i, column=j).fill = nouveau
    n = len(ordre) + 1
    ws.append([])
    for lib, val in (("Autorisées (A)", "A"), ("Sous condition (C)", "C"), ("Refusées (—)", "—")):
        ws.append(["", "", lib] + [f'=COUNTIF({get_column_letter(4 + k)}2:{get_column_letter(4 + k)}{n},"{val}")' for k in range(5)])
        ws.cell(row=ws.max_row, column=3).font = gras
    ws.append(["", "", "Droits chargés (A + C)"] + [f"=SUM({get_column_letter(4 + k)}{n + 2}:{get_column_letter(4 + k)}{n + 3})" for k in range(5)]
              + ["", "", f"=SUM(D{n + 5}:H{n + 5})"])
    ws.cell(row=ws.max_row, column=3).font = gras

    # 5. Séparation des tâches : reprise, corrigée
    src = origine["Séparation des tâches"]
    lignes = [[("" if v is None else str(v)) for v in r] for r in src.iter_rows(values_only=True) if any(r)]
    for l in lignes:
        if l[0].startswith("Poids de la grille"):
            l[3] = "Modifiables après le dépôt des offres, figés à la première note : personne ne les change après avoir commencé à noter (E-99)"
        if l[0].startswith("Retenir une offre incomplète"):
            l[2] = "PM, ou un ING distinct, titulaire de DEROGATION_ACCORDER"
        l[:] = [v.replace("Base v1.2", "Base v1.7") for v in l]
    lignes.append(["Validation d'une datasheet", "Auteur", "Vérificateur, puis approbateur", "Trois personnes distinctes (DV-05, à confirmer par Orvaine)", "Base v1.7 et API (testé)"])
    lignes.append(["Dépôt d'une offre", "Fournisseur seulement", "—", "Personne ne dépose pour le compte d'un fournisseur (droits v1.1, Cyber 19)", "Droits v1.1"])
    ws = wb.create_sheet("Séparation des tâches")
    table(ws, lignes, [30, 30, 30, 60, 22])

    # 6. Changements v1.0 → v1.2
    ws = wb.create_sheet("Changements")
    lignes = [["Changement", "Rôle", "Action", "Pourquoi"]]
    pourquoi = {"COMPTE_FOU_INVITER": "L'ADM n'a aucun accès métier", "ENVOI_IA_EXTERNE": "Pas d'IA en V1 (D-02)",
                "OFFRE_DEPOSER": "Un dépôt interne masquerait l'auteur réel de l'offre (V-12 non validé)"}
    for r, a in sorted(retires, key=lambda x: (x[1], x[0])):
        lignes.append(["Retiré", r, a, pourquoi.get(a, "")])
    v10 = {(r, c) for (r, c), s in statut0.items() if s in ("A", "C") and c in actions}
    for (r, a) in sorted(set(droits) - v10, key=lambda x: (x[1], x[0])):
        lignes.append(["Ajouté", r, a, (NOUVELLES.get(a, ("", "", ""))[1] or AJOUT_V12.get(a, "")) + f" ({US.get(a, '')})"])
    for c, cond in CORRECTIONS.items():
        lignes.append(["Condition réécrite", "", c, cond])
    table(ws, lignes, [20, 8, 26, 100])

    # 7. Chargement : les 69 lignes du SQL
    ws = wb.create_sheet("Chargement SQL")
    lignes = [["role_code", "action", "niveau_max"]] + [[r, a, n or ""] for (r, a), n in droits.items()]
    table(ws, lignes, [12, 26, 16])

    wb.save(SORTIE)
    print(f"Écrit : {SORTIE.relative_to(RACINE)} · {len(droits)} droits · {len(ordre)} actions · retirés {len(retires)}")


if __name__ == "__main__":
    main()
