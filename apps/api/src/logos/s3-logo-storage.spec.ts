import { createHash } from 'node:crypto';
import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import { inspect } from 'node:util';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { LogoImageType } from '@/vacancy-extraction/logo/enums/logo-image-type.enum.js';
import type { LogoImage } from '@/vacancy-extraction/logo/interfaces/logo-image.interface.js';
import { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';
import { LogoStorageError } from './logo-storage.error.js';
import { S3LogoStorage } from './s3-logo-storage.js';

const ACCESS_KEY_ID = 'spec-access-key-id';
const SECRET_ACCESS_KEY = 'spec-secret-access-key';
const BUCKET = 'spec-logo-bucket';

const IMAGE: LogoImage = {
  bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0d, 0x0a]),
  type: LogoImageType.PNG,
};
const IMAGE_KEY = createHash('sha256').update(IMAGE.bytes).digest('hex');

/** The shortest `Retry-After` that makes the SDK wait: the header counts whole seconds. */
const RETRY_AFTER_SECONDS = 1;
/** A second try would be due within this time of the rejection, so waiting it out is enough. */
const RETRY_DUE_MS = RETRY_AFTER_SECONDS * 1000;

interface ReceivedRequest {
  readonly method: string | undefined;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

/** Answers the request with the given index; answering nothing leaves it hanging. */
type Answer = (response: ServerResponse, index: number) => void;

const succeed: Answer = (response) => {
  response.writeHead(200).end();
};

const failWith =
  (status: number, headers: Record<string, string> = {}): Answer =>
  (response) => {
    response.writeHead(status, headers).end();
  };

function close(server: Server): Promise<void> {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(() => resolve()));
}

/** The rejection of an upload that is expected to fail. */
async function failureOf(upload: Promise<string>): Promise<unknown> {
  return upload.then(
    () => {
      throw new Error('the upload succeeded');
    },
    (error: unknown) => error,
  );
}

function liveSignal(): AbortSignal {
  return new AbortController().signal;
}

