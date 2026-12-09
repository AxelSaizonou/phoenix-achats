// Liste les routes réellement enregistrées par l'API (et non celles documentées dans OpenAPI, qu'un
// décorateur peut masquer). Démarre le module Nest sans écouter de port ni toucher la base, puis lit
// le routeur Express. Lancé par routes.test.mjs avec l'environnement de l'espace à tester ;
// écrit la liste en JSON sur la sortie standard : [{ methode, chemin }, ...].
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module.js');

const app = await NestFactory.create(AppModule, { logger: false });
app.setGlobalPrefix('api'); // même préfixe que main.ts
await app.init();

const express = app.getHttpAdapter().getInstance();
const pile = (express.router ?? express._router).stack;
const routes = [];
for (const couche of pile) {
  if (!couche.route) continue;
  for (const [methode, active] of Object.entries(couche.route.methods)) {
    if (active && methode !== '_all') routes.push({ methode: methode.toUpperCase(), chemin: couche.route.path });
  }
}
await app.close();
process.stdout.write(JSON.stringify(routes));
