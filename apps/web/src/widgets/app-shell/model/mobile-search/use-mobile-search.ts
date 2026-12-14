import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { subscribeToDesktop, useIsDesktop } from '../use-is-desktop';
import type { FullScreenReveal } from '@/shared/ui';

const INITIAL_REVEAL: FullScreenReveal = { x: 0, y: 0, radius: 0 };

export interface MobileSearchState {
  /** Whether the search layer is open. It is never open on the desktop layout. */
  open: boolean;
  /**
   * True when the search closed without the user choosing a control in it: a navigation, or the
   * viewport reaching the desktop layout. Focus then goes to the page, not to the hidden button.
   */
  focusPage: boolean;
  /** Where the layer is revealed from; the value of the last opening. */
  reveal: FullScreenReveal;
  openSearch: (reveal: FullScreenReveal) => void;
  closeSearch: () => void;
}

/**
 * The open state of the mobile search. It is open for one location: the state keeps the location
 * key it was opened on, so any navigation (a result link, Back, a redirect) closes it without an
 * effect. The key is then dropped, so Back to the same page does not reopen it. When the viewport
 * reaches the desktop layout, the search is closed for good.
 */
export function useMobileSearch(): MobileSearchState {
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [focusPage, setFocusPage] = useState(false);
  const [reveal, setReveal] = useState(INITIAL_REVEAL);

  if (openKey !== null && openKey !== location.key) {
    setOpenKey(null);
    setFocusPage(true);
  }

  // A subscription to an outside event (the media query), not a sync of state with state.
  useEffect(
    () =>
      subscribeToDesktop((matches) => {
        if (matches) {
          setOpenKey(null);
          // The button that opened the search is hidden from now on.
          setFocusPage(true);
        }
      }),
    [],
  );

  return {
    open: openKey !== null && openKey === location.key && !isDesktop,
    focusPage,
    reveal,
    openSearch: (next) => {
      setFocusPage(false);
      setReveal(next);
      setOpenKey(location.key);
    },
    closeSearch: () => {
      setOpenKey(null);
    },
  };
}
