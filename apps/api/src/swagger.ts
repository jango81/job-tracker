import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  API_VERSION,
  REFRESH_TOKEN_COOKIE,
  SWAGGER_PATH,
} from './common/constants.js';
import { Environment } from './common/enums/environment.enum.js';

/**
 * Builds the OpenAPI document from the registered controllers and serves
 * Swagger UI at `/api/docs` and the raw document at `/api/docs-json`.
 *
 * Documentation endpoints are registered only when `nodeEnv` is `development`. In
 * `production` and `test` nothing is registered, so both paths answer 404 and the API
 * surface is not published. This is the single place that makes that decision.
 *
 * @param app - The Nest application, after the global prefix and versioning are set.
 * @param nodeEnv - The validated `NODE_ENV` of the running process.
 */
export function setupSwagger(
  app: INestApplication,
  nodeEnv: Environment,
): void {
  if (nodeEnv !== Environment.DEVELOPMENT) {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('Job Tracker API')
    .setDescription('REST API of the Job Tracker kanban board.')
    .setVersion(API_VERSION)
    // Access token in `Authorization: Bearer`, refresh token in an HttpOnly cookie. The
    // cookie scheme is named after the cookie, as referenced by `@ApiCookieAuth`.
    .addBearerAuth()
    .addCookieAuth(
      REFRESH_TOKEN_COOKIE,
      { type: 'apiKey' },
      REFRESH_TOKEN_COOKIE,
    )
    .build();

  SwaggerModule.setup(SWAGGER_PATH, app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
