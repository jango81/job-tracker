import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import {
  API_PREFIX,
  API_VERSION,
  BODY_SIZE_LIMIT,
  REQUEST_ID_HEADER,
} from './common/constants.js';
import type { EnvironmentVariables } from './config/env.validation.js';
import { ValidationExceptionFactory } from './exceptions/validation-exception-factory.js';
import { requestIdMiddleware } from './logging/request-id.js';
import { setupSwagger } from './swagger.js';

/** How long browsers may cache a CORS preflight response, in seconds. */
const CORS_PREFLIGHT_MAX_AGE_SECONDS = 600;

/**
 * Applies the HTTP pipeline shared by `main.ts` and the e2e tests, so tests run
 * against exactly the production setup. Nest logs go through pino. The order of the
 * middleware matters: the request id comes first so that every later step,
 * including body parser errors, can use it.
 *
 * The API accepts JSON bodies only. Create the app with `bodyParser: false`, so the
 * size-limited JSON parser registered here is the only one and Nest does not add its
 * defaults (which include a urlencoded parser).
 *
 * Cookies are parsed for the refresh token cookie of the auth endpoints.
 *
 * Swagger UI and the OpenAPI document are served in `development` only (see `setupSwagger`).
 *
 * @param app - The Nest Express application, before `init()` / `listen()`.
 */
export function configureApp(app: NestExpressApplication): void {
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.enableCors({
    origin: config.get('CORS_ORIGIN', { infer: true }),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER],
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  });
  app.useBodyParser('json', { limit: BODY_SIZE_LIMIT });
  // Unsigned cookies: the only cookie is the refresh token, which is random and
  // checked against its stored hash, so a signature would add nothing.
  app.use(cookieParser());
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });
  const validationFactory = app.get(ValidationExceptionFactory);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => validationFactory.create(errors),
    }),
  );
  setupSwagger(app, config.get('NODE_ENV', { infer: true }));
}
