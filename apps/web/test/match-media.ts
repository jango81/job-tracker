import {
  COARSE_POINTER_QUERY,
  DESKTOP_QUERY,
} from '../src/shared/lib/viewport';

type Listener = (event: MediaQueryListEvent) => void;

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * jsdom has no `window.matchMedia`. This installs a stub where every query does not match, except
 * the ones a test sets: `(prefers-color-scheme: dark)` through `initialDark` and `setDark`, and any
 * other query through `setMatch`. Changes are sent to the listeners of that query.
 */
export function installMatchMedia(initialDark = false): {
  setDark: (dark: boolean) => void;
  setMatch: (query: string, matches: boolean) => void;
} {
  const matches = new Map<string, boolean>([[DARK_QUERY, initialDark]]);
  const listeners = new Map<string, Set<Listener>>();

  const notify = (query: string, next: boolean) => {
    listeners
      .get(query)
      ?.forEach((listener) =>
        listener({ matches: next, media: query } as MediaQueryListEvent),
      );
  };

  window.matchMedia = (query: string): MediaQueryList =>
    ({
      get matches() {
        return matches.get(query) ?? false;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: Listener) => {
        const set = listeners.get(query) ?? new Set<Listener>();
        set.add(listener);
        listeners.set(query, set);
      },
      removeEventListener: (_type: string, listener: Listener) => {
        listeners.get(query)?.delete(listener);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;

  return {
    setDark(next) {
      matches.set(DARK_QUERY, next);
      notify(DARK_QUERY, next);
    },
    setMatch(query, next) {
      matches.set(query, next);
      notify(query, next);
    },
  };
}

/**
 * Installs the stub with the desktop layout on: `DESKTOP_QUERY` matches, so the app renders the
 * sidebar and the desktop board. Tests that check the mobile layout keep the default stub.
 */
export function installDesktopLayout(): ReturnType<typeof installMatchMedia> {
  const media = installMatchMedia();
  media.setMatch(DESKTOP_QUERY, true);
  return media;
}

/**
 * Installs the stub with a touch phone: the mobile layout (no `DESKTOP_QUERY`) and a coarse primary
 * pointer, so the components that check the pointer show their touch variant.
 */
export function installTouchMobileLayout(): ReturnType<
  typeof installMatchMedia
> {
  const media = installMatchMedia();
  media.setMatch(COARSE_POINTER_QUERY, true);
  return media;
}
