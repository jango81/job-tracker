import { Link, useLocation } from 'react-router';
import { NAV_ITEMS, NAV_SOON_ITEMS } from '../config/nav-items';
import { navCurrent } from '../model/current-nav';
import { SoonItem } from './SoonItem';
import styles from './SidebarNav.module.css';

/** The main navigation of the desktop sidebar. */
export function SidebarNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Main" className={styles.nav}>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={navCurrent(item, pathname)}
            className={styles.link}
          >
            <Icon size={18} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
      {NAV_SOON_ITEMS.map((item) => (
        <SoonItem key={item.id} item={item} variant="sidebar" />
      ))}
    </nav>
  );
}
