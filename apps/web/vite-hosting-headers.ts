import { readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { z } from 'zod';

// `vite preview` answers like Vercel does for apps/web/vercel.json: it reads the `routes` of that
// file and runs them in the same order, so the headers, the SPA fallback and the 404 of a missing
// asset come from one source. Only the route shapes the file uses are supported; any other shape
// fails when the server starts. The dev server gets none of this: its HMR client needs inline code
// that the CSP forbids.

const headerMapSchema = z.record(z.string(), z.string());

const routeSchema = z.union([
  z
    .object({
      src: z.string(),
      status: z.number().int(),
      caseSensitive: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      src: z.string(),
      headers: headerMapSchema,
      continue: z.literal(true),
      caseSensitive: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      src: z.string(),
      dest: z.string(),
      check: z.boolean().optional(),
      caseSensitive: z.boolean().optional(),
      // Vercel only: the preview plans by path and does not enforce the methods.
      methods: z.array(z.string()).optional(),
      env: z.array(z.string()).optional(),
      headers: headerMapSchema.optional(),
      transforms: z.array(z.unknown()).optional(),
    })
    .strict(),
  z.object({ handle: z.enum(['filesystem', 'hit']) }).strict(),
]);

const vercelRoutesSchema = z.object({ routes: z.array(routeSchema) });

type Matcher = (pathname: string) => boolean;
type Headers = Record<string, string>;

type Entry =
  | { kind: 'filesystem' }
  | { kind: 'hit' }
  | { kind: 'status'; match: Matcher; status: number }
  | { kind: 'headers'; match: Matcher; headers: Headers }
  | { kind: 'proxy'; match: Matcher }
  | { kind: 'rewrite'; match: Matcher; target: string };

/** The routes of vercel.json, translated into path tests and checked for the supported order. */
export type CompiledRoutes = readonly Entry[];

/** What the preview server does with one request path. */
export type ResponsePlan =
  | { kind: 'status'; status: number }
  | { kind: 'proxy' }
  | { kind: 'file'; headers: Headers }
  | { kind: 'rewrite'; target: string; headers: Headers }
  | { kind: 'not-found'; headers: Headers };

// `@vercel/routing-utils` does not document a default for a missing `caseSensitive`. The preview
// treats a missing value as case-sensitive; Vercel may not. Routes that need either behavior set
// `caseSensitive` explicitly (the health route sets `false`).
function matcherFor(route: { src: string; caseSensitive?: boolean }): Matcher {
  let pattern: RegExp;
  try {
    pattern = new RegExp(route.src, route.caseSensitive === false ? 'i' : '');
  } catch (error) {
    throw new Error(
      `vite-hosting-headers: invalid route source "${route.src}" in vercel.json`,
      { cause: error },
    );
  }
  return (pathname) => pattern.test(pathname);
}

function compileRoute(route: z.infer<typeof routeSchema>): Entry {
  if ('handle' in route) return { kind: route.handle };

  const match = matcherFor(route);
  if ('status' in route) return { kind: 'status', match, status: route.status };
  if ('continue' in route) {
    return { kind: 'headers', match, headers: route.headers };
  }

  // An external origin is an environment variable (`$API_ORIGIN`, `$LOGO_BASE_URL`). The preview
  // server hands those paths to the Vite proxy; the file's headers and transforms are Vercel's,
  // not the preview's.
  if (route.dest.startsWith('$')) return { kind: 'proxy', match };
  if (route.dest.startsWith('/') && route.headers === undefined) {
    return { kind: 'rewrite', match, target: route.dest };
  }
  throw new Error(
    `vite-hosting-headers: route "${route.src}" to "${route.dest}" in vercel.json is not supported by the preview server.`,
  );
}

/**
 * Checks the order the preview server relies on: response headers and status routes before the
 * filesystem step, the SPA fallback between the filesystem and the hit step, and the cache
 * headers after the hit step (so they apply to files that exist, never to a 404).
 */
function checkOrder(entries: readonly Entry[]): void {
  const filesystem = entries.findIndex((entry) => entry.kind === 'filesystem');
  if (filesystem === -1) {
    throw new Error(
      'vite-hosting-headers: vercel.json needs a { "handle": "filesystem" } step.',
    );
  }
  const hit = entries.findIndex((entry) => entry.kind === 'hit');
  if (hit !== -1 && hit < filesystem) {
    throw new Error(
      'vite-hosting-headers: { "handle": "hit" } must come after the filesystem step.',
    );
  }

  entries.forEach((entry, index) => {
    if (entry.kind === 'filesystem' || entry.kind === 'hit') return;
    const allowed: readonly Entry['kind'][] =
      index < filesystem
        ? ['status', 'proxy', 'headers']
        : hit === -1 || index < hit
          ? ['rewrite']
          : ['headers'];
    if (!allowed.includes(entry.kind)) {
      throw new Error(
        `vite-hosting-headers: a "${entry.kind}" route at position ${index} of vercel.json is not supported there.`,
      );
    }
  });
}

/** Translates the `routes` of a parsed vercel.json. Throws on any shape it cannot run. */
export function compileRoutes(json: unknown): CompiledRoutes {
  const parsed = vercelRoutesSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `vite-hosting-headers: unsupported "routes" in vercel.json: ${parsed.error.message}`,
    );
  }
  const entries = parsed.data.routes.map(compileRoute);
  checkOrder(entries);
  return entries;
}

