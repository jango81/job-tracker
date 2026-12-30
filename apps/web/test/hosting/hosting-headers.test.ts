import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compileRoutes,
  hostingHeaders,
  planResponse,
  type CompiledRoutes,
} from '../../vite-hosting-headers';

const realVercelConfigPath = join(import.meta.dirname, '../../vercel.json');
const realRoutes: CompiledRoutes = compileRoutes(
  JSON.parse(readFileSync(realVercelConfigPath, 'utf8')),
);

const CACHE_RULE = 'public, max-age=31536000, immutable';

let workdir: string;

beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'hosting-headers-'));
  mkdirSync(join(workdir, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(workdir, 'dist', 'assets', 'index-abc.js'), 'export {};');
  writeFileSync(join(workdir, 'dist', 'index.html'), '<!doctype html>');
});

afterEach(() => {
  rmSync(workdir, { recursive: true, force: true });
});

describe('planResponse with the routes of the real vercel.json', () => {
  it('falls back to index.html for an app path, with the security headers and no cache rule', () => {
    const plan = planResponse(realRoutes, '/contacts', false);

    expect(plan).toMatchObject({
      kind: 'rewrite',
      target: '/index.html',
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Permissions-Policy':
          'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'Cross-Origin-Opener-Policy': 'same-origin',
      },
    });
    expect(plan.kind === 'rewrite' && plan.headers).not.toHaveProperty(
      'Cache-Control',
    );
  });

  it.each(['/', '/applications/1', '/apiary', '/login'])(
    'falls back for the app path %s',
    (path) => {
      expect(planResponse(realRoutes, path, false).kind).toBe('rewrite');
    },
  );

  it('gives the proxied api paths to the proxy, without page headers', () => {
    expect(planResponse(realRoutes, '/api/v1/auth/me', false)).toEqual({
      kind: 'proxy',
    });
    expect(planResponse(realRoutes, '/api/v1/health/live', false)).toEqual({
      kind: 'proxy',
    });
  });

  const logoKey = '0123456789abcdef'.repeat(4);

  it('gives a logo path to the proxy, without page headers', () => {
    expect(planResponse(realRoutes, `/logos/${logoKey}`, false)).toEqual({
      kind: 'proxy',
    });
  });

  it.each([
    `/logos/${logoKey.slice(1)}`,
    `/logos/${logoKey}a`,
    `/logos/${logoKey.toUpperCase()}`,
    `/logos/a/${logoKey}`,
    `/logos/${logoKey}/x`,
    `/logos/${logoKey}/`,
    '/logos',
    '/logos/',
  ])('treats %s as an app path, not as a logo', (path) => {
    expect(planResponse(realRoutes, path, false).kind).toBe('rewrite');
  });

  it('answers /api/v1/health with 404, the way the Vercel route does', () => {
    expect(planResponse(realRoutes, '/api/v1/health', false)).toEqual({
      kind: 'status',
      status: 404,
    });
    expect(planResponse(realRoutes, '/API/v1/Health/', false)).toEqual({
      kind: 'status',
      status: 404,
    });
  });

  it('serves an existing asset with the cache rule and the security headers', () => {
    const plan = planResponse(realRoutes, '/assets/index-abc.js', true);

    expect(plan.kind).toBe('file');
    expect(plan.kind === 'file' && plan.headers).toMatchObject({
      'Cache-Control': CACHE_RULE,
      'Content-Security-Policy': expect.stringContaining("default-src 'self'"),
    });
  });

  it('answers a missing asset with 404, the security headers and no cache rule', () => {
    const plan = planResponse(realRoutes, '/assets/missing.js', false);

    expect(plan.kind).toBe('not-found');
    expect(plan.kind === 'not-found' && plan.headers).toMatchObject({
      'Content-Security-Policy': expect.stringContaining("default-src 'self'"),
    });
    expect(plan.kind === 'not-found' && plan.headers).not.toHaveProperty(
      'Cache-Control',
    );
  });

  it('answers a directory under /assets/ with 404 as well', () => {
    expect(planResponse(realRoutes, '/assets/', false).kind).toBe('not-found');
  });

  it('serves an existing top-level file without the cache rule', () => {
    const plan = planResponse(realRoutes, '/index.html', true);

    expect(plan.kind).toBe('file');
    expect(plan.kind === 'file' && plan.headers).not.toHaveProperty(
      'Cache-Control',
    );
  });
});

