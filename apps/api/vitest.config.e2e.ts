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
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: '5432',
      POSTGRES_USER: 'test',
      POSTGRES_PASSWORD: 'e2e-postgres-password-16+',
      POSTGRES_DB: 'job_tracker_test',
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6379',
      REDIS_PASSWORD: 'e2e-redis-password-16+',
      JWT_ACCESS_SECRET: 'e2e-test-secret-that-is-at-least-32-chars',
      CORS_ORIGIN: 'http://allowed.test',
    },
  },
});
