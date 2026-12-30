import react from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';
import { hostingHeaders } from './vite-hosting-headers.ts';

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

// Company logos come from the app origin, as through the `/logos` route of vercel.json, so the
// CSP stays `img-src 'self'`. `changeOrigin` gives a remote storage its own `Host`. The default
// is the local storage.
const logoProxy: ProxyOptions = {
  target:
    process.env.LOGO_PROXY_TARGET ?? 'http://127.0.0.1:8333/company-logos',
  changeOrigin: true,
  rewrite: (path) => path.replace(/^\/logos/, ''),
};

// The API sets the refresh cookie with `Secure`. Browsers do not store `Secure`
// cookies on plain http, so a phone opening the dev server by LAN IP
// (http://192.168.x.x:5173) would lose the session on reload. In LAN dev mode only,
// the proxy drops that one attribute; every other attribute (HttpOnly, SameSite,
// Path, Max-Age) stays as the API sent it.
function stripSecureAttribute(cookie: string): string {
  // The first part is `name=value`; only the attribute parts after it are checked.
  const [nameValue, ...attributes] = cookie.split(';');
  const kept = attributes.filter(
    (attribute) => attribute.trim().toLowerCase() !== 'secure',
  );
  return [nameValue, ...kept].join(';');
}

const lanApiProxy: ProxyOptions = {
  target: apiProxyTarget,
  configure: (proxy) => {
    proxy.on('proxyRes', (proxyRes) => {
      const setCookie = proxyRes.headers['set-cookie'];
      if (setCookie) {
        proxyRes.headers['set-cookie'] = setCookie.map(stripSecureAttribute);
      }
    });
  },
};

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  // `vite --mode lan` is the dev server for a phone on the same Wi-Fi. `vite preview`
  // also reports command 'serve', so `isPreview` keeps it on localhost.
  const isLanDev = mode === 'lan' && command === 'serve' && !isPreview;

  return {
    // `hostingHeaders` only acts on `vite preview`: the dev server stays without the CSP.
    plugins: [react(), hostingHeaders()],
    // Resolves the `@/*` alias from the `paths` in tsconfig.app.json (found
    // through the references of tsconfig.json). Requires Vite 8.
    resolve: { tsconfigPaths: true },
    server: {
      port: 5173,
      // Listens on all interfaces (LAN dev mode only); other modes stay on localhost.
      ...(isLanDev ? { host: true } : {}),
      // Serves the API from the same origin as the app, so the browser sends the
      // `SameSite=Strict` refresh cookie (`Path=/api/v1/auth`) without CORS
      // credentials. `vite preview` reuses `server.proxy`.
      // `API_PROXY_TARGET` is read when Vite starts (not a `VITE_*` variable, so it
      // never reaches the bundle). The e2e run points preview at its own api port.
      // The key is the same regex as the `^/api/(.*)$` route of vercel.json, so `/apiary`
      // is not proxied in dev or preview either (a key starting with `^` is a regex in Vite).
      proxy: {
        '^/api/': isLanDev ? lanApiProxy : apiProxyTarget,
        // Vite tests a `^` key against the URL with its query string, so the key allows one.
        '^/logos/[0-9a-f]{64}(\\?.*)?$': logoProxy,
      },
    },
    test: {
      globals: true,
      restoreMocks: true,
      // Date logic in tests must not depend on the time zone of the machine.
      env: { TZ: 'UTC' },
      environment: 'jsdom',
      // Node 25+ defines its own `localStorage`, which is `undefined` without
      // `--localstorage-file` and keeps Vitest from exposing the jsdom one.
      execArgv: ['--no-experimental-webstorage'],
      setupFiles: ['./test/setup.ts'],
      // `test/hosting` holds the tests of the Vercel config and of the preview header plugin,
      // which live outside `src`.
      include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
    },
  };
});