describe('S3LogoStorage', () => {
  const servers: Server[] = [];
  const storages: S3LogoStorage[] = [];
  let received: ReceivedRequest[];

  beforeEach(() => {
    received = [];
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    storages.splice(0).forEach((storage) => storage.onApplicationShutdown());
    await Promise.all(servers.splice(0).map(close));
  });

  async function startServer(
    answer: Answer,
  ): Promise<{ server: Server; endpoint: string }> {
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        received.push({
          method: request.method,
          url: request.url ?? '',
          headers: request.headers,
          body: Buffer.concat(chunks),
        });
        answer(response, received.length - 1);
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('stub storage has no TCP port');
    }
    return { server, endpoint: `http://127.0.0.1:${address.port}` };
  }

  function buildStorage(endpoint: string | undefined): S3LogoStorage {
    const storage = new S3LogoStorage(
      {
        endpoint,
        region: 'us-east-1',
        bucket: BUCKET,
        accessKeyId: endpoint === undefined ? undefined : ACCESS_KEY_ID,
        secretAccessKey: SECRET_ACCESS_KEY,
      },
      new ErrorCodeReader(),
    );
    storages.push(storage);
    return storage;
  }

  async function storageAnswering(answer: Answer): Promise<S3LogoStorage> {
    return buildStorage((await startServer(answer)).endpoint);
  }

  it('puts the exact bytes once, path-style, under their SHA-256', async () => {
    const storage = await storageAnswering(succeed);

    const key = await storage.store(IMAGE, liveSignal());

    expect(key).toBe(IMAGE_KEY);
    expect(received).toHaveLength(1);
    expect(received[0].method).toBe('PUT');
    expect(received[0].url.split('?')[0]).toBe(`/${BUCKET}/${IMAGE_KEY}`);
    expect(received[0].body).toEqual(IMAGE.bytes);
  });

  it('sends the type and cache headers, signed with the key id and without checksums', async () => {
    const storage = await storageAnswering(succeed);

    await storage.store(IMAGE, liveSignal());

    const { headers } = received[0];
    expect(headers['content-type']).toBe('image/png');
    expect(headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(headers.authorization).toContain(`Credential=${ACCESS_KEY_ID}/`);
    expect(headers['content-encoding']).toBeUndefined();
    expect(headers['x-amz-trailer']).toBeUndefined();
    expect(headers['x-amz-sdk-checksum-algorithm']).toBeUndefined();
  });

  it('succeeds on the second try after a 500', async () => {
    const storage = await storageAnswering((response, index) =>
      (index === 0 ? failWith(500) : succeed)(response, index),
    );

    const key = await storage.store(IMAGE, liveSignal());

    expect(key).toBe(IMAGE_KEY);
    expect(received).toHaveLength(2);
  });

  it.each([
    { status: 500, requests: 2 },
    { status: 403, requests: 1 },
  ])(
    'fails with status $status after $requests requests',
    async ({ status, requests }) => {
      const storage = await storageAnswering(failWith(status));

      const error = await failureOf(storage.store(IMAGE, liveSignal()));

      expect(error).toBeInstanceOf(LogoStorageError);
      expect(error).toMatchObject({
        reason: LogoStorageErrorReason.HTTP_STATUS,
        status,
      });
      expect(received).toHaveLength(requests);
    },
  );

  it('reports the network code when the connection is refused', async () => {
    const { server, endpoint } = await startServer(succeed);
    await close(server);
    const storage = buildStorage(endpoint);

    const error = await failureOf(storage.store(IMAGE, liveSignal()));

    expect(error).toMatchObject({
      reason: LogoStorageErrorReason.REQUEST_FAILED,
      code: 'ECONNREFUSED',
    });
  });

  it('keeps the SDK error, credentials and address out of the thrown error', async () => {
    const { endpoint } = await startServer((response) => {
      response
        .writeHead(403, { 'Content-Type': 'application/xml' })
        .end(
          `<Error><Code>AccessDenied</Code><Message>${ACCESS_KEY_ID} ${BUCKET}</Message></Error>`,
        );
    });
    const storage = buildStorage(endpoint);

    const error = await failureOf(storage.store(IMAGE, liveSignal()));

    const exposed = [
      String(error),
      JSON.stringify(error),
      inspect(error, { depth: null, showHidden: true }),
    ].join('\n');
    for (const secret of [
      ACCESS_KEY_ID,
      SECRET_ACCESS_KEY,
      BUCKET,
      new URL(endpoint).host,
      'AccessDenied',
    ]) {
      expect(exposed).not.toContain(secret);
    }
    expect(error).not.toHaveProperty('cause');
  });

  it('rejects with the abort reason while the storage does not answer', async () => {
    const controller = new AbortController();
    const reason = new Error('logo step timed out');
    const storage = await storageAnswering(() => controller.abort(reason));

    const error = await failureOf(storage.store(IMAGE, controller.signal));

    expect(error).toBe(reason);
    expect(received).toHaveLength(1);
  });

  it('rejects at once during a Retry-After wait and sends nothing more', async () => {
    const controller = new AbortController();
    const reason = new Error('logo step timed out');
    let abortedAt = 0;
    const storage = await storageAnswering((response) => {
      failWith(503, { 'Retry-After': String(RETRY_AFTER_SECONDS) })(
        response,
        0,
      );
      setTimeout(() => {
        abortedAt = performance.now();
        controller.abort(reason);
      }, 100);
    });

    const error = await failureOf(storage.store(IMAGE, controller.signal));
    const rejectedAfterMs = performance.now() - abortedAt;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DUE_MS));

    expect(error).toBe(reason);
    expect(rejectedAfterMs).toBeLessThan(200);
    expect(received).toHaveLength(1);
  });

  it('sends no request when the signal is already aborted', async () => {
    const storage = await storageAnswering(succeed);
    const reason = new Error('client left');

    const error = await failureOf(
      storage.store(IMAGE, AbortSignal.abort(reason)),
    );

    expect(error).toBe(reason);
    expect(received).toHaveLength(0);
  });

  it('ignores AWS_USE_FIPS_ENDPOINT from the environment', async () => {
    vi.stubEnv('AWS_USE_FIPS_ENDPOINT', 'true');
    const storage = await storageAnswering(succeed);

    const key = await storage.store(IMAGE, liveSignal());

    expect(key).toBe(IMAGE_KEY);
  });

  it('is off without an access key and rejects an upload', async () => {
    const storage = buildStorage(undefined);

    const error = await failureOf(storage.store(IMAGE, liveSignal()));

    expect(storage.isConfigured()).toBe(false);
    expect(error).toMatchObject({
      reason: LogoStorageErrorReason.NOT_CONFIGURED,
    });
  });
});
