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

  it('has no static import except the zod setting, so the app starts after zod is configured', () => {
    const staticImports = main.match(/^import\b[^;]*;/gm) ?? [];
    expect(staticImports).toEqual(["import './app/zod-jitless';"]);
  });

  it('loads the app with a dynamic import after the zod setting', () => {
    expect(main).toMatch(/import\('\.\/app\/render-app'\)/);
  });
});
