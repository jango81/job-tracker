import { Logger } from '@nestjs/common';
import type { RequestListener } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { gzipSync } from 'node:zlib';
import { LocalServers } from '../page/__fixtures__/local-servers.helper-spec.js';
import {
  LOOPBACK,
  LoopbackAsPublicPolicy,
} from '../page/__fixtures__/loopback-as-public.policy.helper-spec.js';
import { PageFailureReason } from '../page/enums/page-failure-reason.enum.js';
import { GuardedHttpClient } from '../page/guarded-http-client.js';
import { GuardedLookup } from '../page/guarded-lookup.js';
import type { HostResolver } from '../page/host-resolver.js';
import { PageUrlValidator } from '../page/page-url.validator.js';
import { DEFAULT_PAGE_LOADER_OPTIONS } from '../page/page.constants.js';
import { RobotsPolicy } from '../page/robots-policy.js';
import { RobotsTxtReducer } from '../page/robots-txt.reducer.js';
import { jpeg } from './__fixtures__/jpeg-bytes.helper-spec.js';
import { png, pngChunk } from './__fixtures__/png-bytes.helper-spec.js';
import { lossyChunk, webpFile } from './__fixtures__/webp-bytes.helper-spec.js';
import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import { ImageInspector } from './image-inspector.js';
import { JpegImageReader } from './jpeg-image.reader.js';
import { LogoImageLoader } from './logo-image-loader.js';
import { PngImageReader } from './png-image.reader.js';
import { WebpImageReader } from './webp-image.reader.js';

const MAX_BYTES = 256 * 1024;
const PNG = png();
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');

function createInspector(): ImageInspector {
  return new ImageInspector(
    new PngImageReader(),
    new JpegImageReader(),
    new WebpImageReader(),
  );
}

/** A valid PNG of exactly `length` bytes. */
function pngOfLength(length: number): Buffer {
  const overhead = png(64, 64, pngChunk('teXt')).length;
  return png(64, 64, pngChunk('teXt', Buffer.alloc(length - overhead)));
}

function serveImage(
  body: Buffer,
  contentType = 'image/png',
  headers: Record<string, string> = {},
): RequestListener {
  return (_request, response) => {
    response.writeHead(200, { 'Content-Type': contentType, ...headers });
    response.end(body);
  };
}

function serveText(text: string): RequestListener {
  return (_request, response) => {
    response.end(text);
  };
}

function redirectTo(location: string): RequestListener {
  return (_request, response) => {
    response.writeHead(302, { Location: location }).end();
  };
}

const urlOf = (port: number, path: string): string =>
  `http://logos.test:${port}${path}`;

