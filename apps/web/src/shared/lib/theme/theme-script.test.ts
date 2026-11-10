import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { installMatchMedia } from '../../../../test/match-media';
import { THEME_STORAGE_KEY, getEffectiveTheme, resolveTheme } from './theme';

// The inline script cannot import modules, so it repeats the logic of theme.ts.
const html = readFileSync(
  join(import.meta.dirname, '../../../../index.html'),
  'utf8',
);
const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

function runInlineScript(): string | undefined {
  delete document.documentElement.dataset.theme;
  new Function(script)();
  return document.documentElement.dataset.theme;
}

beforeEach(() => {
  localStorage.clear();
});

describe('the no-flash inline script in index.html', () => {
  it('uses the same storage key as the app', () => {
    expect(script).toContain(`'${THEME_STORAGE_KEY}'`);
  });

  it.each([
    [null, true],
    [null, false],
    ['light', true],
    ['light', false],
    ['dark', true],
    ['dark', false],
    ['sepia', true],
    ['sepia', false],
  ])(
    'with stored %s and system dark=%s it agrees with the hook',
    (stored, dark) => {
      installMatchMedia(dark);
      if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored);

      const applied = runInlineScript();

      expect(applied).toBe(getEffectiveTheme());
      expect(applied).toBe(
        resolveTheme(
          stored === 'light' || stored === 'dark' ? stored : null,
          dark,
        ),
      );
    },
  );
});
