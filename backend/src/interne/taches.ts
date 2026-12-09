import { Tx } from '../db/db.service';

/**
 * Tâches qui attendent le compte connecté (amélioration 11 du 20/11, page « Mes tâches », et « À votre attention » de la
 * vue d'ensemble). Une seule requête pour les deux écrans. Chaque tâche n'est proposée que sur les projets où le compte
 * a le rôle que la base exige pour la faire :
 *  - ING ou PM (E-150, le PM fait tout ce que fait l'ING) : valeurs extraites, révisions de document (v1.37 · N58 : selon
 *    l'étape, auteur ING ou PM, vérification par le responsable technique, approbation par le PM), écarts, alias,
 *    documents finaux, commentaires, corrections, réponses à une clarification ;
 *  - PM seul : présélection et attribution à valider, commande à enregistrer.
 * Le SAV n'a donc aucune tâche de validation (corrigé le 20/11 : « valider une révision » lui était proposé).
 * Un document illisible pour le compte (plafond du rôle, habilitation) est filtré par la base (sécurité des lignes).
 * N45 · E-160 : chaque ligne nomme l'objet en clair, code entre parenthèses (titre du document, désignation du composant).
 */
export async function mesTaches(tx: Tx, uid: number, limite: number) {
  // Un projet annulé ne compte plus et ne génère aucune tâche (E-132)
  const actif = `a.utilisateur_id = $1 AND a.actif AND a.projet_id NOT IN (SELECT projet_id FROM projet WHERE statut = 'ANNULE')`;
  const pAchat = `(SELECT a.projet_id FROM affectation a WHERE ${actif} AND a.role_code IN ('ING','PM'))`;
  const pPm = `(SELECT a.projet_id FROM affectation a WHERE ${actif} AND a.role_code = 'PM')`;
  return tx.query(
    `SELECT t.type, t.titre, t.detail, t.lien, t.le, p.projet_id, p.code_projet, p.nom AS projet_nom FROM (
       SELECT 'VALEURS' AS type, 'Valider les valeurs extraites' AS titre,
              org.nom || ' · V' || v.numero || ' · ' || count(*) || ' information(s) à valider' AS detail, '/offres/' || o.offre_id AS lien,
              max(ve.extrait_le) AS le, projet_de_rfq(o.rfq_id) AS projet_id
         FROM valeur_extraite ve JOIN version_offre v USING (version_id) JOIN offre o USING (offre_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
        WHERE projet_de_rfq(o.rfq_id) IN ${pAchat} AND ve.statut = 'A_VALIDER' AND v.version_id = derniere_version(o.offre_id)
        GROUP BY o.offre_id, o.rfq_id, org.nom, v.numero
       UNION ALL
       -- v1.37 · N58 : chaque étape n'est proposée qu'à qui peut la faire (auteur : ING ou PM ; vérification : responsable
       -- technique, ou un autre ING s'il est l'auteur ; approbation : PM) ; sans responsable technique, le PM est invité à le désigner
       SELECT 'VALIDATION', CASE WHEN x.etape = 'VERIFICATION' AND rt.uid IS NULL THEN 'Désigner le responsable technique' ELSE 'Valider une révision de document' END,
              d.titre || ' (' || d.reference || ') · rév. ' || rv.indice_revision || ' · ' || x.faites || ' / 3 étapes · '
                || CASE x.etape WHEN 'AUTEUR' THEN 'signature de l’auteur' WHEN 'VERIFICATION' THEN 'vérification' ELSE 'approbation' END,
              CASE WHEN x.etape = 'VERIFICATION' AND rt.uid IS NULL THEN '/projets/' || d.projet_id ELSE '/documents/' || d.document_id END, rv.deposee_le, d.projet_id
         FROM revision_document rv JOIN document d USING (document_id)
         CROSS JOIN LATERAL (SELECT count(*) AS faites,
                                    CASE WHEN NOT COALESCE(bool_or(v.etape = 'AUTEUR'), false) THEN 'AUTEUR'
                                         WHEN NOT COALESCE(bool_or(v.etape = 'VERIFICATION'), false) THEN 'VERIFICATION' ELSE 'APPROBATION' END AS etape
                               FROM validation v WHERE v.revision_id = rv.revision_id) x
         CROSS JOIN LATERAL (SELECT responsable_technique_de(d.projet_id) AS uid) rt
        WHERE d.projet_id IN ${pAchat} AND rv.en_vigueur AND d.origine <> 'FOURNISSEUR' AND NOT revision_validee(rv.revision_id)
          AND NOT EXISTS (SELECT 1 FROM validation v WHERE v.revision_id = rv.revision_id AND (v.decision = 'REFUSE' OR v.utilisateur_id = $1))
          AND CASE x.etape
                WHEN 'AUTEUR' THEN true
                WHEN 'VERIFICATION' THEN CASE WHEN rt.uid IS NULL THEN role_sur_projet($1, d.projet_id) = 'PM'
                                              ELSE role_sur_projet($1, d.projet_id) = 'ING'
                                                   AND (rt.uid = $1 OR EXISTS (SELECT 1 FROM validation v WHERE v.revision_id = rv.revision_id
                                                                                  AND v.etape = 'AUTEUR' AND v.utilisateur_id = rt.uid)) END
                ELSE role_sur_projet($1, d.projet_id) = 'PM' END
       UNION ALL
       SELECT 'ECART', 'Envoyer un écart au fournisseur', org.nom || ' · ' || e.clause, '/offres/' || o.offre_id || '/conformite', e.cree_le, projet_de_rfq(o.rfq_id)
         FROM ecart e JOIN version_offre v USING (version_id) JOIN offre o USING (offre_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
        WHERE projet_de_rfq(o.rfq_id) IN ${pAchat} AND e.statut = 'OUVERT'
       UNION ALL
       SELECT 'ALIAS', 'Valider une écriture à contrôler', k.designation || ' (' || COALESCE(k.tag, k.reference) || ') · ' || a.valeur || ' (' || lower(a.type_alias) || ')',
              '/composants/' || k.composant_id, a.cree_le, a.projet_id
         FROM alias_composant a JOIN composant k USING (composant_id) WHERE a.projet_id IN ${pAchat} AND a.actif AND a.statut = 'A_CONTROLER'
       UNION ALL
       SELECT 'DOC_FINAL', 'Vérifier un document final', d.titre || ' (' || d.reference || ')', '/documents/finaux', d.cree_le, d.projet_id
         FROM document d WHERE d.projet_id IN ${pAchat} AND d.origine = 'FOURNISSEUR' AND d.statut_validation = 'A_VERIFIER'
       UNION ALL
       -- Base v1.30 : la réponse du fournisseur pendant une clarification attend une lecture (dernier message privé du fournisseur)
       SELECT 'CLARIFICATION', 'Lire la réponse à la clarification', org.nom || ' · ' || r.numero_rfq,
              '/offres/' || o.offre_id || '?discussion=PRIVE-' || o.offre_id, m.envoye_le, projet_de_rfq(o.rfq_id)
         FROM offre o JOIN rfq r ON r.rfq_id = o.rfq_id JOIN organisation org ON org.organisation_id = o.fournisseur_id
         JOIN LATERAL (SELECT m.envoye_le, x.role_defaut FROM message m JOIN utilisateur x ON x.utilisateur_id = m.auteur_id
                        WHERE m.offre_id = o.offre_id AND m.canal = 'PRIVE' ORDER BY m.message_id DESC LIMIT 1) m ON m.role_defaut = 'FOU'
        WHERE projet_de_rfq(o.rfq_id) IN ${pAchat} AND o.statut = 'EN_CLARIFICATION'
       UNION ALL
       -- Commentaires (E-155) : une correction déclarée par un autre attend sa validation (quatre yeux) ; un commentaire
       -- ouvert par un autre attend une réponse. La vue suit la lecture du document (security_invoker).
       -- Base v1.31 · E-158 : une action du fournisseur n'envoie pas d'alerte (habilitations des employés, E-127) ; elle
       -- arrive ici. Son commentaire est « ouvert » par un autre ; sa réponse dans un fil d’Orvaine, « répondu », attend une
       -- lecture tant que la dernière réponse est la sienne. Fil tenu par l'ING et le PM, comme le veut la base.
       SELECT CASE WHEN c.statut = 'CORRIGE' THEN 'CORRECTION' ELSE 'COMMENTAIRE' END,
              CASE WHEN c.statut = 'CORRIGE' THEN 'Valider une correction'
                   WHEN c.statut = 'REPONDU' THEN 'Lire la réponse du fournisseur' ELSE 'Répondre à un commentaire' END,
              CASE WHEN c.visibilite = 'FOURNISSEUR' THEN fo.nom || ' · ' ELSE '' END
                || d.titre || ' (' || d.reference || ') · rév. ' || c.indice_commente
                || CASE WHEN c.statut = 'CORRIGE' THEN ' → rév. ' || c.indice_correction ELSE '' END
                || ' · ' || left(c.texte, 80) || CASE WHEN length(c.texte) > 80 THEN '…' ELSE '' END,
              '/documents/' || c.document_id || '#commentaires', COALESCE(c.corrige_le, dr.envoye_le, c.ouvert_le), c.projet_id
         FROM v_commentaires_document c JOIN document d ON d.document_id = c.document_id
         LEFT JOIN organisation fo ON fo.organisation_id = c.fournisseur_id
         LEFT JOIN LATERAL (SELECT x.role_defaut, r.envoye_le FROM reponse_commentaire r JOIN utilisateur x ON x.utilisateur_id = r.auteur_id
                             WHERE r.commentaire_id = c.commentaire_id ORDER BY r.reponse_id DESC LIMIT 1) dr ON true
        WHERE c.projet_id IN ${pAchat}
          AND ((c.statut = 'CORRIGE' AND c.corrige_par <> $1) OR (c.statut = 'OUVERT' AND c.ouvert_par <> $1)
               OR (c.statut = 'REPONDU' AND c.visibilite = 'FOURNISSEUR' AND dr.role_defaut = 'FOU'))
       UNION ALL
       SELECT 'DECISION', CASE WHEN d.statut = 'VALIDEE_ING' THEN 'Valider l’attribution' ELSE 'Valider la présélection' END,
              org.nom || ' · ' || r.numero_rfq, '/rfq/' || d.rfq_id || '/decision', d.proposee_le, projet_de_rfq(d.rfq_id)
         FROM decision d JOIN rfq r USING (rfq_id) JOIN offre o ON o.offre_id = d.offre_id JOIN organisation org ON org.organisation_id = o.fournisseur_id
        WHERE projet_de_rfq(d.rfq_id) IN ${pPm} AND ((d.type_decision = 'PRESELECTION' AND d.statut = 'PROPOSEE') OR (d.type_decision = 'ATTRIBUTION' AND d.statut = 'VALIDEE_ING'))
          AND d.proposee_par <> $1
       UNION ALL
       SELECT 'COMMANDE', 'Enregistrer la commande', org.nom || ' · ' || r.numero_rfq, '/rfq/' || r.rfq_id || '/commande', r.publiee_le, projet_de_rfq(r.rfq_id)
         FROM offre o JOIN rfq r USING (rfq_id) JOIN organisation org ON org.organisation_id = o.fournisseur_id
        WHERE projet_de_rfq(o.rfq_id) IN ${pPm} AND o.statut = 'ATTRIBUEE'
     ) t JOIN projet p ON p.projet_id = t.projet_id
     ORDER BY t.le DESC NULLS LAST LIMIT $2`,
    [uid, limite],
  );
}
