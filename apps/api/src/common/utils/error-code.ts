/** Fallback code for errors that carry none, such as timeouts or plain `Error`s. */
export const UNKNOWN_ERROR_CODE = 'UNKNOWN';

/**
 * Reads the machine-readable code of an error (a Node.js code such as `ECONNREFUSED`
 * or a PostgreSQL SQLSTATE such as `23505`) without touching its message, which may
 * contain hosts, credentials or user input.
 *
 * @param error - Any thrown or emitted value.
 * @returns The string `code` property, or `UNKNOWN_ERROR_CODE` when there is none.
 */
export function errorCodeOf(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return UNKNOWN_ERROR_CODE;
}
