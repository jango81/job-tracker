import styles from './StatusBadge.module.css';

export type StatusBadgeTone =
  'neutral' | 'teal' | 'blue' | 'violet' | 'green' | 'muted';

export type StatusBadgeProps = {
  label: string;
  tone: StatusBadgeTone;
};

/** A label with a colored dot. The text carries the meaning, the dot is decorative. */
export function StatusBadge({ label, tone }: StatusBadgeProps) {
  return (
    <span className={styles.badge}>
      <span className={styles.dot} data-tone={tone} aria-hidden="true" />
      {label}
    </span>
  );
}
