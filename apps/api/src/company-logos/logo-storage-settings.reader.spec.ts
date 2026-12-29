import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { LogoStorageSettingsReader } from './logo-storage-settings.reader.js';

const ENDPOINT = 'https://storage.example.test';
const REGION = 'us-east-1';
const BUCKET = 'company-logos';
const PUBLIC_URL = 'https://storage.example.test/company-logos';
const ACCESS_KEY_ID = 'access-key-for-tests';
const SECRET_ACCESS_KEY = 'secret-key-for-tests';

/** The S3 variables. Each test sets or removes them explicitly, so no value leaks between tests. */
const S3_NAMES = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_PUBLIC_URL',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

/** Sets the given S3 variables in `process.env` and removes the others. */
function setS3Env(values: Partial<Record<(typeof S3_NAMES)[number], string>>) {
  for (const name of S3_NAMES) {
    const value = values[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

/** Builds the reader on the real `ConfigModule`, without validation, so partial settings reach it. */
async function buildReader(): Promise<LogoStorageSettingsReader> {
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true })],
    providers: [LogoStorageSettingsReader],
  }).compile();
  return moduleRef.get(LogoStorageSettingsReader);
}

describe('LogoStorageSettingsReader.read', () => {
  afterEach(() => {
    setS3Env({});
  });

  it('returns undefined when no credentials are set', async () => {
    setS3Env({});
    const reader = await buildReader();

    expect(reader.read()).toBeUndefined();
  });

  it('returns undefined when no credentials are set, even if the other four values are set', async () => {
    setS3Env({
      S3_ENDPOINT: ENDPOINT,
      S3_REGION: REGION,
      S3_BUCKET: BUCKET,
      S3_PUBLIC_URL: PUBLIC_URL,
    });
    const reader = await buildReader();

    expect(reader.read()).toBeUndefined();
  });

  it('returns exactly the six values when all of them are set', async () => {
    setS3Env({
      S3_ENDPOINT: ENDPOINT,
      S3_REGION: REGION,
      S3_BUCKET: BUCKET,
      S3_PUBLIC_URL: PUBLIC_URL,
      S3_ACCESS_KEY_ID: ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: SECRET_ACCESS_KEY,
    });
    const reader = await buildReader();

    expect(reader.read()).toStrictEqual({
      endpoint: ENDPOINT,
      region: REGION,
      bucket: BUCKET,
      publicUrl: PUBLIC_URL,
      accessKeyId: ACCESS_KEY_ID,
      secretAccessKey: SECRET_ACCESS_KEY,
    });
  });

  it('throws an error that names the missing variable and leaves the access key out', async () => {
    setS3Env({
      S3_ENDPOINT: ENDPOINT,
      S3_REGION: REGION,
      S3_PUBLIC_URL: PUBLIC_URL,
      S3_ACCESS_KEY_ID: ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: SECRET_ACCESS_KEY,
    });
    const reader = await buildReader();

    expect(() => reader.read()).toThrow(
      new TypeError('Configuration key "S3_BUCKET" does not exist'),
    );
  });
});
