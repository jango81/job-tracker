import { useCallback, useSyncExternalStore } from 'react';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  getDarkMediaQuery,
  getEffectiveTheme,
  readStoredTheme,
  storeTheme,
  type Theme,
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

/** The effective theme and a toggle that stores the opposite as the user's choice. */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const theme = useSyncExternalStore(subscribe, getEffectiveTheme);

  const toggleTheme = useCallback(() => {
    const next: Theme = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    applyTheme(next);
    notify();
  }, []);

  return { theme, toggleTheme };
}
