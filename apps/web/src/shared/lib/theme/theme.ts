export type Theme = 'light' | 'dark';

/**
 * localStorage key of the user's explicit choice. The inline script in
 * `index.html` repeats this value (it runs before any module loads); the
 * `theme-script.test.ts` test keeps the two in sync.
 */
export const THEME_STORAGE_KEY = 'jt-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

/** The stored choice, or `null` when nothing valid is stored or storage is unavailable. */
export function readStoredTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

/** Saves the user's choice; silently does nothing when storage is unavailable. */
export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice just lasts for this page.
  }
}

/** The explicit choice wins; without one the system preference decides. */
export function resolveTheme(
  stored: Theme | null,
  prefersDark: boolean,
): Theme {
  return stored ?? (prefersDark ? 'dark' : 'light');
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function getDarkMediaQuery(): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK_QUERY)
    : null;
}

/** The theme in effect now: stored choice, else the system preference. */
export function getEffectiveTheme(): Theme {
  return resolveTheme(readStoredTheme(), getDarkMediaQuery()?.matches ?? false);
}
