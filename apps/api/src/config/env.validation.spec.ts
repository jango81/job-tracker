import { validateEnv } from './env.validation.js';

const TEST_SECRET = 'test-secret-that-is-at-least-32-chars-long';

/** Builds a complete, valid raw environment; overrides replace single keys. */
function buildRawEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:password@localhost:5432/job_tracker',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: TEST_SECRET,
    CORS_ORIGIN: 'http://localhost:5173',
    ...overrides,
  };
}

describe('validateEnv', () => {
  it('returns typed values with defaults when only required variables are set', () => {
    const env = validateEnv(buildRawEnv());

    expect(env).toMatchObject({
      PORT: 3000,
      LOG_LEVEL: 'info',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_SECONDS: 2_592_000,
      CORS_ORIGIN: ['http://localhost:5173'],
    });
  });

  it('converts numeric strings to numbers', () => {
    const env = validateEnv(
      buildRawEnv({ PORT: '8080', JWT_ACCESS_TTL_SECONDS: '600' }),
    );

    expect(env.PORT).toBe(8080);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(600);
  });

  it('throws an error naming NODE_ENV when it is missing', () => {
    const raw = buildRawEnv({ NODE_ENV: undefined });

    expect(() => validateEnv(raw)).toThrow(/NODE_ENV/);
  });

  it('throws an error naming DATABASE_URL when it is missing', () => {
    const raw = buildRawEnv({ DATABASE_URL: undefined });

    expect(() => validateEnv(raw)).toThrow(/DATABASE_URL/);
  });

  it('rejects a DATABASE_URL with a non-postgres protocol', () => {
    const raw = buildRawEnv({
      DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
    });

    expect(() => validateEnv(raw)).toThrow(/DATABASE_URL/);
  });

  it('rejects a REDIS_URL with an http protocol', () => {
    const raw = buildRawEnv({ REDIS_URL: 'http://localhost:6379' });

    expect(() => validateEnv(raw)).toThrow(/REDIS_URL/);
  });

  it('rejects an empty JWT_ACCESS_SECRET', () => {
    const raw = buildRawEnv({ JWT_ACCESS_SECRET: '' });

    expect(() => validateEnv(raw)).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects a JWT_ACCESS_SECRET shorter than 32 characters', () => {
    const raw = buildRawEnv({ JWT_ACCESS_SECRET: 'a'.repeat(31) });

    expect(() => validateEnv(raw)).toThrow(/JWT_ACCESS_SECRET/);
  });

  it.each(['15m', '0', '-1'])(
    'rejects JWT_ACCESS_TTL_SECONDS of "%s"',
    (ttl) => {
      const raw = buildRawEnv({ JWT_ACCESS_TTL_SECONDS: ttl });

      expect(() => validateEnv(raw)).toThrow(/JWT_ACCESS_TTL_SECONDS/);
    },
  );

  it('splits a comma-separated CORS_ORIGIN into a trimmed array', () => {
    const env = validateEnv(
      buildRawEnv({ CORS_ORIGIN: 'http://a.test, http://b.test' }),
    );

    expect(env.CORS_ORIGIN).toEqual(['http://a.test', 'http://b.test']);
  });

  it.each(['*', 'http://a.test/path'])(
    'rejects CORS_ORIGIN of "%s"',
    (origin) => {
      const raw = buildRawEnv({ CORS_ORIGIN: origin });

      expect(() => validateEnv(raw)).toThrow(/CORS_ORIGIN/);
    },
  );

  it('never includes the secret value in the error message', () => {
    const shortSecret = 'short-secret-value';
    const raw = buildRawEnv({ JWT_ACCESS_SECRET: shortSecret });

    expect(() => validateEnv(raw)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(shortSecret),
      }),
    );
  });
});
