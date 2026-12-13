import { Menu } from 'lucide-react';
import type { Ref } from 'react';
import { BrandMark } from './BrandMark';
import styles from './MobileTopBar.module.css';

export interface MobileTopBarProps {
  menuOpen: boolean;
  onOpenMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}

/**
 * The mobile top bar: the logo and the app name, and the button that opens the menu. The page
 * title stays in the page.
 */
export function MobileTopBar({
  menuOpen,
  onOpenMenu,
  menuButtonRef,
}: MobileTopBarProps) {
  return (
    <header className={styles.bar}>
      <div className={styles.brand}>
        <BrandMark size="sm" />
        <span className={styles.name}>Job Tracker</span>
      </div>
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
    </header>
  );
}
