import { join } from 'node:path';
import type { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions.js';
import { DATABASE_CONNECT_TIMEOUT_MS } from '../common/constants.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { TypeOrmPinoLogger } from './typeorm.logger.js';

/**
 * Builds the TypeORM options shared by the Nest app and the TypeORM CLI.
 *
 * Paths point at compiled `.js` files, so both the app and the CLI run against `dist/`.
 * Schema changes go through migrations only: `synchronize` and `migrationsRun` stay off.
 * TypeORM's built-in console logging is disabled because it prints SQL with its
 * parameters; `TypeOrmPinoLogger` logs failures without them. Idle pool errors go
 * through the same logger instead of TypeORM's default handler, which prints the raw
 * error (host, user).
 *
 * @param env - Validated configuration; only the connection string is used.
 * @returns PostgreSQL data source options.
 */
export function buildTypeOrmOptions(
  env: Pick<EnvironmentVariables, 'DATABASE_URL'>,
): PostgresDataSourceOptions {
  const logger = new TypeOrmPinoLogger();
  return {
    type: 'postgres',
    url: env.DATABASE_URL,
    synchronize: false,
    migrationsRun: false,
    entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
    migrations: [join(import.meta.dirname, 'migrations', '*.js')],
    logging: false,
    logger,
    connectTimeoutMS: DATABASE_CONNECT_TIMEOUT_MS,
    poolErrorHandler: (error: unknown) => logger.logPoolError(error),
  };
}
