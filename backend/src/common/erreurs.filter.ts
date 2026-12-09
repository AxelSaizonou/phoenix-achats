import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Filtre d'erreurs unique (R-DEV-06). La base est la référence des règles : ses refus commencent
 * par « PHOENIX : ». L'utilisateur reçoit un message clair ; le message brut et le code SQL vont au
 * journal technique, avec l'identifiant du compte seulement (jamais nom ni e-mail, R-DEV-04).
 */
@Catch()
export class ErreursFilter implements ExceptionFilter {
  private readonly log = new Logger('Erreur');

  catch(e: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { utilisateur?: { id: number } }>();
    const { statut, message, code } = traduire(e);
    const trace = `${req.method} ${req.originalUrl.split('?')[0]} · compte ${req.utilisateur?.id ?? '-'} · ${statut}`;
    if (statut >= 500) this.log.error(`${trace} · ${e?.message}`, e?.stack);
    // Chaque refus d'accès est écrit, avec le préfixe stable « REFUS » : l'alerte S3 « refus en série »
    // (≥ 20 refus d'un compte en 10 min) les compte dans Log Analytics. Identifiant de compte seulement,
    // jamais nom ni e-mail (R-DEV-04) ; le motif est le message générique renvoyé à l'utilisateur.
    else if (statut === HttpStatus.UNAUTHORIZED || statut === HttpStatus.FORBIDDEN)
      this.log.warn(`REFUS ${trace}${code ? ` · ${code}` : ''} · ${String(message).slice(0, 160)}`);
    // Limitation du débit (C39) : préfixe stable « LIMITE », pour compter les comptes qui insistent (même principe que REFUS)
    else if (statut === HttpStatus.TOO_MANY_REQUESTS) this.log.warn(`LIMITE ${trace}`);
    else if (code) this.log.warn(`${trace} · ${code} · ${e?.message}`);
    res.status(statut).json({ statut, message, code });
  }
}

