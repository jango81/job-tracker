import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { EnvironmentVariables } from './config/env.validation.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Logs produced before configureApp switches to pino are buffered, not lost.
    bufferLogs: true,
    // Parsers are registered by configureApp with an explicit size limit.
    bodyParser: false,
  });
  configureApp(app);
  app.enableShutdownHooks();

  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);

  app.get(Logger).log({
    msg: 'application started',
    port,
    nodeEnv: config.get('NODE_ENV', { infer: true }),
  });
}

await bootstrap();
