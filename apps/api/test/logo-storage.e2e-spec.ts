import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { validateEnv } from '@/config/env.validation.js';
import { CompanyLogosModule } from '@/company-logos/company-logos.module.js';
import { LogoStorageErrorReason } from '@/company-logos/enums/logo-storage-error-reason.enum.js';
import type { LogoStorageSettings } from '@/company-logos/interfaces/logo-storage-settings.interface.js';
import { LogoDraftStore } from '@/company-logos/logo-draft.store.js';
import { LogoStorageError } from '@/company-logos/logo-storage.error.js';
import { LogoStorage } from '@/company-logos/logo-storage.js';
import { LogoStorageSettingsReader } from '@/company-logos/logo-storage-settings.reader.js';
import { S3LogoStorage } from '@/company-logos/s3-logo-storage.js';

/** A valid 1x1 WebP image of 44 bytes. */
const IMAGE = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);

/** SHA-256 of `IMAGE` in hex. Written out, so the test does not repeat the implementation. */
const IMAGE_KEY =
  'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';

/** A wrong secret for the same access key. The storage must refuse it. */
const WRONG_SECRET = 'wrong-secret-value-16';

/** A closed local port: nothing listens there, so the connection is refused. */
const UNREACHABLE_ENDPOINT = 'http://127.0.0.1:1';

/** The year-long, immutable cache policy of a stored logo. */
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * Stores logos in the local SeaweedFS of the e2e stack, through the real storage and the real
 * configuration. The e2e configuration allows only a loopback endpoint, so these tests never
 * reach a production bucket. The uploaded object is deleted after the suite.
 */
describe('LogoStorage against the local object storage', () => {
  let moduleRef: TestingModule;
  let settings: LogoStorageSettings;
  let storage: LogoStorage;
  let cleanupClient: S3Client;
  const extraStorages: S3LogoStorage[] = [];

  beforeAll(async () => {
    // The drafts store needs the global Redis client, which this storage test does not use.
    moduleRef = await Test.createTestingModule({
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
    const configured = moduleRef.get(LogoStorageSettingsReader).read();
    if (configured === undefined) {
      throw new Error(
        'logo storage settings are missing in the e2e environment',
      );
    }
    settings = configured;
    storage = moduleRef.get(LogoStorage);
    cleanupClient = new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
    });
  });

  afterAll(async () => {
    await cleanupClient.send(
      new DeleteObjectCommand({
        Bucket: settings.bucket,
        Key: `${IMAGE_KEY}.webp`,
      }),
    );
    cleanupClient.destroy();
    for (const extra of extraStorages) {
      extra.onModuleDestroy();
    }
    await moduleRef.close();
  });

  it('serves the stored image without credentials, with the image type and the year-long cache', async () => {
    const key = await storage.save(IMAGE, new AbortController().signal);

    const response = await fetch(`${settings.publicUrl}/${key}.webp`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('cache-control')).toBe(CACHE_CONTROL);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(IMAGE);
  });

  it('returns the SHA-256 of the image bytes as the key', async () => {
    const key = await storage.save(IMAGE, new AbortController().signal);

    expect(key).toBe(IMAGE_KEY);
  });

  it('returns the same key when the same image is saved twice', async () => {
    const first = await storage.save(IMAGE, new AbortController().signal);
    const second = await storage.save(IMAGE, new AbortController().signal);

    expect(second).toBe(first);
  });

  it('refuses an upload without credentials', async () => {
    const response = await fetch(
      `${settings.endpoint}/${settings.bucket}/unsigned-upload.webp`,
      {
        method: 'PUT',
        body: new Uint8Array(IMAGE),
        headers: { 'content-type': 'image/webp' },
      },
    );

    expect(response.status).toBe(403);
  });

  it('rejects a wrong secret with a safe error that holds no secret', async () => {
    const wrongSecret = new S3LogoStorage({
      ...settings,
      secretAccessKey: WRONG_SECRET,
    });
    extraStorages.push(wrongSecret);

    const save = wrongSecret.save(IMAGE, new AbortController().signal);

    await expect(save).rejects.toBeInstanceOf(LogoStorageError);
    await expect(save).rejects.toMatchObject({
      reason: LogoStorageErrorReason.HTTP_STATUS,
      status: 403,
    });
    await expect(save).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(WRONG_SECRET),
      }),
    );
  });

  it('rejects an unreachable endpoint with a network error and its code', async () => {
    const unreachable = new S3LogoStorage({
      ...settings,
      endpoint: UNREACHABLE_ENDPOINT,
    });
    extraStorages.push(unreachable);

    const save = unreachable.save(IMAGE, new AbortController().signal);

    await expect(save).rejects.toMatchObject({
      reason: LogoStorageErrorReason.NETWORK,
      code: 'ECONNREFUSED',
    });
    await expect(save).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(settings.secretAccessKey),
      }),
    );
  });

  it('stops with the caller reason when the signal is already aborted', async () => {
    const controller = new AbortController();
    const reason = new Error('caller time limit');
    controller.abort(reason);

    await expect(storage.save(IMAGE, controller.signal)).rejects.toBe(reason);
  });
});
