import { DataSource } from 'typeorm';
import type { TestProject } from 'vitest/node';
import {
  validateEnv,
  type EnvironmentVariables,
} from '@/config/env.validation.js';
import { buildTypeOrmOptions } from '@/database/typeorm.options.js';
import { MigrationLoader } from '../utils/migration-loader.js';
import { SilentTypeOrmLogger } from '../utils/silent-typeorm.logger.js';
import { E2E_POSTGRES_DB, POSTGRES_MAINTENANCE_DB } from './e2e.constants.js';

/** A database name that is safe to put into `CREATE DATABASE` after quoting. */
const SAFE_DATABASE_NAME = /^[a-z_][a-z0-9_]*$/;

/** The PostgreSQL connection settings the provisioner needs. */
type PostgresConnectionSettings = Pick<
  EnvironmentVariables,
  | 'POSTGRES_HOST'
  | 'POSTGRES_PORT'
  | 'POSTGRES_USER'
  | 'POSTGRES_PASSWORD'
  | 'POSTGRES_DB'
  | 'POSTGRES_TLS'
>;

/**
 * Prepares the e2e database before any suite runs: creates it when it is missing and
 * applies every migration, so the tests exercise the real schema history.
 */
class E2eDatabaseProvisioner {
  constructor(
    private readonly connection: PostgresConnectionSettings,
    private readonly migrations: MigrationLoader,
  ) {}

  /** Creates the e2e database (if needed) and applies the pending migrations. */
  async provision(): Promise<void> {
    await this.ensureDatabaseExists();
    await this.runMigrations();
  }

  /** Connects to the maintenance database and creates the e2e database when it is absent. */
  private async ensureDatabaseExists(): Promise<void> {
    const name = this.connection.POSTGRES_DB;
    if (name !== E2E_POSTGRES_DB || !SAFE_DATABASE_NAME.test(name)) {
      throw new Error(`Refusing to provision unexpected database "${name}"`);
    }

    const maintenance = new DataSource({
      ...buildTypeOrmOptions({
        ...this.connection,
        POSTGRES_DB: POSTGRES_MAINTENANCE_DB,
      }),
      entities: [],
      migrations: [],
      logging: false,
      logger: new SilentTypeOrmLogger(),
    });
    await maintenance.initialize();
    try {
      const existing: unknown[] = await maintenance.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [name],
      );
      if (existing.length === 0) {
        await maintenance.query(`CREATE DATABASE "${name}"`);
      }
    } finally {
      await maintenance.destroy();
    }
  }

  /** Applies the migrations, loaded from their TypeScript sources. */
  private async runMigrations(): Promise<void> {
    const dataSource = new DataSource({
      ...buildTypeOrmOptions(this.connection),
      entities: [],
      migrations: await this.migrations.load(),
      logging: false,
      logger: new SilentTypeOrmLogger(),
    });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations({ transaction: 'each' });
    } finally {
      await dataSource.destroy();
    }
  }
}

/** Vitest global setup: runs once in the main process before the e2e suites. */
export default async function setup(project: TestProject): Promise<void> {
  const env = validateEnv(project.config.env);
  const connection: PostgresConnectionSettings = {
    POSTGRES_HOST: env.POSTGRES_HOST,
    POSTGRES_PORT: env.POSTGRES_PORT,
    POSTGRES_USER: env.POSTGRES_USER,
    POSTGRES_PASSWORD: env.POSTGRES_PASSWORD,
    POSTGRES_DB: env.POSTGRES_DB,
    POSTGRES_TLS: env.POSTGRES_TLS,
  };
  await new E2eDatabaseProvisioner(
    connection,
    new MigrationLoader(),
  ).provision();
}
