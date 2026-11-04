import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_VERSION, SWAGGER_PATH } from './common/constants.js';

/**
 * Builds the OpenAPI document from the registered controllers and serves
 * Swagger UI at `/api/docs` and the raw document at `/api/docs-json`.
 *
 * @param app - The Nest application, after the global prefix and versioning are set.
 */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Job Tracker API')
    .setDescription('REST API of the Job Tracker kanban board.')
    .setVersion(API_VERSION)
    .build();

  SwaggerModule.setup(SWAGGER_PATH, app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
