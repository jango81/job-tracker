import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get, type IncomingHttpHeaders } from 'node:http';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createViteServer, preview } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { server as msw } from '../msw/server';

// Boots the dev server and the preview server from the real vite.config.ts and points the logo
// proxy at a local server that acts as the storage.

const webRoot = join(import.meta.dirname, '../..');
const configFile = join(webRoot, 'vite.config.ts');
const host = '127.0.0.1';
const key = '0123456789abcdef'.repeat(4);
const body = 'logo bytes';

const received: { url: string | undefined; host: string | undefined }[] = [];
const storage = createServer((req, res) => {
  received.push({ url: req.url, host: req.headers.host });
  res.writeHead(200, { 'Content-Type': 'image/png' });
  res.end(body);
});

// Unset when the setup fails, so the cleanup checks it.
let workdir: string | undefined;

function portOf(server: Server | null): number {
  const address = server?.address();
  if (!address || typeof address === 'string') {
    throw new Error('the server does not listen on TCP');
  }
  return address.port;
}

function request(
  port: number,
  path: string,
): Promise<{
  status: number | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    get({ host, port, path, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: text }),
      );
    }).on('error', reject);
  });
}

beforeAll(async () => {
  // MSW intercepts `node:http` too. This file talks to its own loopback servers only.
  msw.close();
  await new Promise<void>((resolve) => storage.listen(0, host, resolve));
  vi.stubEnv(
    'LOGO_PROXY_TARGET',
    `http://${host}:${portOf(storage)}/company-logos`,
  );
  workdir = mkdtempSync(join(tmpdir(), 'logo-proxy-'));
  writeFileSync(join(workdir, 'index.html'), '<!doctype html>');
});

afterAll(async () => {
  vi.unstubAllEnvs();
  // test/setup.ts closes MSW after this hook, which fails on a closed server.
  msw.listen();
  storage.closeAllConnections();
  await new Promise((resolve) => storage.close(resolve));
  if (workdir) rmSync(workdir, { recursive: true, force: true });
});

interface RunningServer {
  port: number;
  close: () => Promise<void>;
}

function tempDir(): string {
  if (!workdir) throw new Error('the setup made no temp directory');
  return workdir;
}

async function startDev(mode: string): Promise<RunningServer> {
  const vite = await createViteServer({
    configFile,
    root: webRoot,
    mode,
    logLevel: 'silent',
    cacheDir: join(tempDir(), `cache-${mode}`),
    optimizeDeps: { noDiscovery: true, include: [] },
    // `host` overrides the LAN mode, which listens on all interfaces.
    server: {
      host,
      port: 0,
      strictPort: false,
      ws: false,
      watch: null,
      // The fallback answers with the real index.html; its app graph is not needed.
      preTransformRequests: false,
    },
  });
  await vite.listen();
  return { port: portOf(vite.httpServer), close: () => vite.close() };
}

async function startPreview(): Promise<RunningServer> {
  const vite = await preview({
    configFile,
    root: webRoot,
    logLevel: 'silent',
    // Stands in for `dist`, which a test run does not build.
    build: { outDir: tempDir() },
    preview: { host, port: 0, strictPort: false },
  });
  return { port: portOf(vite.httpServer), close: () => vite.close() };
}

// The local proxies do not add the headers of vercel.json, so the file itself is checked.
describe('the logo route of vercel.json', () => {
  it('lets only our own origin embed a logo', () => {
    const config: unknown = JSON.parse(
      readFileSync(join(webRoot, 'vercel.json'), 'utf8'),
    );

    expect(config).toHaveProperty(
      'routes',
      expect.arrayContaining([
        expect.objectContaining({
          dest: '$LOGO_BASE_URL/$1',
          headers: expect.objectContaining({
            'Cross-Origin-Resource-Policy': 'same-origin',
          }),
        }),
      ]),
    );
  });
});

describe.each([
  ['dev server', () => startDev('development')],
  ['LAN dev server', () => startDev('lan')],
  ['preview server', startPreview],
])('the logo proxy of the %s', (_name, start) => {
  let running: RunningServer | undefined;

  beforeAll(async () => {
    running = await start();
  }, 30_000);

  afterAll(async () => {
    await running?.close();
  });

  function ask(path: string) {
    if (!running) throw new Error('the server did not start');
    return request(running.port, path);
  }

  it('serves a logo from the storage, under its own host name', async () => {
    received.length = 0;

    const response = await ask(`/logos/${key}`);

    expect(received).toEqual([
      { url: `/company-logos/${key}`, host: `${host}:${portOf(storage)}` },
    ]);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.body).toBe(body);
  });

  it('keeps the query string on the way to the storage', async () => {
    received.length = 0;

    const response = await ask(`/logos/${key}?v=1`);

    expect(received.map((entry) => entry.url)).toEqual([
      `/company-logos/${key}?v=1`,
    ]);
    expect(response.body).toBe(body);
  });

  it.each([
    `/logos/${key.slice(1)}`,
    `/logos/${key}a`,
    `/logos/${key.toUpperCase()}`,
    `/logos/a/${key}`,
    `/logos/${key}/x`,
    `/logos/${key}/`,
    `/logos/${key.slice(1)}?v=1`,
    '/logos',
    '/logos/',
  ])('answers %s with the app, not from the storage', async (path) => {
    received.length = 0;

    const response = await ask(path);

    expect(received).toEqual([]);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
  });
});
