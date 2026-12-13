import { Search } from 'lucide-react';
import { useRef, type RefObject } from 'react';
import { FullScreenDialog } from '@/shared/ui';
import { revealFrom } from '../../model/mobile-search/reveal-origin';
import { useMobileSearch } from '../../model/mobile-search/use-mobile-search';
import { SearchLayer } from './SearchLayer';
import styles from './MobileSearch.module.css';

export interface MobileSearchProps {
  /** The signed-in user. Recent searches are kept per user. */
  userId: string;
  /** The page; it gets focus when a navigation closes the search. */
  mainRef: RefObject<HTMLElement | null>;
}

/**
 * The mobile search: a button in the top bar that opens a full-screen layer over the page. The
 * layer and its board data mount only while it is open, so the closed button requests nothing.
 */
export function MobileSearch({ userId, mainRef }: MobileSearchProps) {
  const search = useMobileSearch();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleOpenChange(open: boolean) {
    if (!open) {
      search.closeSearch();
      return;
    }
    // The layer grows from the button where it is on the screen now.
    const rect = triggerRef.current?.getBoundingClientRect() ?? null;
    search.openSearch(
      revealFrom(rect, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }

  return (
    <FullScreenDialog
      open={search.open}
      onOpenChange={handleOpenChange}
      title="Search"
      reveal={search.reveal}
      initialFocusRef={inputRef}
      onCloseAutoFocus={(event) => {
        // After a navigation the new page gets focus; otherwise focus returns to the button.
        if (search.closedByNavigation) {
          event.preventDefault();
          mainRef.current?.focus();
        }
      }}
      trigger={
        <button
          ref={triggerRef}
          type="button"
          className={styles.trigger}
          aria-label="Search"
        >
          <Search size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      }
    >
      <SearchLayer
        userId={userId}
        inputRef={inputRef}
        onClose={search.closeSearch}
      />
    </FullScreenDialog>
  );
}