describe('LogoImageLoader.loadFirst', () => {
  const resolve = vi.fn<HostResolver['resolve']>();
  let localServers: LocalServers;
  let caller: AbortController;
  let paths: string[];
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localServers = new LocalServers();
    caller = new AbortController();
    paths = [];
    resolve.mockReset().mockResolvedValue([LOOPBACK]);
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await localServers.closeAll();
  });

  function createLoader(
    ports: number | number[],
    inspector = createInspector(),
  ): LogoImageLoader {
    const options = {
      ...DEFAULT_PAGE_LOADER_OPTIONS,
      allowedPorts: [ports].flat(),
    };
    const addresses = new LoopbackAsPublicPolicy();
    const client = new GuardedHttpClient(
      new PageUrlValidator(addresses, options),
      new GuardedLookup({ resolve }, addresses),
      options,
    );
    const robots = new RobotsPolicy(client, new RobotsTxtReducer(), options);
    return new LogoImageLoader(client, robots, inspector);
  }

  /** Serves a site by path and records the paths; a missing path answers 404. */
  function serveSite(routes: Record<string, RequestListener>): Promise<number> {
    return localServers.serve((request, response) => {
      const path = request.url ?? '';
      paths.push(path);
      const route = routes[path];
      if (route === undefined) {
        response.writeHead(404).end();
        return;
      }
      route(request, response);
    });
  }

  /** Loads the paths of one local site. */
  function load(port: number, ...targets: string[]) {
    return createLoader(port).loadFirst(
      targets.map((path) => urlOf(port, path)),
      caller.signal,
    );
  }

  it.each(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])(
    'takes the type from the signature when the server says %s',
    async (declared) => {
      const bytes = jpeg();
      const port = await serveSite({ '/logo': serveImage(bytes, declared) });

      const image = await load(port, '/logo');

      expect(image).toEqual({ bytes, type: LogoImageType.JPEG });
    },
  );

  it.each([
    { name: 'SVG sent as image/png', route: serveImage(SVG) },
    { name: 'the SVG type', route: serveImage(PNG, 'image/svg+xml') },
    {
      name: 'a gzip-encoded image',
      route: serveImage(gzipSync(PNG), 'image/png', {
        'Content-Encoding': 'gzip',
      }),
    },
    {
      name: 'a Content-Length over 256 KiB',
      route: serveImage(pngOfLength(MAX_BYTES + 1), 'image/png', {
        'Content-Length': String(MAX_BYTES + 1),
      }),
    },
  ])('refuses $name', async ({ route }) => {
    const port = await serveSite({ '/logo': route });

    await expect(load(port, '/logo')).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('refuses a chunked body over 256 KiB', async () => {
    const body = pngOfLength(MAX_BYTES + 1);
    const port = await serveSite({
      '/logo': (_request, response) => {
        response.writeHead(200, { 'Content-Type': 'image/png' });
        response.write(body.subarray(0, 1000));
        response.end(body.subarray(1000));
      },
    });

    await expect(load(port, '/logo')).resolves.toBeUndefined();
  });

  it('accepts a body of exactly 256 KiB', async () => {
    const port = await serveSite({
      '/logo': serveImage(pngOfLength(MAX_BYTES)),
    });

    const image = await load(port, '/logo');

    expect(image?.bytes.length).toBe(MAX_BYTES);
  });

  /** Sends `bytes` with a `Content-Length` that may be false. */
  function serveDeclaring(declared: number, bytes: Buffer): Promise<number> {
    return localServers.start(
      createTcpServer((socket) =>
        socket.once('data', (request) => {
          if (request.toString().startsWith('GET /robots.txt')) {
            socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n');
            return;
          }
          socket.write(
            `HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: ${declared}\r\n\r\n`,
          );
          socket.end(bytes);
        }),
      ),
    );
  }

  it('refuses an image cut off by a small declared length', async () => {
    const cut = PNG.subarray(0, -1);
    const port = await serveDeclaring(cut.length, cut);
    const inspector = createInspector();
    const inspect = vi.spyOn(inspector, 'inspect');

    const image = await createLoader(port, inspector).loadFirst(
      [urlOf(port, '/logo')],
      caller.signal,
    );

    expect(image).toBeUndefined();
    expect(inspect).toHaveBeenCalledExactlyOnceWith(cut);
  });

  // Node's parser may refuse the response, depending on how the bytes arrive.
  it('gives nothing or exactly the declared bytes of a larger body', async () => {
    const larger = Buffer.concat([PNG, Buffer.alloc(1000)]);
    const port = await serveDeclaring(PNG.length, larger);
    const inspector = createInspector();
    const inspect = vi.spyOn(inspector, 'inspect');

    const image = await createLoader(port, inspector).loadFirst(
      [urlOf(port, '/logo')],
      caller.signal,
    );

    expect([undefined, PNG]).toContainEqual(image?.bytes);
    expect(
      inspect.mock.calls.flat().filter((bytes) => !bytes.equals(PNG)),
    ).toEqual([]);
  });

  it.each([
    { name: 'PNG', bytes: PNG },
    { name: 'JPEG', bytes: jpeg() },
    { name: 'WebP', bytes: webpFile(lossyChunk(64, 64)) },
  ])('cuts off what follows a $name', async ({ bytes }) => {
    const tail = Buffer.concat([bytes, jpeg(5000, 5000)]);
    const port = await serveSite({ '/logo': serveImage(tail) });

    const image = await load(port, '/logo');

    expect(image?.bytes).toEqual(bytes);
  });

  it('never asks the robots.txt of a fifth origin', async () => {
    const ports: number[] = [];
    const requests: string[] = [];
    /** Each site redirects to the next one, except the third and the fifth. */
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      const port = await localServers.serve((request, response) => {
        requests.push(`${name}${request.url}`);
        const next = { a: 1, b: 2, d: 4 }[name];
        if (request.url === '/logo' && next !== undefined) {
          redirectTo(urlOf(ports[next] ?? 0, '/logo'))(request, response);
          return;
        }
        response.writeHead(404).end();
      });
      ports.push(port);
    }

    const image = await createLoader(ports).loadFirst(
      [urlOf(ports[0] ?? 0, '/logo'), urlOf(ports[3] ?? 0, '/logo')],
      caller.signal,
    );

    expect(image).toBeUndefined();
    expect(requests).toEqual([
      'a/robots.txt',
      'a/logo',
      'b/robots.txt',
      'b/logo',
      'c/robots.txt',
      'c/logo',
      'd/robots.txt',
      'd/logo',
    ]);
  });

  it('rejects an already aborted signal also without URLs', async () => {
    const reason = new Error('too late');
    caller.abort(reason);

    await expect(createLoader(80).loadFirst([], caller.signal)).rejects.toBe(
      reason,
    );
  });

  it('never requests an image that robots.txt disallows', async () => {
    const port = await serveSite({
      '/robots.txt': serveText('User-agent: *\nDisallow: /logo'),
      '/logo': serveImage(PNG),
    });

    await expect(load(port, '/logo')).resolves.toBeUndefined();
    expect(paths).toEqual(['/robots.txt']);
  });

  it('never follows a redirect to a disallowed path', async () => {
    const port = await serveSite({
      '/robots.txt': serveText('User-agent: *\nDisallow: /private'),
      '/logo': redirectTo('/private/logo'),
      '/private/logo': serveImage(PNG),
    });

    await expect(load(port, '/logo')).resolves.toBeUndefined();
    expect(paths).toEqual(['/robots.txt', '/logo']);
  });

  it('never follows a redirect to an internal address, and warns', async () => {
    const port = await serveSite({
      '/logo': (request, response) => {
        const location = `http://10.0.0.1:${request.socket.localPort}/x`;
        redirectTo(location)(request, response);
      },
    });

    const image = await load(port, '/logo');

    expect(image).toBeUndefined();
    expect(paths).toEqual(['/robots.txt', '/logo']);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('refuses a host that resolves to an internal address and logs only the host', async () => {
    const port = await serveSite({ '/logo': serveImage(PNG) });
    resolve.mockResolvedValue(['10.0.0.1']);

    await expect(load(port, '/logo')).resolves.toBeUndefined();

    expect(paths).toEqual([]);
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      msg: 'logo not loaded',
      host: `logos.test:${port}`,
      reason: PageFailureReason.FORBIDDEN_ADDRESS,
    });
  });

  it('tries the next URL after a failure, with robots.txt loaded once', async () => {
    const port = await serveSite({
      '/svg': serveImage(SVG),
      '/logo': serveImage(PNG),
      '/spare': serveImage(PNG),
    });

    const image = await load(port, '/missing', '/svg', '/logo', '/spare');

    expect(image).toEqual({ bytes: PNG, type: LogoImageType.PNG });
    expect(paths).toEqual(['/robots.txt', '/missing', '/svg', '/logo']);
  });

  it('downloads at most 3 URLs', async () => {
    const port = await serveSite({ '/logo': serveImage(PNG) });

    await expect(
      load(port, '/1', '/2', '/3', '/logo'),
    ).resolves.toBeUndefined();
    expect(paths).toEqual(['/robots.txt', '/1', '/2', '/3']);
  });

  it.each(['data:image/png;base64,iVBORw0KGgo=', 'ftp://logos.test/logo.png'])(
    'refuses the URL %s',
    async (url) => {
      const loader = createLoader(80);

      await expect(
        loader.loadFirst([url], caller.signal),
      ).resolves.toBeUndefined();
      expect(resolve).not.toHaveBeenCalled();
    },
  );

  it('stops a dripping download at once when aborted', async () => {
    const reason = new Error('logo deadline');
    let closed: () => void;
    const socketClosed = new Promise<void>((done) => (closed = done));
    const port = await serveSite({
      '/slow': (request, response) => {
        response.writeHead(200, { 'Content-Type': 'image/png' });
        const drip = setInterval(() => response.write('x'), 5);
        request.socket.on('close', () => {
          clearInterval(drip);
          closed();
        });
        response.write('x', () => caller.abort(reason));
      },
      '/logo': serveImage(PNG),
    });

    await expect(load(port, '/slow', '/logo')).rejects.toBe(reason);

    await socketClosed;
    expect(paths).toEqual(['/robots.txt', '/slow']);
  });

  it('sends nothing when the signal is already aborted', async () => {
    const reason = new Error('too late');
    const port = await serveSite({ '/logo': serveImage(PNG) });
    caller.abort(reason);

    await expect(load(port, '/logo')).rejects.toBe(reason);
    expect(paths).toEqual([]);
  });

  it('rethrows an unexpected error', async () => {
    const failure = new TypeError('broken inspector');
    const port = await serveSite({ '/logo': serveImage(PNG) });
    const inspector = createInspector();
    vi.spyOn(inspector, 'inspect').mockImplementation(() => {
      throw failure;
    });

    const loading = createLoader(port, inspector).loadFirst(
      [urlOf(port, '/logo')],
      caller.signal,
    );

    await expect(loading).rejects.toBe(failure);
  });
});
