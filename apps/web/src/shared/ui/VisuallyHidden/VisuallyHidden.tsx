import type { ComponentProps } from 'react';
import styles from './VisuallyHidden.module.css';

export type VisuallyHiddenProps = ComponentProps<'span'>;

/**
 * Text that only screen readers read. Pass `aria-live` to announce its changes.
 */
export function VisuallyHidden(props: VisuallyHiddenProps) {
  return <span {...props} className={styles.visuallyHidden} />;
}
