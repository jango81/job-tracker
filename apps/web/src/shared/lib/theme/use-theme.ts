import { useCallback, useSyncExternalStore } from 'react';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  clearStoredTheme,
  getDarkMediaQuery,
  getEffectiveTheme,
  readStoredTheme,
  readThemeChoice,
  storeTheme,
  type Theme,
  type ThemeChoice,
} from './theme';

// Same-tab changes do not fire the `storage` event, so toggles notify here.
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);

  const media = getDarkMediaQuery();
  const onSystemChange = () => {
    // A stored choice keeps winning over the system preference.
    if (readStoredTheme() === null) {
      applyTheme(getEffectiveTheme());
      onChange();
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) {
      applyTheme(getEffectiveTheme());
      onChange();
    }
  };
  media?.addEventListener('change', onSystemChange);
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(onChange);
    media?.removeEventListener('change', onSystemChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * The effective theme, the user's choice (`system` until they pick a theme) and two ways to change
 * it. `toggleTheme` stores the opposite of the effective theme; `setChoice` stores a theme or, for
 * `system`, removes the saved value so the system preference applies again.
 */
export function useTheme(): {
  theme: Theme;
  choice: ThemeChoice;
  toggleTheme: () => void;
  setChoice: (choice: ThemeChoice) => void;
} {
  const theme = useSyncExternalStore(subscribe, getEffectiveTheme);
  const choice = useSyncExternalStore(subscribe, readThemeChoice);

  const toggleTheme = useCallback(() => {
    const next: Theme = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    applyTheme(next);
    notify();
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    if (next === 'system') {
      clearStoredTheme();
    } else {
      storeTheme(next);
    }
    applyTheme(getEffectiveTheme());
    notify();
  }, []);

  return { theme, choice, toggleTheme, setChoice };
}
