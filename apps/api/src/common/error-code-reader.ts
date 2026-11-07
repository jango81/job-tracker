import { Injectable } from '@nestjs/common';

/**
 * Reads the machine-readable code of an error (a Node.js code such as `ECONNREFUSED`
 * or a PostgreSQL SQLSTATE such as `23505`). It is neutral: it knows nothing about a
 * particular system, so Redis, HTTP and database code can share it.
 */
@Injectable()
export class ErrorCodeReader {
  /** Code returned for values that carry none, such as timeouts or plain `Error`s. */
  private static readonly UNKNOWN_CODE = 'UNKNOWN';

  /**
   * Extracts the string `code` of any value without reading its message, which may
   * contain hosts, credentials or user input. It never throws.
   *
   * @param error - Any thrown or emitted value.
   * @returns The string `code` property, or `UNKNOWN` when there is none or it cannot be read.
   */
  read(error: unknown): string {
    try {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
      ) {
        return error.code;
      }
    } catch {
      // Intentionally ignored: a throwing getter means "no code".
    }
    return ErrorCodeReader.UNKNOWN_CODE;
  }
}
