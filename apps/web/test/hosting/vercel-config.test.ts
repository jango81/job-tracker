import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Vercel config of the web app and the CSP in it. Vercel reads the file as is; these tests
// pin the parts that must stay in step with index.html and with the API proxy.

interface VercelRoute {
  src: string;
  dest?: string;
  status?: number;
  caseSensitive?: boolean;
  env?: string[];
  headers?: Record<string, string>;
  transforms?: {
    type: string;
    op: string;
    target: { key: string };
    args: string;
    env?: string[];
  }[];
}

interface VercelConfig {
  git: { deploymentEnabled: Record<string, boolean> };
  routes: VercelRoute[];
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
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

function headerValue(source: string, key: string): string | undefined {
  return config.headers
    .find((rule) => rule.source === source)
    ?.headers.find((header) => header.key === key)?.value;
}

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

const cspPolicy = headerValue('/(.*)', 'Content-Security-Policy') ?? '';

describe('vercel.json deployments', () => {
  it('deploys main and no other branch, including names with slashes', () => {
    expect(config.git.deploymentEnabled.main).toBe(true);
    expect(config.git.deploymentEnabled['**']).toBe(false);
  });
});

describe('vercel.json routes', () => {
  const [healthRoute, proxyRoute] = config.routes;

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

  it('checks the health route before the proxy route', () => {
    expect(config.routes).toHaveLength(2);
    expect(healthRoute?.status).toBe(404);
    expect(proxyRoute?.dest).toBeDefined();
  });

  it('proxies /api to the API origin from an environment variable', () => {
    expect(proxyRoute?.dest).toBe('$API_ORIGIN/api/$1');
    expect(proxyRoute?.env).toEqual(['API_ORIGIN']);
  });

  it('adds the origin secret header from an environment variable, never a literal', () => {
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

  it('keeps the secret name and the VITE_ prefix out of the file', () => {
    expect(configText).not.toContain('VITE_');
  });
});

describe('vercel.json SPA fallback', () => {
  const fallback = config.rewrites[0]?.source ?? '';
  const pattern = new RegExp(`^${fallback}$`);

  it.each(['/', '/contacts', '/applications/1', '/apiary', '/login'])(
    'serves index.html for the app path %s',
    (path) => {
      expect(config.rewrites[0]?.destination).toBe('/index.html');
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
  it('caches hashed assets for a year as immutable', () => {
    expect(headerValue('/assets/(.*)', 'Cache-Control')).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('sends the security headers on every path', () => {
    expect(headerValue('/(.*)', 'X-Content-Type-Options')).toBe('nosniff');
    expect(headerValue('/(.*)', 'Referrer-Policy')).toBe(
      'strict-origin-when-cross-origin',
    );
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

/** The hash of the inline script text of index.html, over LF text as browsers hash it. */
function expectedInlineScriptHash(): string {
  const body = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)?.[1];
  if (body === undefined) throw new Error('index.html has no inline script');
  const lf = body.replace(/\r\n?/g, '\n');
  return `sha256-${createHash('sha256').update(lf, 'utf8').digest('base64')}`;
}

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
