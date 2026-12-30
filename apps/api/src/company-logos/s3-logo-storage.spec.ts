import { createServer, type Server } from 'node:http';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { LogoStorageError } from './logo-storage.error.js';
import { S3LogoStorage } from './s3-logo-storage.js';

/** The TCP port a listening local server is bound to. Fails the test when there is none. */
function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the local server is not listening on a TCP port');
  }
  return address.port;
}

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
        const port = portOf(server);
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

    describe('when the storage answers with an error', () => {
      /** Closes every stub server started by the current test. */
      const closeStubs: Array<() => Promise<void>> = [];

      afterEach(async () => {
        for (const close of closeStubs.splice(0)) {
          await close();
        }
      });

      /**
       * Starts a local server that answers every request with the given status, content type and
       * body, and returns its endpoint. The test closes it through `closeStubs`.
       */
      async function startStub(
        status: number,
        contentType: string,
        body: string,
      ): Promise<string> {
        const server = createServer((_request, response) => {
          response.writeHead(status, {
            'content-type': contentType,
            'content-length': Buffer.byteLength(body),
          });
          response.end(body);
        });
        await new Promise<void>((resolve) => {
          server.listen(0, '127.0.0.1', resolve);
        });
        closeStubs.push(
          () =>
            new Promise<void>((resolve, reject) => {
              server.closeAllConnections();
              server.close((error) => (error ? reject(error) : resolve()));
            }),
        );
        const port = portOf(server);
        return `http://127.0.0.1:${port}`;
      }

      it('reports the status of a 502 with an HTML body, which the SDK does not parse as XML', async () => {
        const endpoint = await startStub(
          502,
          'text/html',
          '<html><body>Bad Gateway</body></html>',
        );
        storage = new S3LogoStorage({ ...UNREACHABLE_SETTINGS, endpoint });

        await expect(
          storage.save(IMAGE, new AbortController().signal),
        ).rejects.toMatchObject({
          reason: LogoStorageErrorReason.HTTP_STATUS,
          status: 502,
        });
      });

      it('reports the status of a 402 with a plain text body', async () => {
        const endpoint = await startStub(402, 'text/plain', 'Payment Required');
        storage = new S3LogoStorage({ ...UNREACHABLE_SETTINGS, endpoint });

        await expect(
          storage.save(IMAGE, new AbortController().signal),
        ).rejects.toMatchObject({
          reason: LogoStorageErrorReason.HTTP_STATUS,
          status: 402,
        });
      });

      it('reports the status of a 403 with an XML error body', async () => {
        const endpoint = await startStub(
          403,
          'application/xml',
          '<?xml version="1.0" encoding="UTF-8"?><Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>',
        );
        storage = new S3LogoStorage({ ...UNREACHABLE_SETTINGS, endpoint });

        await expect(
          storage.save(IMAGE, new AbortController().signal),
        ).rejects.toMatchObject({
          reason: LogoStorageErrorReason.HTTP_STATUS,
          status: 403,
        });
      });

      it('reports a refused connection as network, with its machine code', async () => {
        storage = new S3LogoStorage(UNREACHABLE_SETTINGS);

        await expect(
          storage.save(IMAGE, new AbortController().signal),
        ).rejects.toMatchObject({
          reason: LogoStorageErrorReason.NETWORK,
          code: 'ECONNREFUSED',
        });
      });
    });
  });
});
