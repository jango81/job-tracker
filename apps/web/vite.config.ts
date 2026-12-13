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
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          environment: 'jsdom',
          setupFiles: ['./test/setup.ts'],
          include: ['src/**/*.test.{ts,tsx}'],
        },
      },
      {
        // Unit tests of the e2e helpers (e2e/support). They run in Node, without the
        // DOM setup of the app tests.
        extends: true,
        test: {
          name: 'e2e-support',
          environment: 'node',
          include: ['e2e/support/**/*.test.ts'],
        },
      },
    ],
  },
});
