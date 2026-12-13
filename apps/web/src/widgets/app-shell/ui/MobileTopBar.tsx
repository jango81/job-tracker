import { Menu } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { BrandMark } from './BrandMark';
import styles from './MobileTopBar.module.css';

export interface MobileTopBarProps {
  menuOpen: boolean;
  onOpenMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
  /** The search button, placed before the menu button. */
  search: ReactNode;
}

/**
 * The mobile top bar: the logo and the app name, then the search and the button that opens the
 * menu. The page title stays in the page.
 */
export function MobileTopBar({
  menuOpen,
  onOpenMenu,
  menuButtonRef,
  search,
}: MobileTopBarProps) {
  return (
    <header className={styles.bar}>
      <div className={styles.brand}>
        <BrandMark size="sm" />
        <span className={styles.name}>Job Tracker</span>
      </div>
      <div className={styles.actions}>
        {search}
        <button
          ref={menuButtonRef}
          type="button"
          className={styles.menuButton}
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={onOpenMenu}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
