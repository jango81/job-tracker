import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { subscribeToDesktop, useIsDesktop } from './use-is-desktop';
import { useSwipeToClose, type SwipeToClose } from './use-swipe-to-close';

export interface AppMenu {
  /** Whether the mobile menu is open. It is never open on the desktop layout. */
  open: boolean;
  /**
   * True when the menu closed without the user choosing a control in it: a navigation, or the
   * viewport reaching the desktop layout. Focus then goes to the page, not to the hidden button.
   */
  focusPage: boolean;
  openMenu: () => void;
  closeMenu: () => void;
  swipe: SwipeToClose;
}

/**
 * The state of the mobile menu. It is open for one location: the open state keeps the location key
 * it was opened on, so any navigation (a link, Back, a redirect) closes it without an effect. The
 * key is then dropped, because Back restores it and would reopen the menu. When the viewport reaches
 * the desktop layout, the menu is closed for good, so that a resize back does not reopen it.
 */
export function useAppMenu(): AppMenu {
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [focusPage, setFocusPage] = useState(false);
  const swipe = useSwipeToClose({ onClose: () => setOpenKey(null) });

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
          // The button that opened the menu is hidden from now on.
          setFocusPage(true);
        }
      }),
    [],
  );

  return {
    open: openKey !== null && openKey === location.key && !isDesktop,
    focusPage,
    openMenu: () => {
      swipe.reset();
      setFocusPage(false);
      setOpenKey(location.key);
    },
    closeMenu: () => {
      setOpenKey(null);
    },
    swipe,
  };
}
