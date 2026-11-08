/**
 * Time budget for loading AppModule from a cold module registry. The environment
 * is validated only after every module of the application graph has been
 * evaluated, so the test pays for the full import (Nest, TypeORM, Swagger,
 * Redis and all feature modules). That takes 3-9 s on a slow Windows or CI
 * machine, which exceeds the 5 s Vitest default; the budget leaves about 3x
 * headroom over the slowest measured run.
 */
const COLD_APP_MODULE_IMPORT_TIMEOUT_MS = 30_000;

describe('application bootstrap (e2e)', () => {
  beforeEach(() => {
    // AppModule validates the environment when it is first imported; a fresh
    // module registry makes each test re-run that validation.
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it(
    'fails to load AppModule with an error naming POSTGRES_HOST when it is empty',
    async () => {
      vi.stubEnv('POSTGRES_HOST', '');

      const load = import('../src/app.module.js');

      await expect(load).rejects.toThrow(/POSTGRES_HOST/);
    },
    COLD_APP_MODULE_IMPORT_TIMEOUT_MS,
  );
});
