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
import { NoStoreMiddleware } from './common/middleware/no-store.middleware.js';
import { OriginSecretMiddleware } from './common/middleware/origin-secret.middleware.js';
import { OriginSecretPolicy } from './common/middleware/origin-secret.policy.js';
import { ValidationExceptionFactory } from './exceptions/validation-exception-factory.js';
import { requestIdMiddleware } from './logging/request-id.js';
import { setupSwagger } from './swagger.js';

/** How long browsers may cache a CORS preflight response, in seconds. */
const CORS_PREFLIGHT_MAX_AGE_SECONDS = 600;

/**
 * Applies the HTTP pipeline shared by `main.ts` and the e2e tests, so tests run
 * against exactly the production setup. Nest logs go through pino. The order of the
 * middleware matters: the request id comes first so that every later step,
 * including body parser errors, can use it. The origin secret check follows helmet and
 * comes before CORS, body and cookie parsing, so a rejected request costs nothing.
 *
 * Trust proxy is enabled only when `ORIGIN_SECRET` is set. Behind the trusted proxy
 * (Vercel rewrites to the API), Express then takes `req.ip` from the leftmost
 * `X-Forwarded-For` entry, so rate limits and stored session IPs use the real client.
 * That header is trusted only after the origin secret check has passed: the API is
 * public, and without the secret any caller could forge it. Without the secret (local,
 * compose, CI) trust proxy stays off and `X-Forwarded-For` is ignored.
 *
 * Every response carries `Cache-Control: no-store`, set by the middleware right after the
 * request id, so errors, 404s, preflights and `/health/live` are covered too. Express ETags
 * are off, because nothing is cached to revalidate.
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
  const originSecret = app.get(OriginSecretPolicy);

  app.useLogger(app.get(Logger));
  app.use(requestIdMiddleware);
  app.use(new NoStoreMiddleware().handle);
  // ETags are useless with `no-store` (nothing is cached to revalidate), so they are off.
  app.set('etag', false);
  app.use(helmet());
  if (originSecret.isEnabled()) {
    app.set('trust proxy', true);
  }
  app.use(app.get(OriginSecretMiddleware).handle);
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
