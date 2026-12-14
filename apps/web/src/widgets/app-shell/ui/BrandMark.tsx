import { Kanban } from 'lucide-react';
import styles from './BrandMark.module.css';

export interface BrandMarkProps {
  /** Small tile (top bar) or the default size (sidebar). */
  size?: 'sm' | 'md';
}

/** The app logo: an accent tile with the board icon. Decorative; the name sits next to it. */
export function BrandMark({ size = 'md' }: BrandMarkProps) {
  return (
    <span className={styles.mark} data-size={size} aria-hidden="true">
      <Kanban size={size === 'sm' ? 16 : 18} />
    </span>
  );
}
