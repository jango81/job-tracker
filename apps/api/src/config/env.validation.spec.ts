import { validateDatabaseEnv, validateEnv } from './env.validation.js';

const TEST_SECRET = 'test-secret-that-is-at-least-32-chars-long';
const TEST_DB_PASSWORD = 'db-password-for-tests';
const TEST_REDIS_PASSWORD = 'redis-password-for-tests';
/** A production-ready origin; the default environment of `buildRawEnv` is production. */
const HTTPS_ORIGIN = 'https://app.example.com';
/** A plain-HTTP public origin, valid only outside production. */
const HTTP_ORIGIN = 'http://app.example.com';
/** Loopback origins, which may use plain HTTP also in production. */
const LOCALHOST_ORIGIN = 'http://localhost:5173';
const LOOPBACK_IP_ORIGIN = 'http://127.0.0.1:3000';
/** Starts with "localhost" but is a public host, so it must not count as loopback. */
const LOOKALIKE_ORIGIN = 'http://localhost.evil.com';
/** The production https rule as it appears in the validation error. */
const HTTPS_RULE =
  /CORS_ORIGIN must use https:\/\/ when NODE_ENV is production/;

/** Variables that must be present and non-empty. */
const REQUIRED_STRING_VARIABLES = [
  'POSTGRES_HOST',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB',
  'REDIS_HOST',
  'REDIS_PASSWORD',
] as const;

/** Infrastructure passwords that must be at least 16 characters long. */
const PASSWORD_VARIABLES = ['POSTGRES_PASSWORD', 'REDIS_PASSWORD'] as const;

/** Port variables that accept integers from 1 to 65535. */
const PORT_VARIABLES = ['POSTGRES_PORT', 'REDIS_PORT'] as const;

/** Boolean flags that accept only the strings `true` and `false`, default `false`. */
const TLS_VARIABLES = ['POSTGRES_TLS', 'REDIS_TLS'] as const;

/** Builds the database variables only; overrides replace single keys. */
function buildDatabaseRawEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    POSTGRES_HOST: 'localhost',
    POSTGRES_USER: 'job_tracker',
    POSTGRES_PASSWORD: TEST_DB_PASSWORD,
    POSTGRES_DB: 'job_tracker',
    ...overrides,
  };
}

/** Builds a complete, valid raw environment; overrides replace single keys. */
function buildRawEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    POSTGRES_HOST: 'localhost',
    POSTGRES_USER: 'job_tracker',
    POSTGRES_PASSWORD: TEST_DB_PASSWORD,
    POSTGRES_DB: 'job_tracker',
    REDIS_HOST: 'localhost',
    REDIS_PASSWORD: TEST_REDIS_PASSWORD,
    JWT_ACCESS_SECRET: TEST_SECRET,
    CORS_ORIGIN: HTTPS_ORIGIN,
    ...overrides,
  };
}

describe('validateDatabaseEnv', () => {
  it('accepts the database variables alone and applies their defaults', () => {
    const env = validateDatabaseEnv(buildDatabaseRawEnv());

    expect(env).toMatchObject({
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5432,
      POSTGRES_USER: 'job_tracker',
      POSTGRES_PASSWORD: TEST_DB_PASSWORD,
      POSTGRES_DB: 'job_tracker',
      POSTGRES_TLS: false,
    });
  });

  it('ignores unrelated variables, including invalid ones, as a full process.env would contain them', () => {
    const raw = buildDatabaseRawEnv({
      NODE_ENV: 'not-a-real-environment',
      PORT: 'abc',
      JWT_ACCESS_SECRET: '',
      REDIS_HOST: undefined,
      PATH: '/usr/bin',
    });

    expect(() => validateDatabaseEnv(raw)).not.toThrow();
  });

  it('reads POSTGRES_TLS from the raw value, so "false" stays false', () => {
    const env = validateDatabaseEnv(
      buildDatabaseRawEnv({ POSTGRES_TLS: 'false' }),
    );

    expect(env.POSTGRES_TLS).toBe(false);
  });

  it('throws an error naming POSTGRES_PASSWORD when it is missing', () => {
    const raw = buildDatabaseRawEnv({ POSTGRES_PASSWORD: undefined });

    expect(() => validateDatabaseEnv(raw)).toThrow(/POSTGRES_PASSWORD/);
  });

  it('throws an error naming POSTGRES_PASSWORD, without its value, when it is too short', () => {
    const shortPassword = 'short-pw-value';
    const raw = buildDatabaseRawEnv({ POSTGRES_PASSWORD: shortPassword });

    expect(() => validateDatabaseEnv(raw)).toThrow(
      expect.objectContaining({
        message: expect.stringMatching(/POSTGRES_PASSWORD/),
      }),
    );
    expect(() => validateDatabaseEnv(raw)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(shortPassword),
      }),
    );
  });

  it('still requires the database variables it declares', () => {
    const raw = buildDatabaseRawEnv({ POSTGRES_HOST: undefined });

    expect(() => validateDatabaseEnv(raw)).toThrow(/POSTGRES_HOST/);
  });
});

