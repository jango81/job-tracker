import { QueryFailedError } from 'typeorm';
import { PostgresErrorInspector } from './postgres-error-inspector.js';

/** Builds an error with the given extra properties. */
function buildError(properties: object): Error {
  return Object.assign(new Error('driver failed'), properties);
}

describe('PostgresErrorInspector', () => {
  const inspector = new PostgresErrorInspector();

  describe('isDatabaseError', () => {
    it('recognizes a QueryFailedError', () => {
      const error = new QueryFailedError('SELECT 1', [], buildError({}));

      expect(inspector.isDatabaseError(error)).toBe(true);
    });

    it('recognizes a plain error with a SQLSTATE code', () => {
      expect(inspector.isDatabaseError(buildError({ code: '23505' }))).toBe(
        true,
      );
    });

    it.each(['driverError', 'query', 'parameters'])(
      'recognizes an error carrying the driver field %s',
      (field) => {
        expect(inspector.isDatabaseError(buildError({ [field]: 'x' }))).toBe(
          true,
        );
      },
    );

    it.each([
      'detail',
      'table',
      'column',
      'hint',
      'where',
      'schema',
      'constraint',
    ])(
      'does not treat a plain error with only the generic property %s as a database error',
      (field) => {
        expect(inspector.isDatabaseError(buildError({ [field]: 'x' }))).toBe(
          false,
        );
      },
    );

    it('does not treat a domain-like error with a detail as a database error', () => {
      class DomainLikeError extends Error {
        constructor(readonly detail: string) {
          super(detail);
        }
      }

      expect(inspector.isDatabaseError(new DomainLikeError('Not yours.'))).toBe(
        false,
      );
    });

    it('still recognizes a pg-shaped error with a SQLSTATE, detail and table', () => {
      const error = buildError({
        code: '23505',
        detail: 'Key (email)=(jane@example.com) already exists.',
        table: 'users',
      });

      expect(inspector.isDatabaseError(error)).toBe(true);
    });

    it('does not treat a plain Node.js socket error as a database error', () => {
      expect(
        inspector.isDatabaseError(buildError({ code: 'ECONNREFUSED' })),
      ).toBe(false);
    });

    it.each([undefined, null, 'text', 42])(
      'returns false for the non-object value %s',
      (value) => {
        expect(inspector.isDatabaseError(value)).toBe(false);
      },
    );

    it('returns false when reading the error throws', () => {
      const error = new Error('x');
      Object.defineProperty(error, 'code', {
        get() {
          throw new Error('getter failed');
        },
      });

      expect(inspector.isDatabaseError(error)).toBe(false);
    });
  });

  describe('codeOf', () => {
    it('prefers the code of the driver error', () => {
      const error = new QueryFailedError(
        'SELECT 1',
        [],
        buildError({ code: '42P01' }),
      );

      expect(inspector.codeOf(error)).toBe('42P01');
    });

    it('returns UNKNOWN when the driverError getter throws', () => {
      const throwing = new Error('x');
      Object.defineProperty(throwing, 'driverError', {
        get() {
          throw new Error('getter failed');
        },
      });

      expect(inspector.codeOf(throwing)).toBe('UNKNOWN');
    });
  });

  describe('isUniqueViolation', () => {
    it('is true for SQLSTATE 23505 on a QueryFailedError', () => {
      const error = new QueryFailedError(
        'INSERT',
        [],
        buildError({ code: '23505' }),
      );

      expect(inspector.isUniqueViolation(error)).toBe(true);
    });

    it('is false for a value that is not an object', () => {
      expect(inspector.isUniqueViolation('23505')).toBe(false);
    });

    it('is false for another SQLSTATE', () => {
      expect(inspector.isUniqueViolation(buildError({ code: '23503' }))).toBe(
        false,
      );
    });
  });

  describe('isConnectionError', () => {
    it.each(['ECONNREFUSED', 'ETIMEDOUT', '57P01', '53300', '08006', '08001'])(
      'is true for the code %s',
      (code) => {
        expect(inspector.isConnectionError(buildError({ code }))).toBe(true);
      },
    );

    it('is true for a connection code inside a driver error', () => {
      const error = new QueryFailedError(
        'SELECT 1',
        [],
        buildError({ code: '08006' }),
      );

      expect(inspector.isConnectionError(error)).toBe(true);
    });

    it('matches socket codes on any error, because Redis and HTTP clients use them', () => {
      expect(inspector.isConnectionError(new Error('x'))).toBe(false);
      expect(
        inspector.isConnectionError(buildError({ code: 'ECONNRESET' })),
      ).toBe(true);
    });

    it('is false for a unique violation and for non-errors', () => {
      expect(inspector.isConnectionError(buildError({ code: '23505' }))).toBe(
        false,
      );
      expect(inspector.isConnectionError(undefined)).toBe(false);
    });
  });

  describe('isUniqueViolationOf', () => {
    it('is true for a unique violation of the named constraint', () => {
      const error = new QueryFailedError(
        'INSERT',
        [],
        buildError({ code: '23505', constraint: 'UQ_users_email' }),
      );

      expect(inspector.isUniqueViolationOf(error, 'UQ_users_email')).toBe(true);
    });

    it('is false for a unique violation of another constraint', () => {
      const error = new QueryFailedError(
        'INSERT',
        [],
        buildError({ code: '23505', constraint: 'PK_users' }),
      );

      expect(inspector.isUniqueViolationOf(error, 'UQ_users_email')).toBe(
        false,
      );
    });

    it('is false for another SQLSTATE on the named constraint', () => {
      const error = buildError({ code: '23514', constraint: 'UQ_users_email' });

      expect(inspector.isUniqueViolationOf(error, 'UQ_users_email')).toBe(
        false,
      );
    });
  });

  describe('locationOf', () => {
    it('picks table, column and constraint names', () => {
      const error = buildError({
        table: 'users',
        column: 'email',
        constraint: 'users_email_key',
        detail: 'Key (email)=(jane@example.com) already exists.',
      });

      expect(inspector.locationOf(error)).toEqual({
        table: 'users',
        column: 'email',
        constraint: 'users_email_key',
      });
    });

    it('returns undefined names for non-objects and non-string fields', () => {
      expect(inspector.locationOf('text')).toEqual({
        table: undefined,
        column: undefined,
        constraint: undefined,
      });
      expect(
        inspector.locationOf(buildError({ table: 5 })).table,
      ).toBeUndefined();
    });
  });
});
