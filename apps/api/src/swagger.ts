import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  API_VERSION,
  REFRESH_TOKEN_COOKIE,
  SWAGGER_PATH,
} from './common/constants.js';
import { Environment } from './common/enums/environment.enum.js';

/** The response fields of Swagger UI's `responseInterceptor` that this module reads. */
interface InterceptedResponse {
  url: string;
  ok: boolean;
  body?: { accessToken?: unknown };
}

/**
 * Swagger UI hook that fills the "Authorize" dialog from the token endpoints, so that
 * calling `register`, `login` or `refresh` is enough to try the protected endpoints.
 *
 * Swagger UI runs it in the browser, and Nest sends it to the page as source text. It
 * must therefore stay self-contained: no imports and no variables from the module scope.
 * It is exported only to be unit tested.
 *
 * @param response - The response Swagger UI received for a "Try it out" request.
 * @returns The same response, unchanged.
 */
export function authorizeFromTokenResponse(
  response: InterceptedResponse,
): InterceptedResponse {
  const isTokenEndpoint = /\/auth\/(register|login|refresh)$/.test(
    response.url,
  );
  const accessToken = response.body?.accessToken;
  // The Swagger UI instance, which Nest exposes as `ui` on the global object.
  const ui: unknown = Reflect.get(globalThis, 'ui');
  if (
    isTokenEndpoint &&
    response.ok &&
    typeof accessToken === 'string' &&
    typeof ui === 'object' &&
    ui !== null &&
    'preauthorizeApiKey' in ui &&
    typeof ui.preauthorizeApiKey === 'function'
  ) {
    // `bearer` is the scheme name `DocumentBuilder.addBearerAuth()` uses by default.
    ui.preauthorizeApiKey('bearer', accessToken);
  }
  return response;
}

/**
 * Builds the OpenAPI document from the registered controllers and serves
 * Swagger UI at `/api/docs` and the raw document at `/api/docs-json`.
 *
 * Documentation endpoints are registered only when `nodeEnv` is `development`. In
 * `production` and `test` nothing is registered, so both paths answer 404 and the API
 * surface is not published. This is the single place that makes that decision.
 *
 * In Swagger UI the access token is filled in by the token endpoints (see
 * `authorizeFromTokenResponse`) and kept in the browser's local storage, so it survives
 * a page reload.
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

  SwaggerModule.setup(
    SWAGGER_PATH,
    app,
    () => SwaggerModule.createDocument(app, config),
    {
      swaggerOptions: {
        persistAuthorization: true,
        responseInterceptor: authorizeFromTokenResponse,
      },
    },
  );
}
