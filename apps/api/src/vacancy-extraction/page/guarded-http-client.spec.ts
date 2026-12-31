import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import type { RequestListener } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { inspect } from 'node:util';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LocalServers } from './__fixtures__/local-servers.helper-spec.js';
import {
  LOOPBACK,
  LoopbackAsPublicPolicy,
} from './__fixtures__/loopback-as-public.policy.helper-spec.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { GuardedLookup } from './guarded-lookup.js';
import { DEFAULT_HOST_RESOLVER_OPTIONS } from './host-resolver.constants.js';
import { HostResolver } from './host-resolver.js';
import type { GuardedRequest } from './interfaces/guarded-request.interface.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { PageUrlValidator } from './page-url.validator.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from './page.constants.js';
import { PublicAddressPolicy } from './public-address.policy.js';

const PRIVATE_ADDRESS = '10.0.0.1';
const PAGE_HTML = '<p>Backend developer</p>';
const FIXTURES = join(import.meta.dirname, '__fixtures__');
const TEST_CERTIFICATE = readFileSync(
  join(FIXTURES, 'test-only-self-signed.cert.pem'),
  'utf8',
);
const TEST_KEY = readFileSync(join(FIXTURES, 'test-only-self-signed.key.pem'));

const servePage: RequestListener = (_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(PAGE_HTML);
};

function redirectTo(location: string): RequestListener {
  return (_request, response) => {
    response.writeHead(302, { Location: location }).end();
  };
}

function failure(reason: PageFailureReason, status?: number): PageLoadError {
  return new PageLoadError(reason, status);
}

/** Redirects `/n` to `/n-1` with relative links; `/0` is the page. */
const countDown: RequestListener = (request, response) => {
  const left = Number(request.url?.slice(1));
  const answer = left === 0 ? servePage : redirectTo(`${left - 1}`);
  answer(request, response);
};

const hang: RequestListener = () => undefined;

const hangInBody: RequestListener = (_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' }).write('part');
};

/** Waits until the server side of a connection is closed. */
function waitForClose(socket: Socket): Promise<void> {
  // Not `once` of `node:events`: it rejects when the client resets the connection.
  return new Promise((done) => {
    if (socket.closed) {
      done();
      return;
    }
    socket.on('close', () => done());
  });
}

