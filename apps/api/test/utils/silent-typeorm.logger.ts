import type { Logger } from 'typeorm';

/**
 * TypeORM logger that discards everything. The e2e migration runs (global setup and
 * `SchemaMigrator`) use it so migration progress does not flood the test output. A
 * failing migration still fails the run: TypeORM throws the error to the caller.
 */
export class SilentTypeOrmLogger implements Logger {
  /** Discards a query. */
  logQuery(): void {
    // Intentionally empty: see the class comment.
  }

  /** Discards a query failure; the error is thrown to the caller anyway. */
  logQueryError(): void {
    // Intentionally empty: see the class comment.
  }

  /** Discards a slow query notice. */
  logQuerySlow(): void {
    // Intentionally empty: see the class comment.
  }

  /** Discards schema and migration progress. */
  logSchemaBuild(): void {
    // Intentionally empty: see the class comment.
  }

  /** Discards a migration failure message; the error is thrown to the caller anyway. */
  logMigration(): void {
    // Intentionally empty: see the class comment.
  }

  /** Discards any other TypeORM message. */
  log(): void {
    // Intentionally empty: see the class comment.
  }
}
