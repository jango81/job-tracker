import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Plugin } from 'vite';

// `vite preview` serves the production build with the same response headers as Vercel, read
// from `vercel.json` (one source, no copy). Vercel sends the `headers` of that file on static
// files and on the SPA fallback; it never sends them on the proxied `/api` responses, because
// the `routes` of the file answer those first. The dev server does not get them at all: its
// HMR client needs inline code that the CSP forbids.

const headerRulesSchema = z.object({
  headers: z.array(
    z.object({
      source: z.string(),
      headers: z.array(z.object({ key: z.string(), value: z.string() })),
    }),
  ),
});

/** One `headers` entry of vercel.json, as written there. */
export type VercelHeaderRule = z.infer<
  typeof headerRulesSchema
>['headers'][number];

/** A header rule with its `source` translated into a path test. */
export interface CompiledHeaderRule {
  matches: (pathname: string) => boolean;
  headers: VercelHeaderRule['headers'];
}

/** Reads the `headers` list of a vercel.json file. Throws when the shape is wrong. */
export function loadHeaderRules(vercelConfigPath: string): VercelHeaderRule[] {
  const json: unknown = JSON.parse(readFileSync(vercelConfigPath, 'utf8'));
  const parsed = headerRulesSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `vite-hosting-headers: ${vercelConfigPath} has no valid "headers" list: ${parsed.error.message}`,
    );
  }
  return parsed.data.headers;
}

/**
 * Translates a vercel.json `source` into a path test. Only the two patterns the file uses are
 * supported: `/(.*)` (every path) and `/<segments>/(.*)` (a path prefix). Any other pattern
 * throws, so a new rule cannot silently be missing from the preview server.
 */
export function compileSource(source: string): (pathname: string) => boolean {
  if (source === '/(.*)') return () => true;

  const prefix = /^\/((?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+)\/\(\.\*\)$/.exec(
    source,
  );
  if (prefix?.[1]) {
    const start = `/${prefix[1]}/`;
    return (pathname) => pathname.startsWith(start);
  }

  throw new Error(
    `vite-hosting-headers: unsupported source "${source}" in vercel.json. ` +
      'Only "/(.*)" and "/<path>/(.*)" are translated; extend compileSource for a new pattern.',
  );
}

/** True for the proxied api paths, which never get the hosting headers. */
function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/** The headers that apply to one request path, later rules overriding earlier ones. */
export function headersFor(
  pathname: string,
  rules: readonly CompiledHeaderRule[],
): Record<string, string> {
  if (isApiPath(pathname)) return {};

  const headers: Record<string, string> = {};
  for (const rule of rules) {
    if (!rule.matches(pathname)) continue;
    for (const header of rule.headers) headers[header.key] = header.value;
  }
  return headers;
}

export function compileRules(
  rules: readonly VercelHeaderRule[],
): CompiledHeaderRule[] {
  return rules.map((rule) => ({
    matches: compileSource(rule.source),
    headers: rule.headers,
  }));
}

/** The file of the build output that a `/assets/...` path names, or null when it is outside. */
function assetFile(outDir: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = normalize(join(outDir, decoded));
  return file.startsWith(outDir + sep) ? file : null;
}

/**
 * Preview-only plugin: adds the vercel.json headers to the responses of `vite preview`, and
 * answers a missing `/assets/*` file with 404 instead of the SPA page, as Vercel does.
 */
export function hostingHeaders(
  vercelConfigPath = fileURLToPath(new URL('./vercel.json', import.meta.url)),
): Plugin {
  // Translated now, not per request: an unsupported `source` fails the start of the server.
  const rules = compileRules(loadHeaderRules(vercelConfigPath));

  return {
    name: 'job-tracker:hosting-headers',
    configurePreviewServer(server) {
      const outDir = resolve(server.config.root, server.config.build.outDir);

      // Runs before the preview's own middlewares (proxy, static files, SPA fallback), so the
      // headers reach every response they apply to, and the proxy is left out by isApiPath.
      server.middlewares.use(
        (req: IncomingMessage, res: ServerResponse, next: () => void) => {
          const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
          const headers = headersFor(pathname, rules);
          for (const [key, value] of Object.entries(headers)) {
            res.setHeader(key, value);
          }

          if (pathname.startsWith('/assets/')) {
            const file = assetFile(outDir, pathname);
            if (file === null || !existsSync(file)) {
              res.statusCode = 404;
              res.end('Not Found');
              return;
            }
          }
          next();
        },
      );
    },
  };
}
