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
 * again and lists the application tables. Used to prove that every `down` works and
 * that migrations cope with states an earlier schema left behind.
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

  /**
   * Applies every pending migration.
   *
   * @param transaction - One transaction per migration, or one for the whole run (the
   *   default of the TypeORM CLI).
   */
  async applyAll(transaction: 'each' | 'all' = 'each'): Promise<void> {
    await this.connection().runMigrations({ transaction });
  }

  /** Reverts the migration TypeORM considers the last one. */
  async revertLast(): Promise<void> {
    await this.connection().undoLastMigration({ transaction: 'each' });
  }

  /** Reverts migrations, newest first, until the named one is no longer applied. */
  async revertThrough(name: string): Promise<void> {
    while ((await this.appliedMigrationNames()).includes(name)) {
      await this.revertLast();
    }
  }

  /** Names of the applied migrations, in the order they were recorded. */
  async appliedMigrationNames(): Promise<string[]> {
    const rows = await this.query<{ name: string }>(
      `SELECT name FROM "${MIGRATIONS_TABLE}" ORDER BY id`,
    );
    return rows.map((row) => row.name);
  }

  /**
   * Drops everything in the e2e database and applies every migration again, so the full
   * schema is restored whatever state a test left behind.
   */
  async restore(): Promise<void> {
    await this.connection().dropDatabase();
    await this.applyAll();
  }

  /** Runs one SQL statement on the e2e database and returns its rows. */
  async query<Row>(sql: string, parameters?: unknown[]): Promise<Row[]> {
    return this.connection().query(sql, parameters);
  }

  /** Reverts the applied migrations one by one, newest first, until none is left. */
  async revertAll(): Promise<void> {
    while (await this.hasAppliedMigrations()) {
      await this.revertLast();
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