/** Plans the answer for one request path. `isFile` says whether the build has that file. */
export function planResponse(
  entries: CompiledRoutes,
  pathname: string,
  isFile: boolean,
): ResponsePlan {
  const filesystem = entries.findIndex((entry) => entry.kind === 'filesystem');
  const hit = entries.findIndex((entry) => entry.kind === 'hit');
  const headers: Headers = {};

  for (const entry of entries.slice(0, filesystem)) {
    if (entry.kind === 'status' && entry.match(pathname)) {
      return { kind: 'status', status: entry.status };
    }
    if (entry.kind === 'proxy' && entry.match(pathname))
      return { kind: 'proxy' };
    if (entry.kind === 'headers' && entry.match(pathname)) {
      Object.assign(headers, entry.headers);
    }
  }

  if (isFile) {
    if (hit !== -1) {
      for (const entry of entries.slice(hit + 1)) {
        if (entry.kind === 'headers' && entry.match(pathname)) {
          Object.assign(headers, entry.headers);
        }
      }
    }
    return { kind: 'file', headers };
  }

  const end = hit === -1 ? entries.length : hit;
  for (const entry of entries.slice(filesystem + 1, end)) {
    if (entry.kind === 'rewrite' && entry.match(pathname)) {
      return { kind: 'rewrite', target: entry.target, headers };
    }
  }
  return { kind: 'not-found', headers };
}

/** The file of the build output that a path names, or null when it would leave the folder. */
function buildFile(outDir: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = normalize(join(outDir, decoded));
  return file.startsWith(outDir + sep) ? file : null;
}

/** True only for a regular file of the build output (a directory such as `/assets/` is not). */
function isBuildFile(outDir: string, pathname: string): boolean {
  const file = buildFile(outDir, pathname);
  if (file === null) return false;
  try {
    return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  } catch {
    return false;
  }
}

function setHeaders(res: ServerResponse, headers: Headers): void {
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
}

/**
 * Preview-only plugin. Runs the routes of vercel.json for every request before the preview's own
 * middlewares: status answers, the hand-off to the API and logo proxies, the security headers,
 * the static files, the SPA fallback and the cache headers of hashed assets.
 */
export function hostingHeaders(
  vercelConfigPath = fileURLToPath(new URL('./vercel.json', import.meta.url)),
): Plugin {
  // Translated now, not per request: an unsupported route fails the start of the server.
  const entries = compileRoutes(
    JSON.parse(readFileSync(vercelConfigPath, 'utf8')),
  );

  return {
    name: 'job-tracker:hosting-headers',
    configurePreviewServer(server) {
      const outDir = resolve(server.config.root, server.config.build.outDir);

      server.middlewares.use(
        (req: IncomingMessage, res: ServerResponse, next: () => void) => {
          const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
          const plan = planResponse(
            entries,
            pathname,
            isBuildFile(outDir, pathname),
          );

          switch (plan.kind) {
            case 'proxy':
              next();
              return;
            case 'file':
              setHeaders(res, plan.headers);
              next();
              return;
            case 'status':
              res.statusCode = plan.status;
              res.end();
              return;
            case 'rewrite':
              setHeaders(res, plan.headers);
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(readFileSync(join(outDir, plan.target)));
              return;
            case 'not-found':
              setHeaders(res, plan.headers);
              res.statusCode = 404;
              res.end('Not Found');
              return;
          }
        },
      );
    },
  };
}