describe('GuardedHttpClient.get', () => {
  const resolve = vi.fn<HostResolver['resolve']>();
  let localServers: LocalServers;
  let caller: AbortController;

  beforeEach(() => {
    localServers = new LocalServers();
    caller = new AbortController();
    resolve.mockReset().mockResolvedValue([LOOPBACK]);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await localServers.closeAll();
  });

  function serveTls(listener: RequestListener): Promise<number> {
    return localServers.start(
      createHttpsServer({ cert: TEST_CERTIFICATE, key: TEST_KEY }, listener),
    );
  }

  function createClient(
    allowedPorts: number[],
    options: Partial<PageLoaderOptions> = {},
    policy: PublicAddressPolicy = new LoopbackAsPublicPolicy(),
  ): GuardedHttpClient {
    const allOptions = {
      ...DEFAULT_PAGE_LOADER_OPTIONS,
      allowedPorts,
      ...options,
    };
    return new GuardedHttpClient(
      new PageUrlValidator(policy, allOptions),
      new GuardedLookup({ resolve }, policy),
      allOptions,
    );
  }

  function buildRequest(
    url: string,
    overrides: Partial<GuardedRequest> = {},
  ): GuardedRequest {
    return {
      url,
      accept: 'text/html',
      allowedContentTypes: ['text/html'],
      signal: caller.signal,
      ...overrides,
    };
  }

  function getWithDeadline(port: number, deadlineMs: number) {
    const client = createClient([port]);
    const deadline = new DeadlineRunner();
    return deadline.run(
      caller.signal,
      deadlineMs,
      () => new PageLoadError(PageFailureReason.TIMEOUT),
      (signal) =>
        client.get(buildRequest(`http://jobs.test:${port}/`, { signal })),
    );
  }

  describe('a readable page', () => {
    it('returns the body, the content type and the URL', async () => {
      const port = await localServers.serve(servePage);

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/ad`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
      expect(response.contentType).toBe('text/html; charset=utf-8');
      expect(response.url.href).toBe(`http://jobs.test:${port}/ad`);
    });

    it('connects to a literal public IP without resolving it', async () => {
      const port = await localServers.serve(servePage);

      const response = await createClient([port]).get(
        buildRequest(`http://${LOOPBACK}:${port}/`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
      expect(resolve).not.toHaveBeenCalled();
    });

    it('sends only honest and neutral headers', async () => {
      const received = vi.fn();
      const port = await localServers.serve((request, response) => {
        received(request.method, request.url, request.headers);
        servePage(request, response);
      });

      await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/ad?id=1#apply`),
      );

      expect(received).toHaveBeenCalledExactlyOnceWith('GET', '/ad?id=1', {
        host: `jobs.test:${port}`,
        'user-agent': 'JobTracker/1.0 (vacancy autofill)',
        accept: 'text/html',
        'accept-encoding': 'identity',
        connection: 'close',
      });
    });

    it('accepts a body of exactly the size limit', async () => {
      const port = await localServers.serve(servePage);
      const client = createClient([port], { maxBodyBytes: PAGE_HTML.length });

      const response = await client.get(
        buildRequest(`http://jobs.test:${port}/`),
      );

      expect(response.body).toHaveLength(PAGE_HTML.length);
    });
  });

  describe('URL rules', () => {
    it.each([
      { label: 'text that is not a URL', url: 'jobs' },
      { label: 'an empty string', url: '' },
      { label: 'the file protocol', url: 'file:///etc/passwd' },
      { label: 'the ftp protocol', url: 'ftp://jobs.test/' },
      { label: 'a data URL', url: 'data:text/html,hello' },
      { label: 'a user name', url: 'http://user@jobs.test/' },
      { label: 'a password', url: 'http://:secret@jobs.test/' },
    ])('refuses $label', async ({ url }) => {
      await expect(
        createClient([80, 443]).get(buildRequest(url)),
      ).rejects.toEqual(failure(PageFailureReason.INVALID_URL));
    });

    it('accepts a URL of exactly 2048 characters and refuses a longer one', async () => {
      resolve.mockResolvedValue([PRIVATE_ADDRESS]);
      const url = 'http://jobs.test/'.padEnd(2048, 'a');

      await expect(createClient([80]).get(buildRequest(url))).rejects.toEqual(
        failure(PageFailureReason.FORBIDDEN_ADDRESS),
      );
      await expect(
        createClient([80]).get(buildRequest(`${url}a`)),
      ).rejects.toEqual(failure(PageFailureReason.URL_TOO_LONG));
    });

    it.each([
      'http://jobs.test:22/',
      'http://jobs.test:8080/',
      'https://jobs.test:8443/',
      'http://jobs.test:0/',
    ])('refuses the port of %s with the production options', async (url) => {
      const client = createClient([
        ...DEFAULT_PAGE_LOADER_OPTIONS.allowedPorts,
      ]);

      await expect(client.get(buildRequest(url))).rejects.toEqual(
        failure(PageFailureReason.FORBIDDEN_PORT),
      );
      expect(resolve).not.toHaveBeenCalled();
    });

    it.each([
      'http://jobs.test/',
      'https://jobs.test/',
      'http://jobs.test:443/',
      'https://jobs.test:80/',
    ])('lets the port of %s through to the address check', async (url) => {
      resolve.mockResolvedValue([PRIVATE_ADDRESS]);
      const client = createClient([
        ...DEFAULT_PAGE_LOADER_OPTIONS.allowedPorts,
      ]);

      await expect(client.get(buildRequest(url))).rejects.toEqual(
        failure(PageFailureReason.FORBIDDEN_ADDRESS),
      );
    });
  });

  describe('address rules', () => {
    it.each([
      '127.0.0.1',
      '2130706433',
      '0x7f000001',
      '0x7f.0.0.1',
      '0177.0.0.1',
      '017700000001',
      '127.1',
      '127.0.0.1.',
      '%31%32%37.0.0.1',
      '１２７.0.0.1',
      '0.0.0.0',
      '169.254.169.254',
      '[::1]',
      '[::]',
      '[::ffff:127.0.0.1]',
      '[::ffff:7f00:1]',
      '[64:ff9b::7f00:1]',
    ])('refuses the literal internal host %s', async (host) => {
      const onRequest = vi.fn(servePage);
      const port = await localServers.serve(onRequest);
      const client = createClient([port], {}, new PublicAddressPolicy());

      await expect(
        client.get(buildRequest(`http://${host}:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(onRequest).not.toHaveBeenCalled();
    });

    it.each([
      { label: 'only a private address', addresses: [PRIVATE_ADDRESS] },
      {
        label: 'a public, then a private address',
        addresses: [LOOPBACK, PRIVATE_ADDRESS],
      },
      {
        label: 'a private, then a public address',
        addresses: [PRIVATE_ADDRESS, LOOPBACK],
      },
      {
        label: 'a public address and IPv6 loopback',
        addresses: [LOOPBACK, '::1'],
      },
    ])('refuses a host with $label', async ({ addresses }) => {
      const onRequest = vi.fn(servePage);
      const port = await localServers.serve(onRequest);
      resolve.mockResolvedValue(addresses);

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(onRequest).not.toHaveBeenCalled();
    });

    it('refuses localhost through the system resolver', async () => {
      const onRequest = vi.fn(servePage);
      const port = await localServers.serve(onRequest);
      const systemResolver = new HostResolver(DEFAULT_HOST_RESOLVER_OPTIONS);
      resolve.mockImplementation((host, signal) =>
        systemResolver.resolve(host, signal),
      );
      const client = createClient([port], {}, new PublicAddressPolicy());

      await expect(
        client.get(buildRequest(`http://localhost:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(onRequest).not.toHaveBeenCalled();
    });

    it('connects to the address it checked when DNS changes afterwards', async () => {
      const port = await localServers.serve(servePage);
      resolve
        .mockResolvedValueOnce([LOOPBACK])
        .mockResolvedValue([PRIVATE_ADDRESS]);

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
      expect(resolve).toHaveBeenCalledExactlyOnceWith(
        'jobs.test',
        expect.any(AbortSignal),
      );
    });

    it('resolves and checks the same host again on the next hop', async () => {
      const onRequest = vi.fn(redirectTo('/next'));
      const port = await localServers.serve(onRequest);
      resolve
        .mockResolvedValueOnce([LOOPBACK])
        .mockResolvedValueOnce([PRIVATE_ADDRESS]);

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(resolve).toHaveBeenCalledTimes(2);
      expect(onRequest).toHaveBeenCalledTimes(1);
    });

    it('reports a host that does not resolve', async () => {
      resolve.mockRejectedValue(new Error('ENOTFOUND'));

      await expect(
        createClient([80]).get(buildRequest('http://missing.test/')),
      ).rejects.toEqual(failure(PageFailureReason.DNS_FAILURE));
    });

    it('reports a host without addresses', async () => {
      resolve.mockResolvedValue([]);

      await expect(
        createClient([80]).get(buildRequest('http://empty.test/')),
      ).rejects.toEqual(failure(PageFailureReason.DNS_FAILURE));
    });
  });

  describe('redirects', () => {
    it('follows three redirects with relative targets', async () => {
      const port = await localServers.serve(countDown);

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/3`),
      );

      expect(response.url.href).toBe(`http://jobs.test:${port}/0`);
      expect(response.body.toString()).toBe(PAGE_HTML);
    });

    it('refuses the fourth redirect without requesting its target', async () => {
      const onRequest = vi.fn(countDown);
      const port = await localServers.serve(onRequest);

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/4`)),
      ).rejects.toEqual(failure(PageFailureReason.TOO_MANY_REDIRECTS));
      expect(onRequest).toHaveBeenCalledTimes(4);
    });

    it('does not request a literal internal target', async () => {
      const onInternalRequest = vi.fn(servePage);
      const internalPort = await localServers.serve(onInternalRequest);
      const port = await localServers.serve(
        redirectTo(`http://[::ffff:127.0.0.1]:${internalPort}/admin`),
      );

      await expect(
        createClient([port, internalPort]).get(
          buildRequest(`http://jobs.test:${port}/`),
        ),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(onInternalRequest).not.toHaveBeenCalled();
    });

    it('does not request a target whose name resolves to an internal address', async () => {
      const onInternalRequest = vi.fn(servePage);
      const internalPort = await localServers.serve(onInternalRequest);
      const port = await localServers.serve(
        redirectTo(`http://internal.test:${internalPort}/admin`),
      );
      resolve.mockImplementation((host) =>
        Promise.resolve(
          host === 'internal.test' ? [LOOPBACK, PRIVATE_ADDRESS] : [LOOPBACK],
        ),
      );

      await expect(
        createClient([port, internalPort]).get(
          buildRequest(`http://jobs.test:${port}/`),
        ),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_ADDRESS));
      expect(onInternalRequest).not.toHaveBeenCalled();
    });

    it('does not request a target on a forbidden port', async () => {
      const onOtherRequest = vi.fn(servePage);
      const otherPort = await localServers.serve(onOtherRequest);
      const port = await localServers.serve(
        redirectTo(`http://jobs.test:${otherPort}/`),
      );

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.FORBIDDEN_PORT));
      expect(onOtherRequest).not.toHaveBeenCalled();
    });

    it.each([
      { label: 'another protocol', location: 'file:///etc/passwd' },
      { label: 'credentials', location: 'http://user:pass@jobs.test/' },
      { label: 'an invalid URL', location: 'http://[broken/' },
    ])('refuses a target with $label', async ({ location }) => {
      const port = await localServers.serve(redirectTo(location));

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.INVALID_URL));
    });

    it.each([
      { label: 'raw', path: 'a'.repeat(2048) },
      { label: 'only after percent-encoding', path: '"'.repeat(700) },
      { label: 'only before parsing', path: 'a/../'.repeat(500) },
    ])(
      'does not request a target that is too long $label',
      async ({ path }) => {
        const onRequest = vi.fn(redirectTo(`/${path}`));
        const port = await localServers.serve(onRequest);

        await expect(
          createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
        ).rejects.toEqual(failure(PageFailureReason.URL_TOO_LONG));
        expect(onRequest).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      {
        label: 'reads raw UTF-8',
        bytes: Buffer.from('/työpaikat'),
        path: '/ty%C3%B6paikat',
      },
      {
        label: 'keeps latin1 that is not valid UTF-8',
        bytes: Buffer.from('/työpaikat', 'latin1'),
        path: '/ty%C3%B6paikat',
      },
      {
        label: 'keeps percent-encoded',
        bytes: Buffer.from('/ty%F6'),
        path: '/ty%F6',
      },
    ])('$label in the target', async ({ bytes, path }) => {
      const port = await localServers.serveRaw((socket) => {
        socket.write('HTTP/1.1 302 Found\r\nLocation: ');
        socket.write(bytes);
        socket.end('\r\nContent-Length: 0\r\n\r\n');
      });
      const hops: string[] = [];

      await expect(
        createClient([port], { maxRedirects: 1 }).get(
          buildRequest(`http://jobs.test:${port}/`, {
            beforeRequest: (url) => {
              hops.push(url.pathname);
              return Promise.resolve();
            },
          }),
        ),
      ).rejects.toEqual(failure(PageFailureReason.TOO_MANY_REDIRECTS));
      expect(hops).toEqual(['/', path]);
    });

    it('refuses a redirect without a Location', async () => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(302).end();
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.INVALID_REDIRECT));
    });

    it('follows a redirect without waiting for its body', async () => {
      const port = await localServers.serve((request, response) => {
        if (request.url === '/page') {
          servePage(request, response);
          return;
        }
        response.writeHead(302, { Location: '/page' }).write('endless');
      });

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
    });
  });

  describe('beforeRequest', () => {
    it('receives the URL of every hop', async () => {
      const port = await localServers.serve((request, response) => {
        const answer = request.url === '/new' ? servePage : redirectTo('/new');
        answer(request, response);
      });
      const hops: string[] = [];

      await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/old`, {
          beforeRequest: (url) => {
            hops.push(url.href);
            return Promise.resolve();
          },
        }),
      );

      expect(hops).toEqual([
        `http://jobs.test:${port}/old`,
        `http://jobs.test:${port}/new`,
      ]);
    });

    it('sends nothing and rethrows when it rejects', async () => {
      const port = await localServers.serve(servePage);
      const refusal = new Error('refused by the hook');

      await expect(
        createClient([port]).get(
          buildRequest(`http://jobs.test:${port}/`, {
            beforeRequest: () => Promise.reject(refusal),
          }),
        ),
      ).rejects.toBe(refusal);
      expect(resolve).not.toHaveBeenCalled();
      expect(localServers.sockets).toHaveLength(0);
    });

    it('does not request a redirect target it rejects', async () => {
      const onRequest = vi.fn(redirectTo('/private'));
      const port = await localServers.serve(onRequest);
      const refusal = new Error('refused by the hook');

      await expect(
        createClient([port]).get(
          buildRequest(`http://jobs.test:${port}/`, {
            beforeRequest: (url) =>
              url.pathname === '/private'
                ? Promise.reject(refusal)
                : Promise.resolve(),
          }),
        ),
      ).rejects.toBe(refusal);
      expect(onRequest).toHaveBeenCalledTimes(1);
    });

    it('is not called for a URL that breaks the URL rules', async () => {
      const beforeRequest = vi.fn(() => Promise.resolve());

      await expect(
        createClient([80]).get(
          buildRequest('http://169.254.169.254/', { beforeRequest }),
        ),
      ).rejects.toThrow(PageLoadError);
      expect(beforeRequest).not.toHaveBeenCalled();
    });

    it('cannot change the URL that is requested', async () => {
      const onRequest = vi.fn(servePage);
      const port = await localServers.serve(onRequest);

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/ad`, {
          beforeRequest: (url) => {
            url.hostname = 'other.test';
            return Promise.resolve();
          },
        }),
      );

      expect(response.url.hostname).toBe('jobs.test');
      expect(resolve).toHaveBeenCalledExactlyOnceWith(
        'jobs.test',
        expect.any(AbortSignal),
      );
    });
  });

  describe('refused responses', () => {
    it.each([304, 404, 429, 500])('reports the status %i', async (status) => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(status, { 'Content-Type': 'text/html' }).end();
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toMatchObject({ reason: PageFailureReason.BAD_STATUS, status });
    });

    it.each([
      {
        label: 'with an Upgrade header',
        head: 'Upgrade: websocket\r\nConnection: Upgrade\r\n',
      },
      { label: 'without an Upgrade header', head: '' },
    ])('refuses a protocol switch $label', async ({ head }) => {
      const port = await localServers.serveRaw((socket) =>
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${head}\r\n`),
      );

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.BAD_STATUS, 101));
    });

    it('refuses a flood of informational responses', async () => {
      const port = await localServers.serveRaw((socket) =>
        socket.write('HTTP/1.1 100 C\r\n\r\n'.repeat(1000)),
      );

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.BAD_STATUS, 100));
    });

    it('accepts a few informational responses before the page', async () => {
      const port = await localServers.serveRaw((socket) =>
        socket.end(
          `HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 103 Early Hints\r\nLink: </a.css>\r\n\r\nHTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${PAGE_HTML.length}\r\n\r\n${PAGE_HTML}`,
        ),
      );

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
    });

    it.each([
      { label: 'JSON', contentType: 'application/json' },
      { label: 'a PDF', contentType: 'application/pdf' },
      { label: 'a similar type', contentType: 'text/html-sandboxed' },
      { label: 'an empty type', contentType: '' },
    ])('refuses $label before the body arrives', async ({ contentType }) => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(200, { 'Content-Type': contentType });
        response.flushHeaders();
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.UNSUPPORTED_CONTENT_TYPE));
    });

    it('refuses a missing content type when a list is given', async () => {
      const port = await localServers.serve((_request, response) =>
        response.end('text'),
      );

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.UNSUPPORTED_CONTENT_TYPE));
    });

    it('accepts a missing content type when no list is given', async () => {
      const port = await localServers.serve((_request, response) =>
        response.end('text'),
      );

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/`, {
          allowedContentTypes: undefined,
        }),
      );

      expect(response.body.toString()).toBe('text');
    });

    it('matches the content type without regard to case', async () => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(200, { 'Content-Type': 'Text/HTML ;charset=utf-8' });
        response.end(PAGE_HTML);
      });

      const response = await createClient([port]).get(
        buildRequest(`http://jobs.test:${port}/`),
      );

      expect(response.body.toString()).toBe(PAGE_HTML);
    });

    it('refuses a compressed response', async () => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Encoding': 'gzip',
        });
        response.flushHeaders();
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.UNSUPPORTED_ENCODING));
    });

    it('refuses a large body by its Content-Length before it arrives', async () => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Length': '1001',
        });
        response.flushHeaders();
      });

      await expect(
        createClient([port], { maxBodyBytes: 1000 }).get(
          buildRequest(`http://jobs.test:${port}/`),
        ),
      ).rejects.toEqual(failure(PageFailureReason.TOO_LARGE));
    });

    it('stops an endless chunked body and closes the connection', async () => {
      const port = await localServers.serve((_request, response) => {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        const writeMore = (): void => {
          response.write('x'.repeat(500), () => {
            if (!response.destroyed) {
              setImmediate(writeMore);
            }
          });
        };
        writeMore();
      });

      await expect(
        createClient([port], { maxBodyBytes: 1000 }).get(
          buildRequest(`http://jobs.test:${port}/`),
        ),
      ).rejects.toEqual(failure(PageFailureReason.TOO_LARGE));
      await waitForClose(localServers.sockets[0]);
    });

    it('survives a connection reset right after a refused response', async () => {
      const port = await localServers.serveRaw((socket) => {
        socket.write('HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\n\r\n');
        socket.resetAndDestroy();
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toThrow(PageLoadError);
      // An unhandled `error` event fails the Vitest run.
      await waitForClose(localServers.sockets[0]);
      await new Promise((done) => setImmediate(done));
    });
  });

  describe('connection failures', () => {
    it('reports a refused connection', async () => {
      const port = await localServers.serve(servePage);
      await localServers.closeAll();

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.CONNECTION_FAILURE));
    });

    it.each([
      { label: 'no answer', answer: '' },
      {
        label: 'an answer that is not HTTP',
        answer: 'SSH-2.0-OpenSSH_9.9\r\n',
      },
      {
        label: 'a truncated body',
        answer:
          'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 100\r\n\r\npart',
      },
    ])('reports $label', async ({ answer }) => {
      const port = await localServers.serveRaw((socket) => socket.end(answer));

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.CONNECTION_FAILURE));
    });

    it('refuses a self-signed certificate even when the environment allows it', async () => {
      vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
      const onRequest = vi.fn(servePage);
      const port = await serveTls(onRequest);

      await expect(
        createClient([port]).get(buildRequest(`https://jobs.test:${port}/`)),
      ).rejects.toEqual(failure(PageFailureReason.TLS_FAILURE));
      expect(onRequest).not.toHaveBeenCalled();
    });

    describe('with a trusted certificate for jobs.test', () => {
      const defaultCertificates = getCACertificates('default');

      beforeEach(() => {
        setDefaultCACertificates([...defaultCertificates, TEST_CERTIFICATE]);
      });

      afterEach(() => {
        setDefaultCACertificates(defaultCertificates);
      });

      it('reads a page over HTTPS', async () => {
        const port = await serveTls(servePage);

        const response = await createClient([port]).get(
          buildRequest(`https://jobs.test:${port}/`),
        );

        expect(response.body.toString()).toBe(PAGE_HTML);
      });

      it('refuses the certificate for another host name', async () => {
        const onRequest = vi.fn(servePage);
        const port = await serveTls(onRequest);

        await expect(
          createClient([port]).get(buildRequest(`https://other.test:${port}/`)),
        ).rejects.toEqual(failure(PageFailureReason.TLS_FAILURE));
        expect(onRequest).not.toHaveBeenCalled();
      });
    });

    it('does not keep the URL or the original error', async () => {
      resolve.mockRejectedValue(new Error('getaddrinfo ENOTFOUND secret.test'));

      const error: unknown = await createClient([80])
        .get(buildRequest('http://secret.test/path?q=1'))
        .catch((reason: unknown) => reason);

      expect(inspect(error)).toContain('page load failed: dns-failure');
      expect(inspect(error)).not.toContain('secret.test');
    });
  });

  describe('time limit and cancellation', () => {
    it.each([
      { label: 'headers never arrive', listener: hang },
      { label: 'the body never ends', listener: hangInBody },
    ])('times out when $label', async ({ listener }) => {
      const port = await localServers.serve(listener);

      await expect(getWithDeadline(port, 50)).rejects.toEqual(
        failure(PageFailureReason.TIMEOUT),
      );
    });

    it('times out when DNS hangs, and ignores its late answer', async () => {
      const onRequest = vi.fn(servePage);
      const port = await localServers.serve(onRequest);
      let answerLate: (addresses: string[]) => void = () => undefined;
      resolve.mockReturnValue(
        new Promise((answer) => {
          answerLate = answer;
        }),
      );

      await expect(getWithDeadline(port, 50)).rejects.toEqual(
        failure(PageFailureReason.TIMEOUT),
      );
      answerLate([LOOPBACK]);
      await new Promise((done) => setImmediate(done));

      expect(onRequest).not.toHaveBeenCalled();
    });

    it('rethrows the abort reason of the caller and closes the connection', async () => {
      const reason = new Error('client disconnected');
      const port = await localServers.serve(() => {
        caller.abort(reason);
      });

      await expect(
        createClient([port]).get(buildRequest(`http://jobs.test:${port}/`)),
      ).rejects.toBe(reason);
      await waitForClose(localServers.sockets[0]);
    });

    it('does nothing when the signal is already aborted', async () => {
      const reason = new Error('client disconnected');
      const beforeRequest = vi.fn(() => Promise.resolve());
      caller.abort(reason);

      await expect(
        createClient([80]).get(
          buildRequest('http://jobs.test/', { beforeRequest }),
        ),
      ).rejects.toBe(reason);
      expect(beforeRequest).not.toHaveBeenCalled();
      expect(resolve).not.toHaveBeenCalled();
    });

    it('sends nothing when the signal is aborted during beforeRequest', async () => {
      const reason = new Error('client disconnected');

      await expect(
        createClient([80]).get(
          buildRequest('http://jobs.test/', {
            beforeRequest: () => {
              caller.abort(reason);
              return Promise.resolve();
            },
          }),
        ),
      ).rejects.toBe(reason);
      expect(resolve).not.toHaveBeenCalled();
    });

    it('leaves no abort listener after a success', async () => {
      const port = await localServers.serve(servePage);

      await createClient([port]).get(buildRequest(`http://jobs.test:${port}/`));

      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
    });

    it('leaves no abort listener after a failure', async () => {
      resolve.mockRejectedValue(new Error('ENOTFOUND'));

      await expect(
        createClient([80]).get(buildRequest('http://jobs.test/')),
      ).rejects.toThrow(PageLoadError);

      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0);
    });
  });
});
