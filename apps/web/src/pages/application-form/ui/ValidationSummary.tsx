import { CircleAlert } from 'lucide-react';
import styles from './ValidationSummary.module.css';

export interface ValidationSummaryProps {
  /** How many fields have an error. The summary is shown only while it is above zero. */
  count: number;
}

/**
 * Lists how many fields need attention, at the top of the form. It has no `role="alert"` and no live
 * region on purpose: each field announces its own message through `FormField`, and a live summary
 * would repeat them every time the count changes.
 */
export function ValidationSummary({ count }: ValidationSummaryProps) {
  const title =
    count === 1 ? '1 field needs attention' : `${count} fields need attention`;

  return (
    <div className={styles.summary}>
      <CircleAlert className={styles.icon} size={18} aria-hidden="true" />
      <div className={styles.body}>
        <strong className={styles.title}>{title}</strong>
        <span className={styles.text}>
          Fix the highlighted fields, then save again.
        </span>
      </div>
    </div>
  );
}
