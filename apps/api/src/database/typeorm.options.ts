import { join } from 'node:path';
import type { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions.js';
import { DATABASE_CONNECT_TIMEOUT_MS } from '@/common/constants.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { TypeOrmPinoLogger } from './typeorm.logger.js';

/**
 * Builds the TypeORM options shared by the Nest app and the TypeORM CLI.
 *
 * Paths point at compiled `.js` files, so both the app and the CLI run against `dist/`.
 * Schema changes go through migrations only: `synchronize` and `migrationsRun` stay off,
 * and TypeORM never runs `CREATE EXTENSION` on connect (`installExtensions: false`).
 * Generated uuid columns use the built-in `gen_random_uuid()` (PostgreSQL 13+), which
 * TypeORM selects with `uuidExtension: 'pgcrypto'`; no extension is needed.
 * TypeORM's built-in console logging is disabled because it prints SQL with its
 * parameters; `TypeOrmPinoLogger` logs failures without them. Idle pool errors go
 * through the same logger instead of TypeORM's default handler, which prints the raw
 * error (host, user).
 *
 * The connection is configured with separate host, port, user, password and database
 * fields rather than a connection string. When `POSTGRES_TLS` is on, the connection uses
 * TLS and the server certificate is always verified (`rejectUnauthorized: true`); when it
 * is off, the connection is plain (`ssl: false`). Certificate verification is never disabled.
 *
 * @param env - Validated configuration; only the `POSTGRES_*` variables are used.
 * @returns PostgreSQL data source options.
 */
export function buildTypeOrmOptions(
  env: Pick<
    EnvironmentVariables,
    | 'POSTGRES_HOST'
    | 'POSTGRES_PORT'
    | 'POSTGRES_USER'
    | 'POSTGRES_PASSWORD'
    | 'POSTGRES_DB'
    | 'POSTGRES_TLS'
  >,
): PostgresDataSourceOptions {
  const logger = new TypeOrmPinoLogger();
  return {
    type: 'postgres',
    host: env.POSTGRES_HOST,
    port: env.POSTGRES_PORT,
    username: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
    database: env.POSTGRES_DB,
    ssl: env.POSTGRES_TLS ? { rejectUnauthorized: true } : false,
    synchronize: false,
    migrationsRun: false,
    installExtensions: false,
    uuidExtension: 'pgcrypto',
    entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
    migrations: [join(import.meta.dirname, 'migrations', '*.js')],
    logging: false,
    logger,
    connectTimeoutMS: DATABASE_CONNECT_TIMEOUT_MS,
    poolErrorHandler: (error: unknown) => logger.logPoolError(error),
  };
}
