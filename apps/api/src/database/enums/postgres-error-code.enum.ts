/** PostgreSQL SQLSTATE codes the API reacts to. */
export enum PostgresErrorCode {
  /** A unique constraint was violated. */
  UNIQUE_VIOLATION = '23505',
  /** The server is shutting down on request of an administrator. */
  ADMIN_SHUTDOWN = '57P01',
  /** The server crashed and is shutting down. */
  CRASH_SHUTDOWN = '57P02',
  /** The server is starting up and cannot accept connections yet. */
  CANNOT_CONNECT_NOW = '57P03',
  /** The connection limit of the server is reached. */
  TOO_MANY_CONNECTIONS = '53300',
}
