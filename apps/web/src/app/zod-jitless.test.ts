import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import './zod-jitless';

describe('zod without eval', () => {
  it('runs zod in jitless mode, so the production CSP (no unsafe-eval) is not violated', () => {
    expect(z.config().jitless).toBe(true);
  });
});

describe('the entry module', () => {
  const main = readFileSync(join(import.meta.dirname, '../main.tsx'), 'utf8');

  it('has exactly these static imports, the zod setting first, so the app loads after it', () => {
    // Static imports run before the entry's own code. The app (which holds the schema modules)
    // is only loaded by the dynamic import of render-app, never statically.
    const staticImports = main.match(/^import\b[^;]*;/gm) ?? [];
    expect(staticImports).toEqual([
      "import './app/zod-jitless';",
      "import { startApp } from './app/start-app';",
    ]);
  });

  it('loads the app with a dynamic import of render-app', () => {
    expect(main).toMatch(/import\('\.\/app\/render-app'\)/);
  });
});
