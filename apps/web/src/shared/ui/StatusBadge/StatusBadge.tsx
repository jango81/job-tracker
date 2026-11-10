import styles from './StatusBadge.module.css';

export type StatusBadgeStage =
  'wishlist' | 'applied' | 'screening' | 'interview' | 'offer' | 'rejected';

export type StatusBadgeProps = {
  label: string;
  stage: StatusBadgeStage;
};

/** A stage name with a colored dot. The text carries the meaning, the dot is decorative. */
export function StatusBadge({ label, stage }: StatusBadgeProps) {
  return (
    <span className={styles.badge}>
      <span className={styles.dot} data-stage={stage} aria-hidden="true" />
      {label}
    </span>
  );
}
