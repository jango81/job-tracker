import { Logger } from '@nestjs/common';
import type { RequestListener } from 'node:http';
import { LOGO_IMAGE_LIMITS } from '@/company-logos/company-logos.constants.js';
import { LocalServers } from './__fixtures__/local-servers.helper-spec.js';
import {
  LOOPBACK,
  LoopbackAsPublicPolicy,
} from './__fixtures__/loopback-as-public.policy.helper-spec.js';
import { CompanyLogoLoader } from './company-logo-loader.js';
import type { HostResolver } from './host-resolver.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { GuardedLookup } from './guarded-lookup.js';
import { PageUrlValidator } from './page-url.validator.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from './page.constants.js';
import { RobotsPolicy } from './robots-policy.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';

const PNG_BYTES = Buffer.from('89504e470d0a1a0a0000000d', 'hex');
/** Internal link that must never be requested; a literal IP is refused before any connection. */
const INTERNAL_LOGO_LINK = 'http://169.254.169.254:80/latest/logo.png';

const serveImage: RequestListener = (_request, response) => {
  response.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG_BYTES);
};

const serveNotFound: RequestListener = (_request, response) => {
  response.writeHead(404).end();
};

const hang: RequestListener = () => undefined;

function serveRobots(rules: string): RequestListener {
  return (_request, response) => {
    response.end(`User-agent: *\n${rules}`);
  };
}

function redirectTo(location: string): RequestListener {
  return (_request, response) => {
    response.writeHead(302, { Location: location }).end();
  };
}

/** A body one byte over the limit, sent in chunks so that no Content-Length is set. */
const serveOversizedImage: RequestListener = (_request, response) => {
  response.writeHead(200, { 'Content-Type': 'image/png' });
  response.write(Buffer.alloc(LOGO_IMAGE_LIMITS.maxInputBytes + 1));
  response.end();
};

describe('CompanyLogoLoader.load', () => {
  const resolve = vi.fn<HostResolver['resolve']>();
  let localServers: LocalServers;
  let caller: AbortController;
  let log: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localServers = new LocalServers();
    caller = new AbortController();
    resolve.mockReset().mockResolvedValue([LOOPBACK]);
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await localServers.closeAll();
  });

  function createLoader(allowedPorts: number[]): CompanyLogoLoader {
    const options: PageLoaderOptions = {
      ...DEFAULT_PAGE_LOADER_OPTIONS,
      allowedPorts,
    };
    const addresses = new LoopbackAsPublicPolicy();
    const client = new GuardedHttpClient(
      new PageUrlValidator(addresses, options),
      new GuardedLookup({ resolve }, addresses),
      options,
    );
    return new CompanyLogoLoader(
      client,
      new RobotsPolicy(client, new RobotsTxtReducer(), options),
    );
  }

  /** Serves a site by path; a missing path answers 404. */
  function serveSite(
    routes: Record<string, RequestListener>,
    onRequest: (path: string) => void = () => undefined,
  ): Promise<number> {
    return localServers.serve((request, response) => {
      const path = request.url ?? '';
      onRequest(path);
      (routes[path] ?? serveNotFound)(request, response);
    });
  }

  it('returns the bytes of the logo', async () => {
    const port = await serveSite({ '/logo.png': serveImage });

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/logo.png`,
      caller.signal,
    );

    expect(bytes).toEqual(PNG_BYTES);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('follows a redirect to the logo', async () => {
    const port = await serveSite({
      '/old/logo.png': redirectTo('/cdn/logo.png'),
      '/cdn/logo.png': serveImage,
    });

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/old/logo.png`,
      caller.signal,
    );

    expect(bytes).toEqual(PNG_BYTES);
  });

  it('returns the bytes when the server sends a wrong content type', async () => {
    const port = await serveSite({
      '/logo.png': (_request, response) => {
        response
          .writeHead(200, { 'Content-Type': 'text/plain' })
          .end(PNG_BYTES);
      },
    });

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/logo.png`,
      caller.signal,
    );

    expect(bytes).toEqual(PNG_BYTES);
  });

  it('returns null for a redirect to an internal address and logs one warning without the link', async () => {
    const port = await serveSite({
      '/old/logo.png': redirectTo(INTERNAL_LOGO_LINK),
    });

    const bytes = await createLoader([port, 80]).load(
      `http://jobs.test:${port}/old/logo.png`,
      caller.signal,
    );

    expect(bytes).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      msg: 'company logo refused',
      reason: 'forbidden-address',
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('returns null when robots.txt refuses the logo and does not request it', async () => {
    const paths: string[] = [];
    const port = await serveSite(
      {
        '/robots.txt': serveRobots('Disallow: /logo.png'),
        '/logo.png': serveImage,
      },
      (path) => paths.push(path),
    );

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/logo.png`,
      caller.signal,
    );

    expect(bytes).toBeNull();
    expect(paths).toEqual(['/robots.txt']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null for a 404 without logging', async () => {
    const port = await serveSite({});

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/missing.png`,
      caller.signal,
    );

    expect(bytes).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null for a body over the size limit', async () => {
    const port = await serveSite({ '/logo.png': serveOversizedImage });

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/logo.png`,
      caller.signal,
    );

    expect(bytes).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null when the connection is refused', async () => {
    const port = await localServers.serve(serveNotFound);
    await localServers.closeAll();

    const bytes = await createLoader([port]).load(
      `http://jobs.test:${port}/logo.png`,
      caller.signal,
    );

    expect(bytes).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  describe('cancellation by the caller', () => {
    const reason = new Error('client disconnected');

    it.each(['/robots.txt', '/logo.png'])(
      'rethrows the abort reason during %s',
      async (abortAt) => {
        const port = await serveSite(
          {
            '/robots.txt': abortAt === '/robots.txt' ? hang : serveNotFound,
            '/logo.png': hang,
          },
          (path) => {
            if (path === abortAt) {
              caller.abort(reason);
            }
          },
        );

        await expect(
          createLoader([port]).load(
            `http://jobs.test:${port}/logo.png`,
            caller.signal,
          ),
        ).rejects.toBe(reason);
        expect(log).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
      },
    );
  });

  it('does not hide an unexpected error', async () => {
    const bug = new TypeError('bug in the client');
    vi.spyOn(GuardedHttpClient.prototype, 'get').mockRejectedValue(bug);

    await expect(
      createLoader([80]).load('http://jobs.test/logo.png', caller.signal),
    ).rejects.toBe(bug);
  });
});
