import { defineConfig } from 'vitest/config';

/**
 * Config of the manual vacancy extraction eval (`pnpm eval:vacancies`). Kept apart from the
 * unit and e2e configs, so the eval never runs in `test`, `test:e2e` or CI.
 *
 * The report is the output of the run, so it is printed even when every test passes: console
 * output is not silenced and the default reporter is used.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['evals/**/*.eval.ts'],
    testTimeout: 30 * 60_000,
    hookTimeout: 5 * 60_000,
    fileParallelism: false,
    silent: false,
    reporters: ['default'],
  },
});
