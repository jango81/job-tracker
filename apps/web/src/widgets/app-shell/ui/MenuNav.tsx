import { ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { Link, useLocation } from 'react-router';
import { useBoard } from '@/entities/application';
import { NAV_ITEMS, NAV_SOON_ITEMS } from '../config/nav-items';
import { menuSublabels } from '../model/menu-counts';
import { navCurrent } from '../model/current-nav';
import { SoonItem } from './SoonItem';
import styles from './MenuNav.module.css';

/**
 * The page tiles of the mobile menu. Each tile shows a sublabel from the board once it has loaded.
 * It mounts only while the menu is open, so the board is requested by the menu, not on every page.
 * Following a link closes the menu through the navigation.
 */
export function MenuNav() {
  const { pathname } = useLocation();
  const board = useBoard();
  // Cached data stays shown when a refetch fails; without data there is no sublabel.
  const sublabels = board.data ? menuSublabels(board.data) : undefined;
  const baseId = useId();

  return (
    <nav aria-label="Main" className={styles.nav}>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const current = navCurrent(item, pathname);
        const titleId = `${baseId}-${item.id}-title`;
        const sublabel = sublabels?.[item.id];
        const sublabelId = `${baseId}-${item.id}-sublabel`;
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={current}
            aria-labelledby={titleId}
            aria-describedby={sublabel === undefined ? undefined : sublabelId}
            className={styles.tile}
          >
            <span className={styles.iconTile} aria-hidden="true">
              <Icon size={19} />
            </span>
            <span className={styles.text}>
              <span id={titleId} className={styles.title}>
                {item.label}
              </span>
              {sublabel === undefined ? null : (
                <span id={sublabelId} className={styles.sublabel}>
                  {sublabel}
                </span>
              )}
            </span>
            {current === undefined ? (
              <ChevronRight
                className={styles.chevron}
                size={18}
                aria-hidden="true"
              />
            ) : null}
          </Link>
        );
      })}
      {NAV_SOON_ITEMS.map((item) => (
        <SoonItem key={item.id} item={item} variant="tile" />
      ))}
    </nav>
  );
}
