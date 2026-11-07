import { Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { PostgresErrorCode } from './enums/postgres-error-code.enum.js';
import type { PgErrorLocation } from './interfaces/pg-error-location.interface.js';

/**
 * The single place that knows what a PostgreSQL / database error looks like: how to
 * recognize one, read its code, and tell a unique violation or a lost connection from
 * other failures. Every method accepts any value, never throws and never reads the
 * error message, which can hold SQL, hosts or user data.
 */
@Injectable()
export class PostgresErrorInspector {
  /** SQLSTATE of a unique violation, as a plain string to compare with error codes. */
  private static readonly UNIQUE_VIOLATION: string =
    PostgresErrorCode.UNIQUE_VIOLATION;

  /** SQLSTATE class 08 groups connection exceptions; codes start with this prefix. */
  private static readonly PG_CONNECTION_CLASS = '08';

  /** PostgreSQL SQLSTATE: five characters, mostly starting with a digit. */
  private static readonly SQLSTATE_PATTERN =
    /^(?:[0-9][0-9A-Z]{4}|(?:P0|XX|HV|F0)[0-9A-Z]{3})$/;

  /**
   * Properties that only database driver errors carry; they can hold SQL or parameters.
   * Generic names such as `detail` or `table` are deliberately not signals on their own.
   */
  private static readonly DRIVER_ERROR_PROPERTIES = [
    'driverError',
    'query',
    'parameters',
  ] as const;

  /** Node.js socket error codes that mean a network peer could not be reached. */
  private static readonly SOCKET_CONNECTION_ERROR_CODES = [
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EPIPE',
  ] as const;

  /** Socket codes and SQLSTATEs (outside class 08) that mean the database is unreachable. */
  private static readonly CONNECTION_ERROR_CODES: ReadonlySet<string> =
    new Set<string>([
      ...PostgresErrorInspector.SOCKET_CONNECTION_ERROR_CODES,
      PostgresErrorCode.ADMIN_SHUTDOWN,
      PostgresErrorCode.CRASH_SHUTDOWN,
      PostgresErrorCode.CANNOT_CONNECT_NOW,
      PostgresErrorCode.TOO_MANY_CONNECTIONS,
    ]);

  constructor(
    private readonly codeReader: ErrorCodeReader = new ErrorCodeReader(),
  ) {}

  /**
   * Tells whether a value is a TypeORM or database driver error: a `QueryFailedError`,
   * a `DatabaseError`, anything with a SQLSTATE code, or anything carrying driver
   * fields (`driverError`, `query`, `parameters`).
   *
   * @param error - Any thrown or emitted value.
   */
  isDatabaseError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }
    try {
      return (
        error instanceof QueryFailedError ||
        this.classNameOf(error) === 'DatabaseError' ||
        PostgresErrorInspector.DRIVER_ERROR_PROPERTIES.some(
          (property) => property in error,
        ) ||
        PostgresErrorInspector.SQLSTATE_PATTERN.test(
          this.codeReader.read(error),
        )
      );
    } catch {
      return false;
    }
  }

  /**
   * Reads the SQLSTATE or Node.js code of an error, looking into `driverError` first.
   *
   * @param error - Any thrown or emitted value.
   * @returns The code, or `UNKNOWN` when there is none or it cannot be read.
   */
  codeOf(error: unknown): string {
    try {
      const driverCode =
        typeof error === 'object' && error !== null && 'driverError' in error
          ? this.codeReader.read(error.driverError)
          : undefined;
      return driverCode !== undefined &&
        driverCode !== this.codeReader.read(undefined)
        ? driverCode
        : this.codeReader.read(error);
    } catch {
      return this.codeReader.read(undefined);
    }
  }

  /**
   * Tells whether the error is a database unique constraint violation (SQLSTATE
   * `23505`). Other kinds of errors with that code do not count.
   *
   * @param error - Any thrown or emitted value.
   */
  isUniqueViolation(error: unknown): boolean {
    return (
      this.isDatabaseError(error) &&
      this.codeOf(error) === PostgresErrorInspector.UNIQUE_VIOLATION
    );
  }

  /**
   * Tells whether the error is a unique violation of one named constraint. Use it when
   * only that constraint has a domain meaning and any other violation is a bug. The
   * name is read from the error itself (TypeORM copies the driver fields onto a
   * `QueryFailedError`).
   *
   * @param error - Any thrown or emitted value.
   * @param constraint - Exact constraint name, for example `UQ_users_email`.
   */
  isUniqueViolationOf(error: unknown, constraint: string): boolean {
    return (
      this.isUniqueViolation(error) &&
      this.locationOf(error).constraint === constraint
    );
  }

  /**
   * Tells whether the error means that the database cannot be reached: a socket error
   * such as `ECONNREFUSED`, a SQLSTATE of class 08, or a server shutdown or overload.
   * Socket codes are matched on any error on purpose, because Redis and HTTP clients
   * report lost connections with the same codes.
   *
   * @param error - Any thrown or emitted value.
   */
  isConnectionError(error: unknown): boolean {
    const code = this.codeOf(error);
    return (
      PostgresErrorInspector.CONNECTION_ERROR_CODES.has(code) ||
      code.startsWith(PostgresErrorInspector.PG_CONNECTION_CLASS)
    );
  }

  /**
   * Picks the table, column and constraint names from a driver error. These are
   * schema object names, never user data.
   *
   * @param error - Any thrown or emitted value.
   */
  locationOf(error: unknown): PgErrorLocation {
    return {
      table: this.stringField(error, 'table'),
      column: this.stringField(error, 'column'),
      constraint: this.stringField(error, 'constraint'),
    };
  }

  /** Reads the class name from the prototype; tolerates a missing constructor. */
  private classNameOf(error: object): string | undefined {
    const name: unknown = Object.getPrototypeOf(error)?.constructor?.name;
    return typeof name === 'string' ? name : undefined;
  }

  /** Reads a string property of an unknown value, if present. */
  private stringField(value: unknown, field: string): string | undefined {
    try {
      if (typeof value !== 'object' || value === null || !(field in value)) {
        return undefined;
      }
      const fieldValue: unknown = Reflect.get(value, field);
      return typeof fieldValue === 'string' ? fieldValue : undefined;
    } catch {
      return undefined;
    }
  }
}
