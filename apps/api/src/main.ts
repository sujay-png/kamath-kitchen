import 'dotenv/config';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { databaseLabel, loadEnv } from './config/env.js';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule.forRoot(env));
  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  app.enableShutdownHooks();
  await app.listen(env.PORT);
  Logger.log(`API listening on http://localhost:${env.PORT}`, 'Bootstrap');
  Logger.log(`Database: ${databaseLabel(env.DATABASE_URL)}`, 'Bootstrap');
}

void bootstrap();
