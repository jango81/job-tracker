import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  getTransformedRoutes,
  type GetRoutesProps,
} from '@vercel/routing-utils';
import { describe, expect, it } from 'vitest';

// The Vercel config of the web app and the CSP in it. Vercel reads apps/web/vercel.json as it is;
// these tests pin the parts that must stay in step with index.html, with the API proxy and with
// the preview server (vite-hosting-headers.ts reads the same `routes`).
//
// The routes run in this order, and the order is what keeps the cache rule off a 404:
//   0. health: /api/v1/health answers 404; /api/v1/health/live is not matched here.
//   1. API proxy: /api/* goes to $API_ORIGIN with the origin secret header. Nothing after it runs.
//   2. logo proxy: /logos/<sha-256> goes to $LOGO_BASE_URL with its own locked-down headers.
//      Nothing after it runs; any other /logos path goes on like an app path.
//   3. security headers for every path (`continue`, so the next steps still run).
//   4. filesystem: an existing file is served.
//   5. SPA fallback to /index.html for app paths only (not /api, not /assets/).
//   6. hit: the steps after it only run when step 4 served a file.
//   7. cache header for /assets/* (`continue`). Only for files that exist, so a missing asset is a
//      404 with the security headers and without the year-long cache.

interface VercelRoute {
  src?: string;
  dest?: string;
  status?: number;
  caseSensitive?: boolean;
  check?: boolean;
  handle?: string;
  continue?: boolean;
  env?: string[];
  headers?: Record<string, string>;
  transforms?: {
    type: 'request.headers';
    op: 'set';
    target: { key: string };
    args: string;
    env?: string[];
  }[];
}

interface VercelConfig {
  git: { deploymentEnabled: Record<string, boolean> };
  routes: VercelRoute[];
}

const configText = readFileSync(
  join(import.meta.dirname, '../../vercel.json'),
  'utf8',
);
// JSON.parse returns `any`; the file is ours and the assertions below check every field used.
const config: VercelConfig = JSON.parse(configText);

const indexHtml = readFileSync(
  join(import.meta.dirname, '../../index.html'),
  'utf8',
);

const [
  healthRoute,
  proxyRoute,
  ,
  pageHeadersRoute,
  ,
  fallbackRoute,
  ,
  assetRoute,
] = config.routes;

const pageHeaders = pageHeadersRoute?.headers ?? {};
const cspPolicy = pageHeaders['Content-Security-Policy'] ?? '';

function parseCsp(policy: string): Map<string, string> {
  return new Map(
    policy
      .split(';')
      .map((directive) => directive.trim())
      .filter(Boolean)
      .map((directive) => {
        const [name, ...values] = directive.split(/\s+/);
        return [name ?? '', values.join(' ')];
      }),
  );
}

/** The hash of the inline script text of index.html, over LF text as browsers hash it. */
function expectedInlineScriptHash(): string {
  const body = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)?.[1];
  if (body === undefined) throw new Error('index.html has no inline script');
  const lf = body.replace(/\r\n?/g, '\n');
  return `sha256-${createHash('sha256').update(lf, 'utf8').digest('base64')}`;
}

describe('vercel.json deployments', () => {
  it('deploys main and no other branch, including names with slashes', () => {
    expect(config.git.deploymentEnabled.main).toBe(true);
    expect(config.git.deploymentEnabled['**']).toBe(false);
  });
});

