import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
