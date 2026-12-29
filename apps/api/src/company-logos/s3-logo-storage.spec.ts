import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { LogoStorageError } from './logo-storage.error.js';
import { S3LogoStorage } from './s3-logo-storage.js';

/** Settings that point at a closed port. These tests never reach a server. */
const UNREACHABLE_SETTINGS: LogoStorageSettings = {
  endpoint: 'http://127.0.0.1:1',
  region: 'us-east-1',
  bucket: 'company-logos',
  publicUrl: 'http://127.0.0.1:1/company-logos',
  accessKeyId: 'access-key-for-tests',
  secretAccessKey: 'secret-key-for-tests',
};

const IMAGE = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);

describe('S3LogoStorage', () => {
  let storage: S3LogoStorage | undefined;

  afterEach(() => {
    storage?.onModuleDestroy();
    storage = undefined;
  });

  describe('when no settings are given', () => {
    it('reports that it is not configured', () => {
      storage = new S3LogoStorage(undefined);

      expect(storage.isConfigured).toBe(false);
    });

    it('refuses to save without sending anything, with reason not-configured', async () => {
      storage = new S3LogoStorage(undefined);

      const save = storage.save(IMAGE, new AbortController().signal);

      await expect(save).rejects.toBeInstanceOf(LogoStorageError);
      await expect(save).rejects.toMatchObject({
        reason: LogoStorageErrorReason.NOT_CONFIGURED,
      });
    });
  });

  describe('when settings are given', () => {
    it('reports that it is configured', () => {
      storage = new S3LogoStorage(UNREACHABLE_SETTINGS);

      expect(storage.isConfigured).toBe(true);
    });

    it('rethrows the caller reason, unchanged, when the signal is already aborted', async () => {
      storage = new S3LogoStorage(UNREACHABLE_SETTINGS);
      const controller = new AbortController();
      const reason = new Error('caller time limit');
      controller.abort(reason);

      await expect(storage.save(IMAGE, controller.signal)).rejects.toBe(reason);
    });

    describe('when the upload is already in flight', () => {
      let server: Server;

      beforeEach(async () => {
        server = createServer();
        await new Promise<void>((resolve) => {
          server.listen(0, '127.0.0.1', resolve);
        });
      });

      afterEach(async () => {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      });

      it('stops a request that never gets an answer, with the caller reason, once it has arrived', async () => {
        const { port } = server.address() as AddressInfo;
        storage = new S3LogoStorage({
          ...UNREACHABLE_SETTINGS,
          endpoint: `http://127.0.0.1:${port}`,
        });
        const requestArrived = new Promise<void>((resolve) => {
          server.once('request', () => resolve());
        });
        const controller = new AbortController();
        const reason = new Error('caller time limit');

        const save = storage.save(IMAGE, controller.signal);
        await requestArrived;
        controller.abort(reason);

        await expect(save).rejects.toBe(reason);
      });
    });
  });
});