describe('compileRoutes refuses what the preview server cannot run', () => {
  it('needs a filesystem step', () => {
    expect(() =>
      compileRoutes({ routes: [{ src: '^/$', status: 404 }] }),
    ).toThrow(/"handle": "filesystem"/);
  });

  it('rejects a handle step it does not know', () => {
    expect(() =>
      compileRoutes({ routes: [{ handle: 'miss' }, { handle: 'filesystem' }] }),
    ).toThrow(/unsupported "routes"/);
  });

  it('rejects a destination that is neither an env origin nor a path', () => {
    expect(() =>
      compileRoutes({
        routes: [
          { handle: 'filesystem' },
          { src: '^/x$', dest: 'https://example.com/x' },
        ],
      }),
    ).toThrow(/not supported by the preview server/);
  });

  it('rejects a header step between the filesystem and the hit step', () => {
    expect(() =>
      compileRoutes({
        routes: [
          { handle: 'filesystem' },
          { src: '^/a$', headers: { 'X-A': '1' }, continue: true },
          { handle: 'hit' },
        ],
      }),
    ).toThrow(/at position 1 .* not supported there/);
  });

  it('rejects a proxy step after the filesystem step', () => {
    expect(() =>
      compileRoutes({
        routes: [
          { handle: 'filesystem' },
          { src: '^/api/(.*)$', dest: '$API_ORIGIN/api/$1' },
        ],
      }),
    ).toThrow(/not supported there/);
  });

  it('rejects a hit step that comes before the filesystem step', () => {
    expect(() =>
      compileRoutes({ routes: [{ handle: 'hit' }, { handle: 'filesystem' }] }),
    ).toThrow(/must come after the filesystem step/);
  });

  it('rejects a source that is not a valid regular expression', () => {
    expect(() =>
      compileRoutes({
        routes: [{ src: '(', status: 404 }, { handle: 'filesystem' }],
      }),
    ).toThrow(/invalid route source/);
  });
});

describe('hostingHeaders plugin', () => {
  interface FakeResponse {
    statusCode: number;
    headers: Record<string, string>;
    body: string | Buffer | undefined;
    setHeader(key: string, value: string): void;
    end(body?: string | Buffer): void;
  }
  type Middleware = (
    req: Pick<IncomingMessage, 'url'>,
    res: FakeResponse,
    next: () => void,
  ) => void;

  /** Installs the plugin on a fake preview server and returns its request middleware. */
  function previewMiddleware(
    vercelConfigPath = realVercelConfigPath,
  ): Middleware {
    const plugin: Plugin = hostingHeaders(vercelConfigPath);
    // The hook is a plain function in this plugin; the fake server only has what it uses.
    const hook = plugin.configurePreviewServer as unknown as (server: {
      config: { root: string; build: { outDir: string } };
      middlewares: { use: (fn: Middleware) => void };
    }) => void;
    let middleware: Middleware | undefined;
    hook({
      config: { root: workdir, build: { outDir: 'dist' } },
      middlewares: {
        use: (fn) => {
          middleware = fn;
        },
      },
    });
    if (!middleware) throw new Error('the plugin installed no middleware');
    return middleware;
  }

  function fakeResponse(): FakeResponse {
    return {
      statusCode: 200,
      headers: {},
      body: undefined,
      setHeader(key, value) {
        this.headers[key] = value;
      },
      end(body) {
        this.body = body;
      },
    };
  }

  function request(url: string) {
    const res = fakeResponse();
    const next = vi.fn();
    previewMiddleware()({ url }, res, next);
    return { res, next };
  }

  it('serves the app shell for an app path and passes nothing on', () => {
    const { res, next } = request('/contacts');

    expect(res.headers['Content-Security-Policy']).toContain(
      "script-src 'self' 'sha256-",
    );
    expect(res.headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(res.body?.toString()).toBe('<!doctype html>');
    expect(next).not.toHaveBeenCalled();
  });

  it('passes an existing asset on with the cache rule', () => {
    const { res, next } = request('/assets/index-abc.js');

    expect(res.headers['Cache-Control']).toBe(CACHE_RULE);
    expect(next).toHaveBeenCalledOnce();
  });

  it('answers a missing asset with 404 and no cache rule', () => {
    const { res, next } = request('/assets/missing.js');

    expect(res.statusCode).toBe(404);
    expect(res.headers['Cache-Control']).toBeUndefined();
    expect(res.headers['Content-Security-Policy']).toBeDefined();
    expect(next).not.toHaveBeenCalled();
  });

  it('answers a path under /assets/ that is a directory with 404', () => {
    const { res, next } = request('/assets/');

    expect(res.statusCode).toBe(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('answers a path that leaves the build folder with 404', () => {
    const { res, next } = request('/assets/..%2F..%2Fpackage.json');

    expect(res.statusCode).toBe(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a proxied api path on without the page headers', () => {
    const { res, next } = request('/api/v1/auth/me');

    expect(res.headers).toEqual({});
    expect(next).toHaveBeenCalledOnce();
  });

  it('answers the health route with 404 without reaching the api', () => {
    const { res, next } = request('/api/v1/health');

    expect(res.statusCode).toBe(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('fails when the vercel.json it reads has a route it cannot run', () => {
    const path = join(workdir, 'vercel.json');
    writeFileSync(
      path,
      JSON.stringify({
        routes: [
          { handle: 'filesystem' },
          { src: '^/x$', dest: 'https://example.com/x' },
        ],
      }),
    );

    expect(() => hostingHeaders(path)).toThrow(/not supported/);
  });
});
