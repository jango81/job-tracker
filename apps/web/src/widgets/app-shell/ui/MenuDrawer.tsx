import type { CSSProperties } from 'react';
import type { User } from '@/entities/session';
import { SideSheet } from '@/shared/ui';
import { MENU_SOON_ITEMS } from '../config/nav-items';
import type { SwipeToClose } from '../model/use-swipe-to-close';
import { AccountHeader } from './AccountHeader';
import { AppearanceChoice } from './AppearanceChoice';
import { MenuNav } from './MenuNav';
import { MenuSignOut } from './MenuSignOut';
import { SoonItem } from './SoonItem';
import { ThisWeekCard } from './ThisWeekCard';
import styles from './MenuDrawer.module.css';

/** Inline custom properties: the drag offset and the stagger index. */
type CssVariables = CSSProperties & Record<`--${string}`, string | number>;

/** The scrim fades out over this many pixels of drag. */
const SCRIM_FADE_DISTANCE = 300;

/** The delay of a section's enter animation, in order from the top of the menu. */
function stagger(index: number): CssVariables {
  return { '--i': index };
}

export interface MenuDrawerProps {
  open: boolean;
  user: User;
  swipe: SwipeToClose;
  onClose: () => void;
  /** Called when the drawer has closed; the caller decides where focus goes. */
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * The mobile menu: a sheet from the right with the account, the pages, the theme choice, the
 * pages that are not built yet, and sign-out. Its contents enter in a stagger, which
 * `prefers-reduced-motion` turns off.
 */
export function MenuDrawer({
  open,
  user,
  swipe,
  onClose,
  onCloseAutoFocus,
}: MenuDrawerProps) {
  const { offset, dragging, handlers } = swipe;

  const panelStyle: CssVariables = {
    '--swipe-offset': `${offset}px`,
    transition: dragging ? 'none' : undefined,
  };
  const scrimStyle: CSSProperties | undefined =
    offset > 0
      ? { opacity: Math.max(0, 1 - offset / SCRIM_FADE_DISTANCE) }
      : undefined;

  return (
    <SideSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
      title="Menu"
      onCloseAutoFocus={onCloseAutoFocus}
      panelProps={{ ...handlers, style: panelStyle }}
      scrimProps={{ style: scrimStyle }}
    >
      <div className={styles.item} style={stagger(0)}>
        <AccountHeader email={user.email} onClose={onClose} />
      </div>
      <div className={styles.item} style={stagger(1)}>
        <ThisWeekCard />
      </div>
      <div className={styles.item} style={stagger(2)}>
        <MenuNav />
      </div>
      <div className={styles.item} style={stagger(3)}>
        <AppearanceChoice />
      </div>
      <div className={`${styles.item} ${styles.footer}`} style={stagger(4)}>
        {MENU_SOON_ITEMS.map((item) => (
          <SoonItem key={item.id} item={item} variant="row" />
        ))}
        <div className={styles.divider} />
        <MenuSignOut />
        <p className={styles.note}>Job Tracker · swipe right to close</p>
      </div>
    </SideSheet>
  );
}
