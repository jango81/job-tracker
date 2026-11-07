/** An error as written to the log by `ErrorLogSerializer`. */
export interface SerializedError {
  /** Class name of the error. */
  type: string;
  /** Sanitized message. Absent for database errors, whose messages can hold SQL or data. */
  message?: string;
  /** Node.js error code or PostgreSQL SQLSTATE, when the error has one. */
  code?: string;
  /** Stack trace; for database errors only the frames. */
  stack?: string;
  /** Serialized cause, with the same rules applied. */
  cause?: SerializedError;
}
