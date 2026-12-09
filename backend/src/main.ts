import 'reflect-metadata';
import { config, espaceActif, espacesActifs, modeDeveloppement, origines } from './config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  // R-DEV-12 : seules les origines des portails appellent l'API ; jeton dans l'en-tête, pas de cookie
  app.enableCors({ origin: origines, credentials: false, allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Phoenix-Activite'], methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.useBodyParser('json', { limit: '1mb' });

  // R-DEV-13 : contrat OpenAPI généré à partir des décorateurs
  const doc = new DocumentBuilder()
    .setTitle('Phoenix API')
    .setDescription(
      `API de Phoenix (achats de composants Orvaine Industrie), espace(s) servi(s) : ${espacesActifs.join(', ')}. Séparation physique (R-DEV-05, E-93) : /api/interne (annuaire Orvaine, réseau privé) et /api/fournisseur (annuaire fournisseurs, Internet) sont deux déploiements du même code. ` +
        'Chaque requête pose le compte du jeton dans la transaction (phoenix.utilisateur_id) ; les règles métier sont appliquées par la base PostgreSQL v1.6. ' +
        'Erreurs : { statut, message, code } ; code REGLE_METIER = refus de la base, traduit en français.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  // La documentation n'est jamais servie par l'API fournisseur : exposée sur Internet, elle donnerait sans
  // jeton le plan de toutes ses routes (constat du 03/11). Elle reste sur l'API interne (VPN) et en
  // développement ; c'est le même code, donc le même contrat pour les deux portails.
  if (espaceActif('interne')) {
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc), { jsonDocumentUrl: 'api/docs/openapi.json' });
  }

  await app.listen(config.PORT, '0.0.0.0');
  const log = new Logger('Phoenix');
  log.log(`API ${espacesActifs.join(' + ')} sur le port ${config.PORT} · documentation : ${espaceActif('interne') ? '/api/docs' : 'non servie (API fournisseur)'} · authentification : ${config.AUTH_MODE} · stockage : ${config.STORAGE_MODE}`);
  if (config.ESPACE === 'tous') log.warn('ESPACE=tous : les deux espaces dans un seul processus, développement uniquement (en production : deux déploiements, R-DEV-05).');
  if (modeDeveloppement) log.warn('MODE DÉVELOPPEMENT : connexion simulée (aucune authentification réelle). Interdit en production.');
}
void bootstrap();
