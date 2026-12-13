import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Resolves the `@/*` alias from the `paths` in tsconfig.app.json (found
  // through the references of tsconfig.json). Requires Vite 8.
  resolve: { tsconfigPaths: true },
  server: {
    port: 5173,
    // Serves the API from the same origin as the app, so the browser sends the
    // `SameSite=Strict` refresh cookie (`Path=/api/v1/auth`) without CORS
    // credentials. `vite preview` reuses `server.proxy`.
    // `API_PROXY_TARGET` is read when Vite starts (not a `VITE_*` variable, so it
    // never reaches the bundle). The e2e run points preview at its own api port.
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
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
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