describe('validateEnv against the database-only subset', () => {
  it('rejects a missing database variable', () => {
    const raw = buildRawEnv({ POSTGRES_DB: undefined });

    expect(() => validateEnv(raw)).toThrow(/POSTGRES_DB/);
  });

  it('rejects a missing non-database variable', () => {
    const raw = buildRawEnv({ JWT_ACCESS_SECRET: undefined });

    expect(() => validateEnv(raw)).toThrow(/JWT_ACCESS_SECRET/);
  });
});

describe('validateEnv', () => {
  it('returns typed values with defaults when only required variables are set', () => {
    const env = validateEnv(buildRawEnv());

    expect(env).toMatchObject({
      PORT: 3000,
      LOG_LEVEL: 'info',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_SECONDS: 2_592_000,
      CORS_ORIGIN: [HTTPS_ORIGIN],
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

  it('defaults POSTGRES_PORT to 5432 and REDIS_PORT to 6379', () => {
    const env = validateEnv(buildRawEnv());

    expect(env.POSTGRES_PORT).toBe(5432);
    expect(env.REDIS_PORT).toBe(6379);
  });

  it('reads the connection variables of PostgreSQL and Redis', () => {
    const env = validateEnv(
      buildRawEnv({ POSTGRES_PORT: '5433', REDIS_PORT: '6380' }),
    );

    expect(env).toMatchObject({
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5433,
      POSTGRES_USER: 'job_tracker',
      POSTGRES_PASSWORD: TEST_DB_PASSWORD,
      POSTGRES_DB: 'job_tracker',
      REDIS_HOST: 'localhost',
      REDIS_PORT: 6380,
      REDIS_PASSWORD: TEST_REDIS_PASSWORD,
    });
  });

  it.each(REQUIRED_STRING_VARIABLES)(
    'throws an error naming %s when it is missing',
    (name) => {
      const raw = buildRawEnv({ [name]: undefined });

      expect(() => validateEnv(raw)).toThrow(new RegExp(name));
    },
  );

  it.each(REQUIRED_STRING_VARIABLES)(
    'throws an error naming %s when it is empty',
    (name) => {
      const raw = buildRawEnv({ [name]: '' });

      expect(() => validateEnv(raw)).toThrow(new RegExp(name));
    },
  );

  it.each(REQUIRED_STRING_VARIABLES)(
    'throws an error naming %s when it is whitespace-only',
    (name) => {
      const raw = buildRawEnv({ [name]: '   ' });

      expect(() => validateEnv(raw)).toThrow(new RegExp(name));
    },
  );

  describe.each(PASSWORD_VARIABLES)('%s', (name) => {
    it('rejects a value shorter than 16 characters', () => {
      const raw = buildRawEnv({ [name]: 'a'.repeat(15) });

      expect(() => validateEnv(raw)).toThrow(new RegExp(name));
    });

    it('accepts a value of exactly 16 characters', () => {
      const password = 'a'.repeat(16);

      const env = validateEnv(buildRawEnv({ [name]: password }));

      expect(env[name]).toBe(password);
    });

    it('never includes the password value in the error message', () => {
      const shortPassword = 'short-pw-value';
      const raw = buildRawEnv({ [name]: shortPassword });

      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining(shortPassword),
        }),
      );
    });
  });

  describe.each(PORT_VARIABLES)('%s', (name) => {
    it.each(['', '0', '65536', '-1', '54.32', 'abc'])(
      'rejects the value "%s"',
      (port) => {
        const raw = buildRawEnv({ [name]: port });

        expect(() => validateEnv(raw)).toThrow(new RegExp(name));
      },
    );

    it.each([
      ['1', 1],
      ['65535', 65535],
    ])('accepts the boundary value "%s"', (port, expected) => {
      const env = validateEnv(buildRawEnv({ [name]: port }));

      expect(env[name]).toBe(expected);
    });
  });

  describe('REDIS_DB', () => {
    it('defaults to 0 when it is not set', () => {
      const env = validateEnv(buildRawEnv());

      expect(env.REDIS_DB).toBe(0);
    });

    it.each([
      ['0', 0],
      ['1', 1],
      ['15', 15],
    ])('accepts the value "%s"', (db, expected) => {
      const env = validateEnv(buildRawEnv({ REDIS_DB: db }));

      expect(env.REDIS_DB).toBe(expected);
    });

    it.each(['-1', '16', '1.5', 'abc'])('rejects the value "%s"', (db) => {
      const raw = buildRawEnv({ REDIS_DB: db });

      expect(() => validateEnv(raw)).toThrow(/REDIS_DB/);
    });
  });

  describe.each(TLS_VARIABLES)('%s', (name) => {
    it('defaults to false when it is not set', () => {
      const env = validateEnv(buildRawEnv());

      expect(env[name]).toBe(false);
    });

    it('reads the value "true" as true', () => {
      const env = validateEnv(buildRawEnv({ [name]: 'true' }));

      expect(env[name]).toBe(true);
    });

    it('reads the value "false" as false, not as true', () => {
      const env = validateEnv(buildRawEnv({ [name]: 'false' }));

      expect(env[name]).toBe(false);
    });

    it.each(['yes', '1', '0', '', 'TRUE', 'False', ' true'])(
      'rejects the value "%s"',
      (flag) => {
        const raw = buildRawEnv({ [name]: flag });

        expect(() => validateEnv(raw)).toThrow(new RegExp(name));
      },
    );

    it('never includes the rejected value in the error message', () => {
      const rejectedValue = 'enabled-please';
      const raw = buildRawEnv({ [name]: rejectedValue });

      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining(rejectedValue),
        }),
      );
    });
  });

  describe('ORIGIN_SECRET', () => {
    it('is undefined when it is not set, which turns the origin check off', () => {
      const env = validateEnv(buildRawEnv());

      expect(env.ORIGIN_SECRET).toBeUndefined();
    });

    it.each(['', '   '])(
      'is undefined when it is the blank value "%s"',
      (blank) => {
        const env = validateEnv(buildRawEnv({ ORIGIN_SECRET: blank }));

        expect(env.ORIGIN_SECRET).toBeUndefined();
      },
    );

    it('accepts a value of exactly 32 characters unchanged', () => {
      const secret = 'a'.repeat(32);

      const env = validateEnv(buildRawEnv({ ORIGIN_SECRET: secret }));

      expect(env.ORIGIN_SECRET).toBe(secret);
    });

    it.each([
      'secret with spaces inside 0123456789abcdef',
      ' 0123456789abcdef0123456789abcdef',
      'a'.repeat(32) + '\t',
    ])(
      'rejects a value with whitespace, and the message does not include it: %j',
      (secret) => {
        const raw = buildRawEnv({ ORIGIN_SECRET: secret });

        expect(() => validateEnv(raw)).toThrow(
          /ORIGIN_SECRET must not contain whitespace/,
        );
        expect(() => validateEnv(raw)).toThrow(
          expect.objectContaining({
            message: expect.not.stringContaining(secret),
          }),
        );
      },
    );

    it('keeps REQUIRE_ORIGIN_SECRET off by default', () => {
      const env = validateEnv(buildRawEnv());

      expect(env.REQUIRE_ORIGIN_SECRET).toBe(false);
    });

    it('accepts REQUIRE_ORIGIN_SECRET "true" together with a valid secret', () => {
      const env = validateEnv(
        buildRawEnv({
          REQUIRE_ORIGIN_SECRET: 'true',
          ORIGIN_SECRET: 'a'.repeat(32),
        }),
      );

      expect(env.REQUIRE_ORIGIN_SECRET).toBe(true);
    });

    it.each([undefined, '', '   '])(
      'refuses to start with REQUIRE_ORIGIN_SECRET "true" when ORIGIN_SECRET is %j, and names both variables',
      (secret) => {
        const raw = buildRawEnv({
          REQUIRE_ORIGIN_SECRET: 'true',
          ORIGIN_SECRET: secret,
        });

        expect(() => validateEnv(raw)).toThrow(
          /REQUIRE_ORIGIN_SECRET: ORIGIN_SECRET must be set when REQUIRE_ORIGIN_SECRET is true/,
        );
      },
    );

    it('allows a missing ORIGIN_SECRET when REQUIRE_ORIGIN_SECRET is "false"', () => {
      const env = validateEnv(buildRawEnv({ REQUIRE_ORIGIN_SECRET: 'false' }));

      expect(env.ORIGIN_SECRET).toBeUndefined();
    });

    it.each(['yes', '1', ''])(
      'rejects REQUIRE_ORIGIN_SECRET of "%s"',
      (flag) => {
        const raw = buildRawEnv({ REQUIRE_ORIGIN_SECRET: flag });

        expect(() => validateEnv(raw)).toThrow(/REQUIRE_ORIGIN_SECRET/);
      },
    );

    it('rejects a value shorter than 32 characters and names the variable', () => {
      const raw = buildRawEnv({ ORIGIN_SECRET: 'a'.repeat(31) });

      expect(() => validateEnv(raw)).toThrow(/ORIGIN_SECRET/);
    });

    it('never includes the rejected value in the error message', () => {
      const shortSecret = 'short-origin-secret';
      const raw = buildRawEnv({ ORIGIN_SECRET: shortSecret });

      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining(shortSecret),
        }),
      );
    });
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
      buildRawEnv({ CORS_ORIGIN: 'https://a.test, https://b.test' }),
    );

    expect(env.CORS_ORIGIN).toEqual(['https://a.test', 'https://b.test']);
  });

  it.each([HTTP_ORIGIN, LOOKALIKE_ORIGIN])(
    'rejects the http CORS_ORIGIN %s in production',
    (origin) => {
      const raw = buildRawEnv({ CORS_ORIGIN: origin });

      expect(() => validateEnv(raw)).toThrow(HTTPS_RULE);
    },
  );

  it.each([LOCALHOST_ORIGIN, LOOPBACK_IP_ORIGIN])(
    'accepts the loopback http CORS_ORIGIN %s in production',
    (origin) => {
      const env = validateEnv(buildRawEnv({ CORS_ORIGIN: origin }));

      expect(env.CORS_ORIGIN).toEqual([origin]);
    },
  );

  it('rejects CORS_ORIGIN in production when one of several origins is public http', () => {
    const raw = buildRawEnv({
      CORS_ORIGIN: `${HTTPS_ORIGIN},${LOCALHOST_ORIGIN},${HTTP_ORIGIN}`,
    });

    expect(() => validateEnv(raw)).toThrow(HTTPS_RULE);
  });

  it('does not include the configured origins in the https error message', () => {
    const raw = buildRawEnv({ CORS_ORIGIN: HTTP_ORIGIN });

    expect(() => validateEnv(raw)).not.toThrow(/app\.example\.com/);
  });

  it.each(['development', 'test'])(
    'accepts an http CORS_ORIGIN when NODE_ENV is %s',
    (nodeEnv) => {
      const env = validateEnv(
        buildRawEnv({ NODE_ENV: nodeEnv, CORS_ORIGIN: HTTP_ORIGIN }),
      );

      expect(env.CORS_ORIGIN).toEqual([HTTP_ORIGIN]);
    },
  );

  it.each(['*', 'http://a.test/path'])(
    'rejects CORS_ORIGIN of "%s"',
    (origin) => {
      const raw = buildRawEnv({ CORS_ORIGIN: origin });

      expect(() => validateEnv(raw)).toThrow(/CORS_ORIGIN/);
    },
  );

  it('defaults ERROR_TYPE_BASE_URL to the placeholder error catalog URL', () => {
    const env = validateEnv(buildRawEnv());

    expect(env.ERROR_TYPE_BASE_URL).toBe('https://job-tracker.example/errors');
  });

  it('removes trailing slashes from ERROR_TYPE_BASE_URL', () => {
    const env = validateEnv(
      buildRawEnv({ ERROR_TYPE_BASE_URL: 'https://api.test/errors//' }),
    );

    expect(env.ERROR_TYPE_BASE_URL).toBe('https://api.test/errors');
  });

  it.each([
    'not a url',
    'ftp://api.test/errors',
    '',
    'https://user:pass@api.test/errors',
    'https://api.test/errors?x=1',
    'https://api.test/errors#frag',
    'api.test/errors',
  ])('rejects ERROR_TYPE_BASE_URL of "%s"', (url) => {
    const raw = buildRawEnv({ ERROR_TYPE_BASE_URL: url });

    expect(() => validateEnv(raw)).toThrow(/ERROR_TYPE_BASE_URL/);
  });

  it('never includes the secret value in the error message', () => {
    const shortSecret = 'short-secret-value';
    const raw = buildRawEnv({ JWT_ACCESS_SECRET: shortSecret });

    expect(() => validateEnv(raw)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(shortSecret),
      }),
    );
  });

  describe('LLM settings', () => {
    const LLM_KEY = 'llm-key-for-tests';
    const LLM_URL = 'https://llm.example.test/v1';
    const LLM_MODEL_NAME = 'test-model';
    const LLM_EXTRA_BODY_JSON = '{"thinking":{"type":"disabled"}}';
    /** Blank values that must count as "not set". */
    const BLANK_VALUES = ['', '   '];
    /** The LLM variables that accept a blank value. */
    const LLM_VARIABLES = [
      'LLM_API_KEY',
      'LLM_BASE_URL',
      'LLM_MODEL',
      'LLM_EXTRA_BODY',
    ] as const;

    it('leaves every LLM variable undefined when none is set', () => {
      const env = validateEnv(buildRawEnv());

      expect(env.LLM_API_KEY).toBeUndefined();
      expect(env.LLM_BASE_URL).toBeUndefined();
      expect(env.LLM_MODEL).toBeUndefined();
      expect(env.LLM_EXTRA_BODY).toBeUndefined();
    });

    describe.each(LLM_VARIABLES)('%s', (name) => {
      it.each(BLANK_VALUES)(
        'is undefined when it is the blank value %j',
        (blank) => {
          const env = validateEnv(buildRawEnv({ [name]: blank }));

          expect(env[name]).toBeUndefined();
        },
      );
    });

    it('reads a complete LLM configuration, including the nested extra body', () => {
      const env = validateEnv(
        buildRawEnv({
          LLM_API_KEY: LLM_KEY,
          LLM_BASE_URL: LLM_URL,
          LLM_MODEL: LLM_MODEL_NAME,
          LLM_EXTRA_BODY: LLM_EXTRA_BODY_JSON,
        }),
      );

      expect(env).toMatchObject({
        LLM_API_KEY: LLM_KEY,
        LLM_BASE_URL: LLM_URL,
        LLM_MODEL: LLM_MODEL_NAME,
        LLM_EXTRA_BODY: { thinking: { type: 'disabled' } },
      });
    });

    it.each<[string, Record<string, string | undefined>]>([
      ['LLM_BASE_URL is missing', { LLM_BASE_URL: undefined }],
      ['LLM_BASE_URL is blank', { LLM_BASE_URL: '  ' }],
      ['LLM_MODEL is missing', { LLM_MODEL: undefined }],
      ['LLM_MODEL is blank', { LLM_MODEL: '' }],
      ['both are missing', { LLM_BASE_URL: undefined, LLM_MODEL: undefined }],
      ['both are blank', { LLM_BASE_URL: '', LLM_MODEL: ' ' }],
    ])(
      'refuses LLM_API_KEY when %s, and names the variables',
      (_case, overrides) => {
        const raw = buildRawEnv({ LLM_API_KEY: LLM_KEY, ...overrides });

        expect(() => validateEnv(raw)).toThrow(
          /LLM_BASE_URL and LLM_MODEL must be set when LLM_API_KEY is set/,
        );
      },
    );

    it('accepts LLM_BASE_URL and LLM_MODEL without a key, which keeps the feature off', () => {
      const env = validateEnv(
        buildRawEnv({ LLM_BASE_URL: LLM_URL, LLM_MODEL: LLM_MODEL_NAME }),
      );

      expect(env.LLM_API_KEY).toBeUndefined();
      expect(env.LLM_BASE_URL).toBe(LLM_URL);
    });

    it('accepts a printable ASCII key with punctuation unchanged', () => {
      const key = 'sk-Abc_123!@#$%^&*()';

      const env = validateEnv(
        buildRawEnv({
          LLM_API_KEY: key,
          LLM_BASE_URL: LLM_URL,
          LLM_MODEL: LLM_MODEL_NAME,
        }),
      );

      expect(env.LLM_API_KEY).toBe(key);
    });

    it.each([
      ['whitespace inside', 'key with spaces'],
      ['a trailing space', 'key-value '],
      ['a tab', 'key\tvalue'],
      ['a newline', 'key\nLLM_MODEL=other'],
      ['non-ASCII characters', 'ключ-key'],
    ])(
      'rejects an LLM_API_KEY with %s, and the message does not include it',
      (_case, key) => {
        const raw = buildRawEnv({
          LLM_API_KEY: key,
          LLM_BASE_URL: LLM_URL,
          LLM_MODEL: LLM_MODEL_NAME,
        });

        expect(() => validateEnv(raw)).toThrow(/LLM_API_KEY/);
        expect(() => validateEnv(raw)).toThrow(
          expect.objectContaining({
            message: expect.not.stringContaining(key),
          }),
        );
      },
    );

    it.each([
      ['https://api.deepseek.com', 'https://api.deepseek.com'],
      ['http://localhost:11434/v1', 'http://localhost:11434/v1'],
      ['http://127.0.0.1:8080', 'http://127.0.0.1:8080'],
      ['https://host.test/v1', 'https://host.test/v1'],
      ['https://host.test/v1///', 'https://host.test/v1'],
      ['  https://host.test/v1  ', 'https://host.test/v1'],
    ])(
      'accepts the LLM_BASE_URL "%s" and stores it as "%s"',
      (url, expected) => {
        const env = validateEnv(buildRawEnv({ LLM_BASE_URL: url }));

        expect(env.LLM_BASE_URL).toBe(expected);
      },
    );

    it.each([
      ['public http', 'http://api.deepseek.com'],
      ['a lookalike of localhost', 'http://localhost.evil.com'],
      ['ftp', 'ftp://api.test/v1'],
      ['a relative path', '/v1'],
      ['text that is not a URL', 'not a url'],
      ['a host without a scheme', 'api.test/v1'],
      ['a user name', 'https://user@api.test/v1'],
      ['a user name and password', 'https://user:pw-in-url@api.test/v1'],
      ['a query', 'https://api.test/v1?x=1'],
      ['a bare question mark', 'https://api.test/v1?'],
      ['a fragment', 'https://api.test/v1#frag'],
      ['a space inside the path', 'https://api.test/v 1'],
      ['a line break inside the path', 'https://api.test/\nv1'],
      ['a tab inside the path', 'https://api.test/v\t1'],
    ])('rejects an LLM_BASE_URL with %s', (_case, url) => {
      const raw = buildRawEnv({ LLM_BASE_URL: url });

      expect(() => validateEnv(raw)).toThrow(/LLM_BASE_URL/);
    });

    it('rejects public http LLM_BASE_URL in development as well', () => {
      const raw = buildRawEnv({
        NODE_ENV: 'development',
        LLM_BASE_URL: 'http://api.deepseek.com',
      });

      expect(() => validateEnv(raw)).toThrow(/LLM_BASE_URL/);
    });

    it.each(['{not json', '[1,2]', 'null', '42', '"text"', 'true'])(
      'rejects the LLM_EXTRA_BODY "%s" because it is not a JSON object',
      (body) => {
        const raw = buildRawEnv({ LLM_EXTRA_BODY: body });

        expect(() => validateEnv(raw)).toThrow(/LLM_EXTRA_BODY/);
      },
    );

    it('never includes a rejected LLM value in the error message', () => {
      const keySecret = 'bad key secret-key-value';
      const urlSecret = 'https://user:url-password-value@api.test/v1';
      const bodySecret = '{"apiToken":"extra-body-secret"';
      const raw = buildRawEnv({
        LLM_API_KEY: keySecret,
        LLM_BASE_URL: urlSecret,
        LLM_MODEL: LLM_MODEL_NAME,
        LLM_EXTRA_BODY: bodySecret,
      });

      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining('secret-key-value'),
        }),
      );
      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining('url-password-value'),
        }),
      );
      expect(() => validateEnv(raw)).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining('extra-body-secret'),
        }),
      );
    });
  });

  describe('S3 logo storage settings', () => {
    const S3_ACCESS_KEY = 'access-key-for-tests';
    const S3_SECRET_KEY = 'secret-key-for-tests';
    /** The four values that do not count as credentials. */
    const S3_LITERALS = {
      S3_ENDPOINT: 'http://localhost:8333',
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'company-logos',
      S3_PUBLIC_URL: 'http://localhost:8333/company-logos',
    } as const;
    /** A complete storage configuration with https addresses. */
    const S3_FULL = {
      S3_ENDPOINT: 'https://s3.example.test',
      S3_REGION: 'eu-north-1',
      S3_BUCKET: 'company-logos',
      S3_PUBLIC_URL: 'https://s3.example.test/company-logos',
      S3_ACCESS_KEY_ID: S3_ACCESS_KEY,
      S3_SECRET_ACCESS_KEY: S3_SECRET_KEY,
    } as const;
    /** Every S3 variable, which must be undefined when the feature is off. */
    const S3_VARIABLES = [
      'S3_ENDPOINT',
      'S3_REGION',
      'S3_BUCKET',
      'S3_PUBLIC_URL',
      'S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY',
    ] as const;
    /** The four values that are required once a credential is set. */
    const S3_REQUIRED_WITH_CREDENTIALS = [
      'S3_ENDPOINT',
      'S3_REGION',
      'S3_BUCKET',
      'S3_PUBLIC_URL',
    ] as const;

    it('leaves every S3 variable undefined when none is set', () => {
      const env = validateEnv(buildRawEnv());

      for (const name of S3_VARIABLES) {
        expect(env[name]).toBeUndefined();
      }
    });

    it('treats all six blank values as not set', () => {
      const blank = Object.fromEntries(
        S3_VARIABLES.map((name) => [name, '  ']),
      );

      const env = validateEnv(buildRawEnv(blank));

      for (const name of S3_VARIABLES) {
        expect(env[name]).toBeUndefined();
      }
    });

    it('accepts the four non-credential values alone, which keeps logos off', () => {
      const env = validateEnv(buildRawEnv(S3_LITERALS));

      expect(env).toMatchObject(S3_LITERALS);
      expect(env.S3_ACCESS_KEY_ID).toBeUndefined();
      expect(env.S3_SECRET_ACCESS_KEY).toBeUndefined();
    });

    it('accepts a complete configuration with credentials', () => {
      const env = validateEnv(buildRawEnv({ ...S3_FULL }));

      expect(env).toMatchObject(S3_FULL);
    });

    it.each(['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const)(
      'refuses %s alone and names the other credential and the missing values',
      (credential) => {
        const raw = buildRawEnv({ [credential]: 'value-for-tests' });

        expect(() => validateEnv(raw)).toThrow(
          expect.objectContaining({
            message: expect.stringMatching(
              /S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_PUBLIC_URL/,
            ),
          }),
        );
        const otherCredential =
          credential === 'S3_ACCESS_KEY_ID'
            ? 'S3_SECRET_ACCESS_KEY'
            : 'S3_ACCESS_KEY_ID';
        expect(() => validateEnv(raw)).toThrow(new RegExp(otherCredential));
      },
    );

    it.each(S3_REQUIRED_WITH_CREDENTIALS)(
      'refuses a credential set without %s and names it',
      (missing) => {
        const settings = { ...S3_FULL, [missing]: undefined };

        expect(() => validateEnv(buildRawEnv(settings))).toThrow(
          new RegExp(missing),
        );
      },
    );

    it.each(S3_REQUIRED_WITH_CREDENTIALS)(
      'treats a blank %s as missing when a credential is set',
      (missing) => {
        const raw = buildRawEnv({ ...S3_FULL, [missing]: '   ' });

        expect(() => validateEnv(raw)).toThrow(new RegExp(missing));
      },
    );

    it('trims the values and removes trailing slashes from the URLs', () => {
      const env = validateEnv(
        buildRawEnv({
          S3_ENDPOINT: '  https://s3.example.test//  ',
          S3_REGION: '  us-east-1 ',
          S3_BUCKET: ' company-logos ',
          S3_PUBLIC_URL: ' https://cdn.example.test/company-logos/ ',
        }),
      );

      expect(env.S3_ENDPOINT).toBe('https://s3.example.test');
      expect(env.S3_REGION).toBe('us-east-1');
      expect(env.S3_BUCKET).toBe('company-logos');
      expect(env.S3_PUBLIC_URL).toBe('https://cdn.example.test/company-logos');
    });

    it('keeps a credential with punctuation unchanged', () => {
      const key = 'AKIA-Abc_123!@#$%^&*()';

      const env = validateEnv(
        buildRawEnv({ ...S3_FULL, S3_ACCESS_KEY_ID: key }),
      );

      expect(env.S3_ACCESS_KEY_ID).toBe(key);
    });

    it.each([
      ['whitespace inside', 'key with spaces'],
      ['a trailing space', 'key-value '],
      ['a tab', 'key\tvalue'],
      ['non-ASCII characters', 'ключ-key'],
    ])(
      'rejects S3_ACCESS_KEY_ID with %s, and the message does not include it',
      (_case, key) => {
        const raw = buildRawEnv({ ...S3_FULL, S3_ACCESS_KEY_ID: key });

        expect(() => validateEnv(raw)).toThrow(/S3_ACCESS_KEY_ID/);
        expect(() => validateEnv(raw)).toThrow(
          expect.objectContaining({
            message: expect.not.stringContaining(key),
          }),
        );
      },
    );

    it.each([
      ['whitespace inside', 'secret with spaces'],
      ['a newline', 'secret\nS3_BUCKET=other'],
    ])(
      'rejects S3_SECRET_ACCESS_KEY with %s, and the message does not include it',
      (_case, secret) => {
        const raw = buildRawEnv({ ...S3_FULL, S3_SECRET_ACCESS_KEY: secret });

        expect(() => validateEnv(raw)).toThrow(/S3_SECRET_ACCESS_KEY/);
        expect(() => validateEnv(raw)).toThrow(
          expect.objectContaining({
            message: expect.not.stringContaining(secret),
          }),
        );
      },
    );

    it.each([
      'https://cdn.example.test/company-logos',
      'http://localhost:8333/company-logos',
      'http://127.0.0.1:8333/company-logos',
    ])('accepts S3_PUBLIC_URL "%s"', (url) => {
      const env = validateEnv(buildRawEnv({ S3_PUBLIC_URL: url }));

      expect(env.S3_PUBLIC_URL).toBe(url);
    });

    it.each([
      ['public http', 'http://cdn.example.test/company-logos'],
      [
        'a Compose service name over http',
        'http://seaweedfs:8333/company-logos',
      ],
      ['a lookalike of localhost', 'http://localhost.evil.com/company-logos'],
      ['an IPv6 loopback literal', 'http://[::1]:8333/company-logos'],
      ['ftp', 'ftp://cdn.example.test/company-logos'],
      ['text that is not a URL', 'not a url'],
      ['a user name and password', 'https://user:pw-in-url@cdn.example.test/x'],
      ['a query', 'https://cdn.example.test/company-logos?x=1'],
      ['a fragment', 'https://cdn.example.test/company-logos#frag'],
      ['a space inside the path', 'https://cdn.example.test/company logos'],
    ])('refuses S3_PUBLIC_URL with %s', (_case, url) => {
      const raw = buildRawEnv({ S3_PUBLIC_URL: url });

      expect(() => validateEnv(raw)).toThrow(/S3_PUBLIC_URL/);
    });

    it.each([
      'https://s3.example.test',
      'http://localhost:8333',
      'http://127.0.0.1:8333',
      'http://seaweedfs:8333',
    ])('accepts S3_ENDPOINT "%s"', (url) => {
      const env = validateEnv(buildRawEnv({ S3_ENDPOINT: url }));

      expect(env.S3_ENDPOINT).toBe(url);
    });

    it.each([
      ['public http', 'http://s3.example.test'],
      ['a lookalike of localhost', 'http://localhost.evil.com'],
      ['an IPv6 loopback literal', 'http://[::1]:8333'],
      ['a dotted private IP written as a number', 'http://3232235777'],
      ['ftp', 'ftp://s3.example.test'],
      ['a user name and password', 'https://user:pw-in-url@s3.example.test'],
      ['a query', 'https://s3.example.test?x=1'],
      ['a fragment', 'https://s3.example.test#frag'],
      ['a bucket path', 'https://s3.example.test/company-logos'],
      [
        'a bucket path with a trailing slash',
        'https://s3.example.test/company-logos/',
      ],
      [
        'a bucket path on a Compose service name',
        'http://seaweedfs:8333/company-logos',
      ],
      ['a bucket path on localhost', 'http://localhost:8333/company-logos'],
    ])('refuses S3_ENDPOINT with %s', (_case, url) => {
      const raw = buildRawEnv({ S3_ENDPOINT: url });

      expect(() => validateEnv(raw)).toThrow(/S3_ENDPOINT/);
    });

    it('accepts the root URL with a trailing slash and stores it without the slash', () => {
      const env = validateEnv(
        buildRawEnv({ S3_ENDPOINT: 'https://s3.example.test/' }),
      );

      expect(env.S3_ENDPOINT).toBe('https://s3.example.test');
    });

    it('keeps the bucket path of S3_PUBLIC_URL, which the endpoint may not have', () => {
      const env = validateEnv(
        buildRawEnv({
          S3_ENDPOINT: 'https://s3.example.test',
          S3_PUBLIC_URL: 'https://s3.example.test/company-logos',
        }),
      );

      expect(env.S3_PUBLIC_URL).toBe('https://s3.example.test/company-logos');
    });

    it('never includes a credential or URL value in the error messages', () => {
      const keyValue = 'AKIA-key value-secret-xyz';
      const urlValue = 'https://user:url-password-xyz@s3.example.test';

      expect(() =>
        validateEnv(buildRawEnv({ S3_ACCESS_KEY_ID: keyValue })),
      ).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining(keyValue),
        }),
      );
      expect(() =>
        validateEnv(
          buildRawEnv({
            ...S3_FULL,
            S3_ACCESS_KEY_ID: keyValue,
            S3_ENDPOINT: urlValue,
          }),
        ),
      ).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining(urlValue),
        }),
      );
      expect(() =>
        validateEnv(
          buildRawEnv({
            ...S3_FULL,
            S3_ACCESS_KEY_ID: keyValue,
            S3_ENDPOINT: urlValue,
          }),
        ),
      ).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining('url-password-xyz'),
        }),
      );
    });
  });
});