describe('vercel.json routes', () => {
  it('translates into the expected routes with routing-utils, without error', () => {
    // The handle steps have no `src`, which the translator's type does not allow for; the cast
    // only tells TypeScript that about this file. The runtime input is the file as it is.
    const translated = getTransformedRoutes(config as GetRoutesProps);

    expect(translated.error).toBeNull();
    expect(translated.routes).toEqual([
      { src: '^/api/v1/health/?$', status: 404, caseSensitive: false },
      {
        src: '^/api/(.*)$',
        dest: '$API_ORIGIN/api/$1',
        env: ['API_ORIGIN'],
        headers: { 'x-vercel-enable-rewrite-caching': '0' },
        transforms: [
          {
            type: 'request.headers',
            op: 'set',
            target: { key: 'x-origin-secret' },
            args: '$ORIGIN_SECRET',
            env: ['ORIGIN_SECRET'],
          },
        ],
      },
      {
        src: '^/logos/([0-9a-f]{64})$',
        caseSensitive: true,
        methods: ['GET', 'HEAD'],
        dest: '$LOGO_BASE_URL/$1',
        env: ['LOGO_BASE_URL'],
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cross-Origin-Resource-Policy': 'same-origin',
          'x-vercel-enable-rewrite-caching': '1',
        },
      },
      {
        src: '^/(.*)$',
        headers: pageHeaders,
        continue: true,
      },
      { handle: 'filesystem' },
      {
        src: '^/((?!api(?:/|$)|assets/).*)$',
        dest: '/index.html',
        check: true,
      },
      { handle: 'hit' },
      {
        src: '^/assets/(.*)$',
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
        continue: true,
      },
    ]);
  });

  it('answers the health route with 404, with a trailing slash and in any case', () => {
    expect(healthRoute?.status).toBe(404);
    const pattern = new RegExp(
      healthRoute?.src ?? '',
      healthRoute?.caseSensitive === false ? 'i' : '',
    );
    for (const path of [
      '/api/v1/health',
      '/api/v1/health/',
      '/API/v1/HEALTH',
      '/api/v1/Health/',
    ]) {
      expect(pattern.test(path), path).toBe(true);
    }
  });

  it('keeps the liveness route public: it goes to the proxy, not to the 404', () => {
    const healthPattern = new RegExp(healthRoute?.src ?? '', 'i');
    const proxyPattern = new RegExp(proxyRoute?.src ?? '');
    expect(healthPattern.test('/api/v1/health/live')).toBe(false);
    expect(proxyPattern.test('/api/v1/health/live')).toBe(true);
  });

  it('proxies /api to the API origin from an environment variable', () => {
    expect(proxyRoute?.src).toBe('^/api/(.*)$');
    expect(proxyRoute?.dest).toBe('$API_ORIGIN/api/$1');
    expect(proxyRoute?.env).toEqual(['API_ORIGIN']);
  });

  it('sets the origin secret header only from the ORIGIN_SECRET environment variable', () => {
    // The only transform of the proxy route, and its value is the variable reference itself:
    // no secret value can be written into the file.
    expect(proxyRoute?.transforms).toHaveLength(1);
    const [transform] = proxyRoute?.transforms ?? [];
    expect(transform?.type).toBe('request.headers');
    expect(transform?.op).toBe('set');
    expect(transform?.target.key).toBe('x-origin-secret');
    expect(transform?.args).toBe('$ORIGIN_SECRET');
    expect(transform?.env).toEqual(['ORIGIN_SECRET']);
  });

  it('turns off the rewrite cache for the proxied API responses', () => {
    expect(proxyRoute?.headers?.['x-vercel-enable-rewrite-caching']).toBe('0');
  });

  it('keeps the VITE_ prefix out of the file', () => {
    expect(configText).not.toContain('VITE_');
  });
});

describe('vercel.json logo route', () => {
  const key = '0123456789abcdef'.repeat(4);
  const logoSrc = '^/logos/([0-9a-f]{64})$';
  const logoRoute = config.routes.find((route) => route.src === logoSrc);
  // Vercel appears to ignore case when `caseSensitive` is missing, so only `true` counts.
  const pattern = new RegExp(
    logoRoute?.src ?? '',
    logoRoute?.caseSensitive === true ? '' : 'i',
  );

  it('matches a SHA-256 key in lower case', () => {
    expect(pattern.test(`/logos/${key}`)).toBe(true);
  });

  it.each([
    `/logos/${key.slice(1)}`,
    `/logos/${key}a`,
    `/logos/${key.toUpperCase()}`,
    `/LOGOS/${key}`,
    `/logos/a/${key}`,
    `/logos/${key}/x`,
    `/logos/${key}/`,
    '/logos',
    '/logos/',
  ])('does not match %s', (path) => {
    expect(pattern.test(path)).toBe(false);
  });

  it('comes before the page headers, so a logo gets only its own', () => {
    const logoIndex = config.routes.findIndex((route) => route.src === logoSrc);
    const pageHeadersIndex = config.routes.findIndex(
      (route) => route.src === '^/(.*)$',
    );
    expect(logoIndex).toBeGreaterThan(-1);
    expect(logoIndex).toBeLessThan(pageHeadersIndex);
  });
});

