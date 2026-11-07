import { Logger as NestLogger } from '@nestjs/common';
import type { Logger as TypeOrmLogger } from 'typeorm';
import type { TypeOrmLogSink } from '@/common/types.js';
import { PostgresErrorInspector } from './postgres-error-inspector.js';

/**
 * TypeORM logger that writes through the Nest logger (pino inside the app, the Nest
 * console logger in the TypeORM CLI, which has no DI container).
 *
 * It never logs SQL text, query parameters or driver error messages: parameters
 * carry user data (recruiter contacts, notes), and PostgreSQL messages can quote the
 * rejected input (for example `invalid input syntax for type uuid: "..."`).
 * Failures are logged with the error code and the schema object names only.
 */
export class TypeOrmPinoLogger implements TypeOrmLogger {
  /** Extracts the migration name from TypeORM's `Migration "<name>" failed, ...` message. */
  private static readonly MIGRATION_NAME_PATTERN =
    /^Migration "([^"]+)" failed/;

  constructor(
    private readonly sink: TypeOrmLogSink = new NestLogger('TypeORM'),
    private readonly inspector: PostgresErrorInspector = new PostgresErrorInspector(),
  ) {}

  /** Successful queries are not logged; the arguments are ignored. */
  logQuery(_query: string, _parameters?: unknown[]): void {
    // Intentionally empty: see the class comment.
  }

  /**
   * Logs a failed query at ERROR with the SQLSTATE and, when the driver provides
   * them, the table, column and constraint names.
   *
   * @param error - The driver error; its message is never logged.
   * @param _query - Ignored: SQL text is never logged.
   * @param _parameters - Ignored: parameters are never logged.
   */
  logQueryError(
    error: string | Error,
    _query?: string,
    _parameters?: unknown[],
  ): void {
    this.sink.error({
      msg: 'database query failed',
      errorCode: this.inspector.codeOf(error),
      ...this.inspector.locationOf(error),
    });
  }

  /**
   * Logs a slow query at WARN with its duration only.
   *
   * @param time - Execution time in milliseconds.
   * @param _query - Ignored: SQL text is never logged.
   * @param _parameters - Ignored: parameters are never logged.
   */
  logQuerySlow(time: number, _query?: string, _parameters?: unknown[]): void {
    this.sink.warn({ msg: 'slow database query', durationMs: time });
  }

  /**
   * Logs schema progress at INFO. With `synchronize` off, TypeORM only calls this
   * from the migration runner: pending and executed migration names, counts and
   * "executed successfully" lines. These hold no user data.
   *
   * @param message - TypeORM's progress message.
   */
  logSchemaBuild(message: string): void {
    this.sink.log({ msg: 'database schema', detail: message });
  }

  /**
   * Logs a failed migration at ERROR. TypeORM calls this only for failures
   * (`Migration "X" failed, error: <driver message>`); successful progress goes
   * through `logSchemaBuild`. Only the migration name is kept: the driver message can
   * quote row values in data migrations. The TypeORM CLI still prints the full error
   * to the operator's terminal.
   *
   * @param message - TypeORM's failure message.
   */
  logMigration(message: string): void {
    this.sink.error({
      msg: 'database migration failed',
      migration: TypeOrmPinoLogger.MIGRATION_NAME_PATTERN.exec(message)?.[1],
    });
  }

  /**
   * Logs a TypeORM internal message.
   *
   * @param level - TypeORM log level.
   * @param message - TypeORM's message.
   */
  log(level: 'log' | 'info' | 'warn', message: unknown): void {
    if (level === 'warn') {
      this.sink.warn({ msg: 'typeorm warning', detail: String(message) });
      return;
    }
    this.sink.log({ msg: 'typeorm message', detail: String(message) });
  }

  /**
   * Logs an error emitted by an idle pooled connection at WARN, with the error code
   * only. The default TypeORM handler prints the raw error, which can include the
   * host and user. The pool replaces the broken connection on its own.
   *
   * @param error - The error emitted by the `pg` pool.
   */
  logPoolError(error: unknown): void {
    this.sink.warn({
      msg: 'database pool error',
      errorCode: this.inspector.codeOf(error),
    });
  }
}
