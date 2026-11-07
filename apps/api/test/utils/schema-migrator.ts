import { DataSource } from 'typeorm';
import { validateEnv } from '@/config/env.validation.js';
import { buildTypeOrmOptions } from '@/database/typeorm.options.js';
import { E2E_POSTGRES_DB } from '../setup/e2e.constants.js';
import { MigrationLoader } from './migration-loader.js';
import { SilentTypeOrmLogger } from './silent-typeorm.logger.js';

/** Table of applied migrations; it is not part of the application schema. */
const MIGRATIONS_TABLE = 'migrations';

/**
 * Drives the real migrations against the e2e database: reverts them all, applies them
 * again and lists the application tables. Used to prove that every `down` works.
 */
export class SchemaMigrator {
  private dataSource: DataSource | undefined;

  constructor(
    private readonly loader: MigrationLoader = new MigrationLoader(),
  ) {}

  /**
   * Connects to the e2e database with the migrations from the sources.
   *
   * @throws Error when the configured database is not the e2e database.
   */
  async connect(): Promise<void> {
    const env = validateEnv(process.env);
    if (env.POSTGRES_DB !== E2E_POSTGRES_DB) {
      throw new Error(`SchemaMigrator works only on "${E2E_POSTGRES_DB}"`);
    }
    this.dataSource = new DataSource({
      ...buildTypeOrmOptions(env),
      entities: [],
      migrations: await this.loader.load(),
      logging: false,
      logger: new SilentTypeOrmLogger(),
    });
    await this.dataSource.initialize();
  }

  /** Closes the connection. */
  async disconnect(): Promise<void> {
    await this.dataSource?.destroy();
  }

  /** Applies every pending migration. */
  async applyAll(): Promise<void> {
    await this.connection().runMigrations({ transaction: 'each' });
  }

  /** Reverts the applied migrations one by one, newest first, until none is left. */
  async revertAll(): Promise<void> {
    while (await this.hasAppliedMigrations()) {
      await this.connection().undoLastMigration({ transaction: 'each' });
    }
  }

  /** Names of the tables in the `public` schema, without the migrations table, sorted. */
  async applicationTables(): Promise<string[]> {
    const rows: { name: string }[] = await this.connection().query(
      `SELECT table_name AS name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name <> $1
       ORDER BY table_name`,
      [MIGRATIONS_TABLE],
    );
    return rows.map((row) => row.name);
  }

  private async hasAppliedMigrations(): Promise<boolean> {
    const rows: { count: number }[] = await this.connection().query(
      `SELECT count(*)::int AS count FROM "${MIGRATIONS_TABLE}"`,
    );
    return rows[0].count > 0;
  }

  private connection(): DataSource {
    if (this.dataSource === undefined) {
      throw new Error('SchemaMigrator is not connected');
    }
    return this.dataSource;
  }
}
