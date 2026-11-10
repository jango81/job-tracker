type Listener = (event: MediaQueryListEvent) => void;

/**
 * jsdom has no `window.matchMedia`. This installs a stub that answers only
 * `(prefers-color-scheme: dark)` (every other query does not match) and lets a
 * test change the system preference.
 */
export function installMatchMedia(initialDark = false): {
  setDark: (dark: boolean) => void;
} {
  let dark = initialDark;
  const listeners = new Set<Listener>();

  window.matchMedia = (query: string): MediaQueryList => {
    const isDarkQuery = query === '(prefers-color-scheme: dark)';
    return {
      get matches() {
        return isDarkQuery && dark;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: Listener) => {
        if (isDarkQuery) listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: Listener) => {
        listeners.delete(listener);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  };

  return {
    setDark(next) {
      dark = next;
      listeners.forEach((listener) =>
        listener({ matches: next } as MediaQueryListEvent),
      );
    },
  };
}
