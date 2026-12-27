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

  it('imports the zod setting first, and no app module statically', () => {
    // Static imports run before the entry's own code. The zod setting must come first, and the
    // app (which holds the schema modules) must only be loaded by the dynamic import below.
    const staticImports = main.match(/^import\b[^;]*;/gm) ?? [];
    expect(staticImports[0]).toBe("import './app/zod-jitless';");
    expect(staticImports).not.toContainEqual(
      expect.stringMatching(/render-app|App'|router/),
    );
  });

  it('loads the app with a dynamic import of render-app', () => {
    expect(main).toMatch(/import\('\.\/app\/render-app'\)/);
  });
});
