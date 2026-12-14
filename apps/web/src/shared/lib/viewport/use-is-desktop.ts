import { useSyncExternalStore } from 'react';

/**
 * The desktop breakpoint: from this width a layout shows its desktop variant. CSS media queries
 * cannot read this constant, so the CSS Modules repeat the value: 768px for `min-width` rules, and
 * 767px for the `max-width` rules that mean the mobile layout.
 */
export const DESKTOP_QUERY = '(min-width: 768px)';

function getDesktopMedia(): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(DESKTOP_QUERY)
    : null;
}

/**
 * Calls `listener` with whether the viewport is at least the desktop breakpoint, each time that
 * changes. Returns the function that stops the calls.
 */
export function subscribeToDesktop(
  listener: (isDesktop: boolean) => void,
): () => void {
  const media = getDesktopMedia();
  const onChange = () => {
    listener(media?.matches ?? false);
  };
  media?.addEventListener('change', onChange);
  return () => {
    media?.removeEventListener('change', onChange);
  };
}

function subscribeToChanges(onChange: () => void): () => void {
  return subscribeToDesktop(() => {
    onChange();
  });
}

function readIsDesktop(): boolean {
  return getDesktopMedia()?.matches ?? false;
}

/** Whether the viewport is at least the desktop breakpoint; it follows resizes. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeToChanges, readIsDesktop, () => false);
}
