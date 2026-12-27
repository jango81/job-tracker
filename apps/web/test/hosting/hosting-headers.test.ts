import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compileRules,
  compileSource,
  headersFor,
  hostingHeaders,
  loadHeaderRules,
} from '../../vite-hosting-headers';

const realVercelConfigPath = join(import.meta.dirname, '../../vercel.json');
const realRules = compileRules(loadHeaderRules(realVercelConfigPath));

let workdir: string;

beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'hosting-headers-'));
});

afterEach(() => {
  rmSync(workdir, { recursive: true, force: true });
});

describe('compileSource', () => {
  it('matches every path for "/(.*)"', () => {
    const matches = compileSource('/(.*)');
    expect(matches('/')).toBe(true);
    expect(matches('/contacts')).toBe(true);
    expect(matches('/api/v1/auth/me')).toBe(true);
  });

  it('matches the paths under a prefix for "/assets/(.*)"', () => {
    const matches = compileSource('/assets/(.*)');
    expect(matches('/assets/index-abc.js')).toBe(true);
    expect(matches('/assetsx/index.js')).toBe(false);
    expect(matches('/')).toBe(false);
  });

  it.each(['/api/:path*', '/(.+)', '/contacts', '/applications/:id'])(
    'throws for the pattern %s, which it cannot translate',
    (source) => {
      expect(() => compileSource(source)).toThrow(/unsupported source/);
    },
  );
});

describe('headersFor', () => {
  it('gives the security headers and the CSP to an app path', () => {
    const headers = headersFor('/contacts', realRules);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Security-Policy']).toContain("default-src 'self'");
    expect(headers['Cache-Control']).toBeUndefined();
  });

  it('adds the cache rule to an asset path', () => {
    const headers = headersFor('/assets/index-abc.js', realRules);
    expect(headers['Cache-Control']).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(headers['Content-Security-Policy']).toBeDefined();
  });

  it.each(['/api', '/api/v1/auth/me', '/api/v1/health/live'])(
    'gives no hosting headers to the proxied api path %s',
    (path) => {
      expect(headersFor(path, realRules)).toEqual({});
    },
  );

  it('lets a later rule override an earlier one for the same header', () => {
    const rules = compileRules([
      {
        source: '/(.*)',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        source: '/assets/(.*)',
        headers: [{ key: 'Cache-Control', value: 'max-age=1' }],
      },
    ]);
    expect(headersFor('/assets/a.js', rules)['Cache-Control']).toBe(
      'max-age=1',
    );
    expect(headersFor('/a', rules)['Cache-Control']).toBe('no-cache');
  });
});

describe('loadHeaderRules', () => {
  it('reads the headers of the real vercel.json', () => {
    expect(realRules.map((rule) => rule.headers.length)).toEqual([1, 3]);
  });

  it('fails loudly when the headers list has the wrong shape', () => {
    const path = join(workdir, 'vercel.json');
    writeFileSync(path, JSON.stringify({ headers: 'nope' }));
    expect(() => loadHeaderRules(path)).toThrow(/no valid "headers" list/);
  });
});

describe('hostingHeaders plugin', () => {
  interface FakeResponse {
    statusCode: number;
    headers: Record<string, string>;
    setHeader(key: string, value: string): void;
    end: ReturnType<typeof vi.fn>;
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
    const plugin = hostingHeaders(vercelConfigPath);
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
      setHeader(key, value) {
        this.headers[key] = value;
      },
      end: vi.fn(),
    };
  }

  function requestPath(url: string) {
    const res = fakeResponse();
    const next = vi.fn();
    previewMiddleware()({ url }, res, next);
    return { res, next };
  }

  beforeEach(() => {
    mkdirSync(join(workdir, 'dist', 'assets'), { recursive: true });
    writeFileSync(
      join(workdir, 'dist', 'assets', 'index-abc.js'),
      'export {};',
    );
    writeFileSync(join(workdir, 'dist', 'index.html'), '<!doctype html>');
  });

  it('sets the CSP on the SPA fallback and passes the request on', () => {
    const { res, next } = requestPath('/contacts');
    expect(res.headers['Content-Security-Policy']).toContain(
      "script-src 'self' 'sha256-",
    );
    expect(next).toHaveBeenCalledOnce();
  });

  it('sets the cache rule on an existing asset and passes the request on', () => {
    const { res, next } = requestPath('/assets/index-abc.js');
    expect(res.headers['Cache-Control']).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(next).toHaveBeenCalledOnce();
  });

  it('answers a missing asset with 404 instead of the SPA page', () => {
    const { res, next } = requestPath('/assets/missing.js');
    expect(res.statusCode).toBe(404);
    expect(res.end).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it('answers an asset path that leaves the build folder with 404', () => {
    const { res, next } = requestPath('/assets/..%2F..%2Fpackage.json');
    expect(res.statusCode).toBe(404);
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves the proxied api path without hosting headers', () => {
    const { res, next } = requestPath('/api/v1/auth/me');
    expect(res.headers).toEqual({});
    expect(next).toHaveBeenCalledOnce();
  });

  it('fails when the vercel.json it reads has an unsupported source', () => {
    const path = join(workdir, 'vercel.json');
    writeFileSync(
      path,
      JSON.stringify({
        headers: [
          {
            source: '/api/:path*',
            headers: [{ key: 'X-Frame-Options', value: 'DENY' }],
          },
        ],
      }),
    );
    expect(() => hostingHeaders(path)).toThrow(/unsupported source/);
  });
});
