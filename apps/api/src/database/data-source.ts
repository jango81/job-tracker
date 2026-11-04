import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

// Entry point for the TypeORM CLI (migration:generate/run/revert), used from the
// compiled `dist/database/data-source.js`. It validates the same variables as the app.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default new DataSource(buildTypeOrmOptions(validateEnv(process.env)));
