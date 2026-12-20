import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Read from disk: Vitest turns CSS imports (even `?raw`) into empty strings.
const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');

type Theme = 'light' | 'dark';
type Tokens = Record<string, string>;

// Collects `--name: #hex;` lines from every block that opens with `opening`.
function parseBlocks(opening: string): Tokens {
  const tokens: Tokens = {};
  let from = css.indexOf(opening);
  while (from !== -1) {
    const end = css.indexOf('}', from);
    const body = css.slice(from + opening.length, end);
    for (const [, name = '', value = ''] of body.matchAll(
      /--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g,
    )) {
      tokens[name] = value;
    }
    from = css.indexOf(opening, end);
  }
  return tokens;
}

const themes: Record<Theme, Tokens> = {
  light: parseBlocks(':root {'),
  dark: parseBlocks("[data-theme='dark'] {"),
};

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

function token(theme: Theme, name: string): string {
  const value = themes[theme][name];
  if (!value) throw new Error(`Missing token --${name} in ${theme} theme`);
  return value;
}

function ratio(theme: Theme, fg: string, bg: string): number {
  return contrast(token(theme, fg), token(theme, bg));
}

const stages = ['wishlist', 'applied', 'screening', 'interview', 'offer'];
// The stage grounds: a stage column is surface2, and accent-soft while it is the drop target.
const grounds = ['bg', 'surface', 'surface2', 'accent-soft'];

describe.each<Theme>(['light', 'dark'])('tokens.css contrast (%s)', (theme) => {
  it.each([
    ['text', 'bg'],
    ['text', 'surface'],
    ['text', 'surface2'],
    ['muted', 'bg'],
    ['muted', 'surface'],
    ['muted', 'surface2'],
    ['danger', 'bg'],
    ['danger', 'surface'],
    ['accent', 'surface'],
    ['accent', 'bg'],
    ['accent', 'surface2'],
    ['accent-fg', 'accent'],
    ['accent', 'accent-soft'],
    ['text', 'accent-soft'],
    ['muted', 'accent-soft'],
    ['danger', 'danger-soft'],
    ['warn', 'warn-soft'],
  ])('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(ratio(theme, fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // Rejected is a documented exception in the light theme only (about 2.1:1
  // to 2.5:1): the design value is kept because the dot always sits next to
  // the stage name, so color is never the only signal. In the dark theme it
  // passes like the others.
  const checked = theme === 'light' ? stages : [...stages, 'rejected'];

  it.each(checked.flatMap((s) => grounds.map((g) => [s, g] as const)))(
    'stage dot %s on %s is at least 3:1',
    (stage, ground) => {
      expect(ratio(theme, `stage-${stage}`, ground)).toBeGreaterThanOrEqual(3);
    },
  );

  if (theme === 'light') {
    it.each(grounds)(
      'stage dot rejected on %s stays the documented sub-3:1 exception',
      (ground) => {
        expect(ratio(theme, 'stage-rejected', ground)).toBeLessThan(3);
      },
    );
  }
});