function traduire(e: any): { statut: number; message: string; code?: string } {
  if (e instanceof HttpException) {
    const r = e.getResponse() as any;
    const message = typeof r === 'string' ? r : Array.isArray(r?.message) ? r.message.join(' ; ') : r?.message ?? e.message;
    return { statut: e.getStatus(), message, code: r?.code };
  }
  if (e?.code && typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) {
    const brut: string = e.message ?? '';
    switch (e.code) {
      case 'P0001': // refus métier de la base
        return { statut: HttpStatus.CONFLICT, message: messageMetier(brut), code: 'REGLE_METIER' };
      case '23505':
        return { statut: HttpStatus.CONFLICT, message: messageUnicite(e), code: 'DOUBLON' };
      case '23503':
        return { statut: HttpStatus.BAD_REQUEST, message: 'Référence inconnue : un élément lié n’existe pas (ou plus).', code: 'REFERENCE_INCONNUE' };
      case '23514':
      case '23502':
        return { statut: HttpStatus.BAD_REQUEST, message: messageContrainte(e), code: 'DONNEE_INVALIDE' };
      case '22P02':
      case '22003':
      case '22007':
      case '22008':
        return { statut: HttpStatus.BAD_REQUEST, message: 'Valeur au mauvais format (nombre, date ou identifiant).', code: 'FORMAT' };
      case '42501':
        return { statut: HttpStatus.FORBIDDEN, message: 'Action refusée par la base : le compte de l’application n’a pas ce droit.', code: 'DROIT_BASE' };
      case '57014': // délai maximum dépassé (statement_timeout, 05/11)
        return { statut: HttpStatus.SERVICE_UNAVAILABLE, message: 'La base a mis trop de temps à répondre : réessayez dans un instant. Si cela se répète, prévenez l’équipe technique.', code: 'DELAI_DEPASSE' };
      case '25P03': // transaction restée inactive trop longtemps
        return { statut: HttpStatus.SERVICE_UNAVAILABLE, message: 'Opération interrompue après une trop longue attente : réessayez.', code: 'DELAI_DEPASSE' };
      case '40001':
      case '40P01':
        return { statut: HttpStatus.CONFLICT, message: 'Conflit avec une autre modification : réessayez.', code: 'CONFLIT' };
    }
  }
  if (e?.code === 'ECONNREFUSED' || e?.code === '57P01' || e?.code === '28P01' || e?.code === '3D000' || /timeout exceeded when trying to connect/i.test(e?.message ?? '')) {
    return { statut: HttpStatus.SERVICE_UNAVAILABLE, message: 'Base de données indisponible : réessayez dans un instant.', code: 'BASE_INDISPONIBLE' };
  }
  return { statut: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Erreur interne : l’équipe technique a été informée (journal technique).' };
}

/** « PHOENIX : date limite dépassée : … » → « Date limite dépassée : … » */
export function messageMetier(brut: string): string {
  const m = brut.replace(/^PHOENIX\s*:\s*/, '').trim();
  return m.charAt(0).toUpperCase() + m.slice(1);
}

function messageUnicite(e: any): string {
  const c: string = e.constraint ?? '';
  const connus: Record<string, string> = {
    projet_code_projet_key: 'Ce code projet existe déjà.',
    package_projet_id_code_package_key: 'Ce code de package existe déjà dans le projet.',
    composant_projet_id_tag_key: 'Ce tag existe déjà dans le projet.',
    composant_tag_normalise: 'Ce tag existe déjà dans le projet (majuscules, espaces et tirets ignorés).',
    alias_unique_actif: 'Cette écriture existe déjà pour ce type d’alias dans le projet.',
    document_projet_id_reference_key: 'Cette référence de document existe déjà dans le projet.',
    revision_document_document_id_indice_revision_key: 'Cet indice de révision existe déjà pour ce document.',
    rfq_package_id_key: 'Ce package a déjà sa RFQ (une RFQ par package).',
    rfq_numero_rfq_key: 'Ce numéro de RFQ existe déjà.',
    utilisateur_email_uq: 'Un compte existe déjà avec cette adresse e-mail.',
    organisation_nom_type_organisation_key: 'Cette organisation existe déjà.',
    invitation_rfq_id_email_invite_key: 'Ce contact est déjà invité sur cette RFQ.',
    offre_rfq_id_fournisseur_id_key: 'Une offre existe déjà pour ce fournisseur sur cette RFQ.',
    commande_numero_commande_key: 'Ce numéro de commande existe déjà.',
    fichier_chemin_stockage_key: 'Ce fichier a déjà été déposé à cet emplacement (même contenu).',
    critere_rfq_id_libelle_key: 'Deux critères ne peuvent pas avoir le même libellé.',
    critere_rfq_id_ordre_key: 'Deux critères ne peuvent pas avoir le même rang.',
    exigence_unique_active: 'Une exigence active existe déjà pour cette caractéristique sur ce composant.',
    decision_une_attribution: 'Une attribution est déjà validée sur cette RFQ.',
    decision_une_preselection_active: 'Une présélection est déjà validée sur cette RFQ.',
    reference_externe_unique: 'Cette référence externe existe déjà dans le projet.',
    panel_pkey: 'Ce fournisseur est déjà dans le panel.',
    affectation_pkey: 'Cette personne est déjà affectée au projet (modifier son affectation).',
    type_package_composant_pkey: 'Ce type de composant est déjà admis pour ce type de package.',
    travail_un_seul_actif: 'Un traitement est déjà en cours pour ce fichier.',
  };
  return connus[c] ?? 'Cet enregistrement existe déjà.';
}

function messageContrainte(e: any): string {
  const c: string = e.constraint ?? '';
  const connus: Record<string, string> = {
    fou_mfa_obligatoire: 'Un compte fournisseur actif doit avoir le double facteur.',
    rfq_revision_avant_attribution: 'Une révision de la RFQ est ouverte : la publier ou l’abandonner avant l’attribution (E-104).',
    projet_check: 'Clôture : la date d’installation est obligatoire.',
    decision_check: 'Un commentaire du PM est obligatoire pour demander une révision.',
    validation_check: 'Un commentaire est obligatoire en cas de refus.',
    document_check1: 'Un motif est obligatoire pour refuser un document.',
    package_check: 'Le budget minimum doit être inférieur ou égal au budget maximum.',
    exigence_check: 'Exigence incohérente : valeur manquante pour l’opérateur choisi, ou minimum supérieur au maximum.',
    // Base v1.32 · ticket #109
    exigence_tolerance_bornes: 'La tolérance est comprise entre 0 (exclu) et 50 %.',
    exigence_tolerance_hors_critique: 'Une exigence non négociable n’a pas de tolérance.',
    exigence_interne_non_critique: 'Une exigence interne ne peut pas être non négociable : le fournisseur ne la reçoit pas.',
    // Base v1.33 · ticket #109 (prix détaillé par ligne)
    ligne_prix_quantite_check: 'La quantité d’une ligne de prix doit être supérieure à zéro.',
    ligne_prix_prix_unitaire_check: 'Le prix unitaire ne peut pas être négatif.',
    ligne_prix_libelle_check: 'Chaque ligne de prix a un libellé (300 caractères au plus).',
    ligne_prix_numero_check: '500 lignes de prix au plus par version.',
  };
  if (connus[c]) return connus[c];
  if (e.code === '23502') return `Information obligatoire manquante${e.column ? ` (${e.column})` : ''}.`;
  return 'Donnée refusée par une règle de cohérence de la base.';
}
