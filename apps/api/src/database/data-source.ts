import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { Environment } from '@/common/enums/environment.enum.js';
import { validateDatabaseEnv } from '@/config/env.validation.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

// Entry point for the TypeORM CLI (migration:generate/run/revert), used from the
// compiled `dist/database/data-source.js`. It validates only the PostgreSQL variables, so
// the CLI runs with database credentials alone (JWT and Redis settings are not needed).
// NODE_ENV is not required either. With NODE_ENV=test it ignores `.env`, like the app
// module does: a test run passes every variable explicitly and must not pick up values
// from the developer's file.
if (process.env.NODE_ENV !== Environment.TEST && existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default new DataSource(
  buildTypeOrmOptions(validateDatabaseEnv(process.env)),
);
