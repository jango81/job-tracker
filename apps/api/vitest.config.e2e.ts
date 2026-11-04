import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // A complete, valid environment; nothing here connects anywhere because the
    // test app replaces the database module and the Redis client.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgres://test:test@localhost:5432/job_tracker_test',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'e2e-test-secret-that-is-at-least-32-chars',
      CORS_ORIGIN: 'http://allowed.test',
    },
  },
});
