import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DataSource, type MigrationInterface } from 'typeorm';
import type { TestProject } from 'vitest/node';
import {
  validateEnv,
  type EnvironmentVariables,
} from '@/config/env.validation.js';
import { buildTypeOrmOptions } from '@/database/typeorm.options.js';
import { E2E_POSTGRES_DB, POSTGRES_MAINTENANCE_DB } from './e2e.constants.js';

/** Directory of the TypeORM migrations, as TypeScript sources. */
const MIGRATIONS_DIRECTORY = join(
  import.meta.dirname,
  '..',
  '..',
  'src',
  'database',
  'migrations',
);

/** A database name that is safe to put into `CREATE DATABASE` after quoting. */
const SAFE_DATABASE_NAME = /^[a-z_][a-z0-9_]*$/;

/** A migration class as TypeORM expects it in the `migrations` option. */
type MigrationClass = new () => MigrationInterface;

/** The PostgreSQL connection settings the provisioner needs. */
type PostgresConnectionSettings = Pick<
  EnvironmentVariables,
  | 'POSTGRES_HOST'
  | 'POSTGRES_PORT'
  | 'POSTGRES_USER'
  | 'POSTGRES_PASSWORD'
  | 'POSTGRES_DB'
>;

/**
 * Prepares the e2e database before any suite runs: creates it when it is missing and
 * applies every migration, so the tests exercise the real schema history.
 */
class E2eDatabaseProvisioner {
  constructor(private readonly connection: PostgresConnectionSettings) {}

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
      migrations: await this.loadMigrations(),
    });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations({ transaction: 'each' });
    } finally {
      await dataSource.destroy();
    }
  }

  /**
   * Imports every migration file. The production options point at compiled `.js` files,
   * which do not exist while Vitest runs the sources.
   */
  private async loadMigrations(): Promise<MigrationClass[]> {
    const files = (await readdir(MIGRATIONS_DIRECTORY))
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .toSorted();
    const modules = await Promise.all(
      files.map((file) => this.importModule(join(MIGRATIONS_DIRECTORY, file))),
    );
    return modules.flatMap((module) =>
      Object.values(module).filter(
        (value): value is MigrationClass => typeof value === 'function',
      ),
    );
  }

  /** Imports one module by path and returns its exports. */
  private async importModule(path: string): Promise<object> {
    const module: unknown = await import(pathToFileURL(path).href);
    if (typeof module !== 'object' || module === null) {
      throw new Error(`Migration module ${path} has no exports`);
    }
    return module;
  }
}

/** Vitest global setup: runs once in the main process before the e2e suites. */
export default async function setup(project: TestProject): Promise<void> {
  const env = validateEnv(project.config.env);
  await new E2eDatabaseProvisioner({
    POSTGRES_HOST: env.POSTGRES_HOST,
    POSTGRES_PORT: env.POSTGRES_PORT,
    POSTGRES_USER: env.POSTGRES_USER,
    POSTGRES_PASSWORD: env.POSTGRES_PASSWORD,
    POSTGRES_DB: env.POSTGRES_DB,
  }).provision();
}
