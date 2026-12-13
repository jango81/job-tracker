import { defineConfig } from 'vitest/config';

// Unit tests of the e2e helpers only. The specs in specs/ are run by Playwright.
export default defineConfig({
  test: {
    include: ['support/**/*.test.ts'],
  },
});
