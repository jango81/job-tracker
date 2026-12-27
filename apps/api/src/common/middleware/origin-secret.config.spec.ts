import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  validateEnv,
  type EnvironmentVariables,
} from '@/config/env.validation.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

/**
 * Regression tests through the real `ConfigModule` and `ConfigService`, not a hand-made
 * ConfigService. `ConfigService.get` returns the validated value, and falls back to the raw
 * `process.env` value only when the validated one is `undefined`. A blank `ORIGIN_SECRET`
 * is validated as `undefined`, so it reaches the policy as the raw `''`. The policy must
 * keep the check off for it.
 */

/** Every variable `validateEnv` requires; the rest has defaults. */
const REQUIRED_ENV: Record<string, string> = {
  NODE_ENV: 'development',
  POSTGRES_HOST: 'localhost',
  POSTGRES_USER: 'job_tracker',
  POSTGRES_PASSWORD: 'db-password-for-tests',
  POSTGRES_DB: 'job_tracker',
  REDIS_HOST: 'localhost',
  REDIS_PASSWORD: 'redis-password-for-tests',
  JWT_ACCESS_SECRET: 'test-secret-that-is-at-least-32-chars-long',
  CORS_ORIGIN: 'http://localhost:5173',
};

const VALID_ORIGIN_SECRET = 'origin-secret-for-config-tests-0123456789';

/**
 * Builds the app's `ConfigService` through `ConfigModule` reading `process.env`.
 *
 * @param overrides - Variables to set for this build; `undefined` removes the variable.
 */
async function buildConfigService(
  overrides: Record<string, string | undefined>,
): Promise<ConfigService<EnvironmentVariables, true>> {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: validateEnv,
      }),
    ],
  }).compile();
  return moduleRef.get<ConfigService<EnvironmentVariables, true>>(
    ConfigService,
  );
}

/** Builds the origin policy from the `ConfigService` of the same module path. */
async function buildPolicy(
  originSecret: string | undefined,
): Promise<OriginSecretPolicy> {
  return new OriginSecretPolicy(
    await buildConfigService({ ...REQUIRED_ENV, ORIGIN_SECRET: originSecret }),
  );
}

describe('OriginSecretPolicy with the real ConfigModule', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  it.each([
    { label: 'an empty', value: '' },
    { label: 'a spaces-only', value: '   ' },
    { label: 'a tab-only', value: '\t' },
  ])(
    'keeps the check off when ORIGIN_SECRET is $label value',
    async ({ value }) => {
      const policy = await buildPolicy(value);

      expect(policy.isEnabled()).toBe(false);
    },
  );

  it('keeps the check off when ORIGIN_SECRET is not set at all', async () => {
    const policy = await buildPolicy(undefined);

    expect(policy.isEnabled()).toBe(false);
  });

  it.each(['', '   '])(
    'matches no header when ORIGIN_SECRET is the blank value %j',
    async (value) => {
      const policy = await buildPolicy(value);

      expect(policy.matches('')).toBe(false);
      expect(policy.matches(value)).toBe(false);
    },
  );

  it('turns the check on for a valid ORIGIN_SECRET', async () => {
    const policy = await buildPolicy(VALID_ORIGIN_SECRET);

    expect(policy.isEnabled()).toBe(true);
    expect(policy.matches(VALID_ORIGIN_SECRET)).toBe(true);
  });
});

describe('other variables through the same ConfigModule path', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  it('returns the validated boolean for a TLS flag set to "false", not the raw string', async () => {
    const config = await buildConfigService({
      ...REQUIRED_ENV,
      POSTGRES_TLS: 'false',
    });

    expect(config.get('POSTGRES_TLS', { infer: true })).toBe(false);
  });

  it('returns the validated default for a TLS flag that is not set', async () => {
    const config = await buildConfigService({ ...REQUIRED_ENV });

    expect(config.get('REDIS_TLS', { infer: true })).toBe(false);
  });

  it('returns the validated list for CORS_ORIGIN, not the raw string', async () => {
    const config = await buildConfigService({
      ...REQUIRED_ENV,
      CORS_ORIGIN: 'http://localhost:5173, http://localhost:4173',
    });

    expect(config.get('CORS_ORIGIN', { infer: true })).toEqual([
      'http://localhost:5173',
      'http://localhost:4173',
    ]);
  });
});
