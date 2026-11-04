describe('application bootstrap (e2e)', () => {
  beforeEach(() => {
    // AppModule validates the environment when it is first imported; a fresh
    // module registry makes each test re-run that validation.
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails to load AppModule with an error naming POSTGRES_HOST when it is empty', async () => {
    vi.stubEnv('POSTGRES_HOST', '');

    const load = import('../src/app.module.js');

    await expect(load).rejects.toThrow(/POSTGRES_HOST/);
  });
});