describe('vercel.json SPA fallback', () => {
  const pattern = new RegExp(fallbackRoute?.src ?? '');

  it('serves index.html to the fallback step with check on', () => {
    expect(fallbackRoute?.dest).toBe('/index.html');
    expect(fallbackRoute?.check).toBe(true);
  });

  it.each(['/', '/contacts', '/applications/1', '/apiary', '/login'])(
    'serves index.html for the app path %s',
    (path) => {
      expect(pattern.test(path)).toBe(true);
    },
  );

  it.each(['/api', '/api/', '/api/v1/auth/me', '/assets/x.js', '/assets/'])(
    'does not serve index.html for %s, so a missing file is a 404',
    (path) => {
      expect(pattern.test(path)).toBe(false);
    },
  );
});

describe('vercel.json headers', () => {
  it('caches hashed assets for a year, and only for files that exist', () => {
    expect(assetRoute?.src).toBe('^/assets/(.*)$');
    expect(assetRoute?.headers?.['Cache-Control']).toBe(
      'public, max-age=31536000, immutable',
    );
    // The cache rule is a step after `hit`, so it runs only when a file was served.
    const hitIndex = config.routes.findIndex((route) => route.handle === 'hit');
    expect(hitIndex).toBeGreaterThan(-1);
    expect(config.routes.indexOf(assetRoute ?? {})).toBeGreaterThan(hitIndex);
  });

  it('sends the security headers on every path, before the filesystem step', () => {
    expect(pageHeadersRoute?.src).toBe('^/(.*)$');
    expect(pageHeadersRoute?.continue).toBe(true);
    expect(pageHeaders['X-Content-Type-Options']).toBe('nosniff');
    expect(pageHeaders['Referrer-Policy']).toBe(
      'strict-origin-when-cross-origin',
    );
  });

  it('restricts the powerful browser features and isolates the window', () => {
    expect(pageHeaders['Permissions-Policy']).toBe(
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    expect(pageHeaders['Cross-Origin-Opener-Policy']).toBe('same-origin');
  });

  it('sets exactly the content security policy the app needs', () => {
    expect(parseCsp(cspPolicy)).toEqual(
      new Map([
        ['default-src', "'self'"],
        ['script-src', `'self' '${expectedInlineScriptHash()}'`],
        ['style-src', "'self' 'unsafe-inline'"],
        ['img-src', "'self' data:"],
        ['font-src', "'self'"],
        ['connect-src', "'self'"],
        ['base-uri', "'self'"],
        ['form-action', "'self'"],
        ['object-src', "'none'"],
        ['frame-ancestors', "'none'"],
      ]),
    );
  });

  it('allows no unsafe script source', () => {
    expect(parseCsp(cspPolicy).get('script-src')).not.toMatch(/unsafe-/);
  });
});

describe('the inline script of index.html', () => {
  it('is the only inline script, so the single hash in the CSP covers it', () => {
    const scriptTags = indexHtml.match(/<script\b[^>]*>/gi) ?? [];
    const inlineTags = scriptTags.filter((tag) => !/\ssrc=/i.test(tag));
    expect(inlineTags).toEqual(['<script>']);
  });

  it('has the hash that the CSP allows', () => {
    const allowed = (parseCsp(cspPolicy).get('script-src') ?? '')
      .split(' ')
      .filter((source) => source.startsWith("'sha256-"));
    expect(allowed).toEqual([`'${expectedInlineScriptHash()}'`]);
  });
});
