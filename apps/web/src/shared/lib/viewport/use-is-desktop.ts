import { subscribeToMediaQuery, useMediaQuery } from './media-query';

/**
 * The desktop breakpoint: from this width a layout shows its desktop variant. CSS media queries
 * cannot read this constant, so the CSS Modules repeat the value: 768px for `min-width` rules, and
 * 767px for the `max-width` rules that mean the mobile layout.
 */
export const DESKTOP_QUERY = '(min-width: 768px)';

/**
 * Calls `listener` with whether the viewport is at least the desktop breakpoint, each time that
 * changes. Returns the function that stops the calls.
 */
export function subscribeToDesktop(
  listener: (isDesktop: boolean) => void,
): () => void {
  return subscribeToMediaQuery(DESKTOP_QUERY, listener);
}

/** Whether the viewport is at least the desktop breakpoint; it follows resizes. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY);
}
