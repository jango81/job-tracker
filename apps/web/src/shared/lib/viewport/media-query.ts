import { useCallback, useSyncExternalStore } from 'react';

/** The media query list of `query`, or null where the browser has no `matchMedia` (such as some test setups). */
function getMedia(query: string): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(query)
    : null;
}

/**
 * Calls `listener` with whether `query` matches, each time that changes. Returns the function that
 * stops the calls.
 */
export function subscribeToMediaQuery(
  query: string,
  listener: (matches: boolean) => void,
): () => void {
  const media = getMedia(query);
  const onChange = () => {
    listener(media?.matches ?? false);
  };
  media?.addEventListener('change', onChange);
  return () => {
    media?.removeEventListener('change', onChange);
  };
}

/** Whether `query` matches now. */
export function readMediaQuery(query: string): boolean {
  return getMedia(query)?.matches ?? false;
}

/** Whether `query` matches now; follows changes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) =>
      subscribeToMediaQuery(query, () => {
        onChange();
      }),
    [query],
  );
  const read = useCallback(() => readMediaQuery(query), [query]);
  return useSyncExternalStore(subscribe, read, () => false);
}
