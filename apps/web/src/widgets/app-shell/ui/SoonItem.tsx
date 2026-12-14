import type { SoonItem as SoonItemConfig } from '../config/nav-items';
import styles from './SoonItem.module.css';

export interface SoonItemProps {
  item: SoonItemConfig;
  /** Where it sits: the sidebar, the page tiles of the mobile menu, or the rows at its end. */
  variant: 'sidebar' | 'tile' | 'row';
}

/**
 * A page that is not built yet. It is not a link: it has no `href` and cannot take focus, so it
 * is announced as a disabled link, with a visible "Soon" badge.
 */
export function SoonItem({ item, variant }: SoonItemProps) {
  const Icon = item.icon;
  return (
    <a role="link" aria-disabled="true" className={styles[variant]}>
      <span className={styles.icon} aria-hidden="true">
        <Icon size={variant === 'sidebar' ? 18 : 19} />
      </span>
      <span className={styles.label}>{item.label}</span>
      <span className={styles.badge}>Soon</span>
    </a>
  );
}
