import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { NAV_ITEMS, NAV_SOON_ITEMS } from '../config/nav-items';
import { navCurrent } from '../model/current-nav';
import { SoonItem } from './SoonItem';
import styles from './MenuNav.module.css';

export interface MenuNavProps {
  /**
   * Optional line under a tile's label, keyed by the item id (for example a count). Nothing is
   * passed yet; the board data adds them.
   */
  details?: Readonly<Partial<Record<string, ReactNode>>>;
}

/** The page tiles of the mobile menu. Following a link closes the menu through the navigation. */
export function MenuNav({ details }: MenuNavProps) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Main" className={styles.nav}>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const current = navCurrent(item, pathname);
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={current}
            className={styles.tile}
          >
            <span className={styles.iconTile} aria-hidden="true">
              <Icon size={19} />
            </span>
            <span className={styles.text}>
              <span className={styles.title}>{item.label}</span>
              {details?.[item.id]}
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
