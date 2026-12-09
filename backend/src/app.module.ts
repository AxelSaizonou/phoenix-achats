import { Module, type Type } from '@nestjs/common';
import { espaceActif, modeDeveloppement } from './config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './auth/auth.guard';
import { DroitsService } from './auth/droits.service';
import { JetonsService } from './auth/jetons.service';
import { ConnexionDevController, SessionController } from './auth/session.controller';
import { ErreursFilter } from './common/erreurs.filter';
import { DbService } from './db/db.service';
import { FichiersService } from './fichiers/fichiers.service';
import { StockageService } from './fichiers/stockage.service';
import { TelechargementController } from './fichiers/telechargement.controller';
import { FournisseurController } from './fournisseur/fournisseur.controller';
import { AdminController, ReferentielsController } from './interne/admin.controller';
import { CommentairesController } from './interne/commentaires.controller';
import { ComposantsController } from './interne/composants.controller';
import { DocumentsController } from './interne/documents.controller';
import { EditionController } from './interne/edition.controller';
import { EditionService } from './edition/edition.service';
import { EditeurController } from './edition/editeur.controller';
import { ExportController } from './interne/export.controller';
import { MessagesController } from './interne/messages.controller';
import { OffresController } from './interne/offres.controller';
import { PilotageController } from './interne/pilotage.controller';
import { ProjetsController } from './interne/projets.controller';
import { RfqController } from './interne/rfq.controller';

// Séparation physique (R-DEV-05, décision A + B du 02/11, E-93) : chaque déploiement n'enregistre que
// les contrôleurs de son espace. Les routes de l'autre espace n'existent pas sur ce processus (404).
const communs: Type[] = [SessionController, TelechargementController];
// Connexion simulée : enregistrée seulement en AUTH_MODE=dev (interdit en production par config.ts).
const developpement: Type[] = modeDeveloppement ? [ConnexionDevController] : [];
const interne: Type[] = [
  ProjetsController,
  ComposantsController,
  DocumentsController,
  EditionController,
  EditeurController, // appelé par OnlyOffice : API interne seulement (réseau privé)
  CommentairesController,
  RfqController,
  OffresController,
  MessagesController,
  PilotageController,
  ExportController,
  AdminController,
  ReferentielsController,
];
const fournisseur: Type[] = [FournisseurController];

@Module({
  // Limitation du débit (C39) : réglage par défaut seulement ; chaque route sensible porte sa limite (@LimiteDebit)
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])],
  controllers: [...communs, ...developpement, ...(espaceActif('interne') ? interne : []), ...(espaceActif('fournisseur') ? fournisseur : [])],
  providers: [
    DbService,
    JetonsService,
    DroitsService,
    StockageService,
    FichiersService,
    EditionService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErreursFilter },
  ],
})
export class AppModule {}
