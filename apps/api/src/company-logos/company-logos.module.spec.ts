import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from '@/config/env.validation.js';
import { LogoDraftStore } from './logo-draft.store.js';
import { LogoStorage } from './logo-storage.js';
import { LogoStorageError } from './logo-storage.error.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { CompanyLogosModule } from './company-logos.module.js';
import { LogoUrlBuilder } from './logo-url.builder.js';

const KEY = 'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';
const PUBLIC_URL = 'http://localhost:8333/company-logos';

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

/** The S3 variables. Each is set or removed explicitly, so no value leaks between tests. */
const S3_SETTINGS: Record<string, string> = {
  S3_ENDPOINT: 'http://localhost:8333',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'company-logos',
  S3_PUBLIC_URL: PUBLIC_URL,
  S3_ACCESS_KEY_ID: 'access-key-for-tests',
  S3_SECRET_ACCESS_KEY: 'secret-key-for-tests',
};
const S3_NAMES = Object.keys(S3_SETTINGS);

/** Builds the company logo module through the real `ConfigModule`; `s3` replaces the S3 variables. */
async function buildModule(s3: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries({ ...REQUIRED_ENV })) {
    process.env[key] = value;
  }
  for (const name of S3_NAMES) {
    const value = s3[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  // The drafts store needs the global Redis client, which this module test does not start.
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: validateEnv,
      }),
      CompanyLogosModule,
    ],
  })
    .overrideProvider(LogoDraftStore)
    .useValue({})
    .compile();
  return moduleRef;
}

describe('CompanyLogosModule', () => {
  afterEach(() => {
    for (const name of S3_NAMES) {
      delete process.env[name];
    }
  });

  describe('when no credentials are set', () => {
    it('provides a storage that is not configured and refuses to save', async () => {
      const moduleRef = await buildModule({});
      const storage = moduleRef.get(LogoStorage);

      expect(storage.isConfigured).toBe(false);
      await expect(
        storage.save(Buffer.from('image'), new AbortController().signal),
      ).rejects.toMatchObject({
        reason: LogoStorageErrorReason.NOT_CONFIGURED,
      });
      await expect(
        storage.save(Buffer.from('image'), new AbortController().signal),
      ).rejects.toBeInstanceOf(LogoStorageError);
      await moduleRef.close();
    });

    it('builds no public address, even for a stored key', async () => {
      const moduleRef = await buildModule({});
      const builder = moduleRef.get(LogoUrlBuilder);

      expect(builder.build(KEY)).toBeNull();
      await moduleRef.close();
    });
  });

  describe('when all six S3 variables are set', () => {
    it('provides a configured storage', async () => {
      const moduleRef = await buildModule(S3_SETTINGS);
      const storage = moduleRef.get(LogoStorage);

      expect(storage.isConfigured).toBe(true);
      await moduleRef.close();
    });

    it('builds the public address from S3_PUBLIC_URL, the key and the extension', async () => {
      const moduleRef = await buildModule(S3_SETTINGS);
      const builder = moduleRef.get(LogoUrlBuilder);

      expect(builder.build(KEY)).toBe(`${PUBLIC_URL}/${KEY}.webp`);
      expect(builder.build(null)).toBeNull();
      await moduleRef.close();
    });
  });
});
