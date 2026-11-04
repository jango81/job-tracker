import type { TypeOrmLogSink } from '../common/types.js';
import { TypeOrmPinoLogger } from './typeorm.logger.js';

const SQL = 'INSERT INTO "contact"("email") VALUES ($1)';
const SENSITIVE_PARAMETER = 'jane.recruiter@example.com';
const USER_SUPPLIED_ID = 'not-a-uuid-<script>';
const DATABASE_HOST = 'db.internal.example';

type SinkMock = ReturnType<typeof vi.fn<(message: unknown) => void>>;

/** Builds an error shaped like a `pg` DatabaseError. */
function buildPgError(
  message: string,
  fields: Record<string, string>,
): Error & Record<string, string> {
  return Object.assign(new Error(message), fields);
}

/** A unique violation: SQLSTATE 23505 with table and constraint names. */
function buildUniqueViolation(): Error {
  return buildPgError(
    `duplicate key value violates unique constraint "UQ_contact_email"`,
    { code: '23505', table: 'contact', constraint: 'UQ_contact_email' },
  );
}

/** Invalid text representation (SQLSTATE 22P02): pg quotes the rejected input. */
function buildInvalidInputError(): Error {
  return buildPgError(
    `invalid input syntax for type uuid: "${USER_SUPPLIED_ID}"`,
    { code: '22P02' },
  );
}

describe('TypeOrmPinoLogger', () => {
  let sink: Record<keyof TypeOrmLogSink, SinkMock>;
  let logger: TypeOrmPinoLogger;

  beforeEach(() => {
    sink = {
      error: vi.fn<(message: unknown) => void>(),
      warn: vi.fn<(message: unknown) => void>(),
      log: vi.fn<(message: unknown) => void>(),
    };
    logger = new TypeOrmPinoLogger(sink);
  });

  describe('logQueryError', () => {
    it('logs the SQLSTATE and the schema object names', () => {
      logger.logQueryError(buildUniqueViolation(), SQL, [SENSITIVE_PARAMETER]);

      expect(sink.error).toHaveBeenCalledWith({
        msg: 'database query failed',
        errorCode: '23505',
        table: 'contact',
        column: undefined,
        constraint: 'UQ_contact_email',
      });
    });

    it('never logs query parameters or SQL text', () => {
      logger.logQueryError(buildUniqueViolation(), SQL, [SENSITIVE_PARAMETER]);

      const logged = JSON.stringify(sink.error.mock.calls);
      expect(logged).not.toContain(SENSITIVE_PARAMETER);
      expect(logged).not.toContain('INSERT INTO');
    });

    it('never logs a driver message that quotes user input', () => {
      logger.logQueryError(buildInvalidInputError(), SQL, [USER_SUPPLIED_ID]);

      const logged = JSON.stringify(sink.error.mock.calls);
      expect(logged).not.toContain(USER_SUPPLIED_ID);
      expect(logged).toContain('22P02');
    });
  });

  describe('logQuery', () => {
    it('does not log successful queries', () => {
      logger.logQuery(SQL, [SENSITIVE_PARAMETER]);

      expect(sink.log).not.toHaveBeenCalled();
    });
  });

  describe('logQuerySlow', () => {
    it('logs only the duration', () => {
      logger.logQuerySlow(1500, SQL, [SENSITIVE_PARAMETER]);

      expect(sink.warn).toHaveBeenCalledWith({
        msg: 'slow database query',
        durationMs: 1500,
      });
    });
  });

  describe('logMigration', () => {
    it('logs only the name of the failed migration', () => {
      logger.logMigration(
        `Migration "AddContacts1700000000000" failed, error: invalid input syntax for type uuid: "${USER_SUPPLIED_ID}"`,
      );

      expect(sink.error).toHaveBeenCalledWith({
        msg: 'database migration failed',
        migration: 'AddContacts1700000000000',
      });
    });
  });

  describe('logPoolError', () => {
    it('logs only the error code, not the host', () => {
      const poolError = buildPgError(
        `connect ECONNREFUSED ${DATABASE_HOST}:5432`,
        { code: 'ECONNREFUSED' },
      );

      logger.logPoolError(poolError);

      expect(sink.warn).toHaveBeenCalledWith({
        msg: 'database pool error',
        errorCode: 'ECONNREFUSED',
      });
    });
  });
});
