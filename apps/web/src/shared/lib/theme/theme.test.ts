import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  clearStoredTheme,
  readStoredTheme,
  readThemeChoice,
  resolveTheme,
  storeTheme,
} from './theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  localStorage.clear();
});

describe('resolveTheme', () => {
  it.each([
    ['light', true, 'light'],
    ['light', false, 'light'],
    ['dark', true, 'dark'],
    ['dark', false, 'dark'],
    [null, true, 'dark'],
    [null, false, 'light'],
  ] as const)(
    'with stored %s and system dark=%s the theme is %s',
    (stored, prefersDark, expected) => {
      expect(resolveTheme(stored, prefersDark)).toBe(expected);
    },
  );
});

describe('readStoredTheme', () => {
  it('returns the stored choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    expect(readStoredTheme()).toBe('dark');
  });

  it('returns null when nothing is stored', () => {
    expect(readStoredTheme()).toBeNull();
  });

  it('ignores a stored value that is not a theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');

    expect(readStoredTheme()).toBeNull();
  });

  it('returns null when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readStoredTheme()).toBeNull();
  });
});

describe('storeTheme', () => {
  it('saves the choice', () => {
    storeTheme('light');

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('does not throw when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(() => storeTheme('dark')).not.toThrow();
  });
});

describe('readThemeChoice', () => {
  it('returns system when nothing valid is stored', () => {
    expect(readThemeChoice()).toBe('system');

    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readThemeChoice()).toBe('system');
  });

  it('returns the stored theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    expect(readThemeChoice()).toBe('light');
  });
});

describe('clearStoredTheme', () => {
  it('removes the saved choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    clearStoredTheme();

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('does not throw when storage throws', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => clearStoredTheme()).not.toThrow();
  });
});

describe('applyTheme', () => {
  it('sets data-theme on the root element', () => {
    applyTheme('dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
