import type { ApplicationStatus } from '../config/application-status';
import styles from './StageDot.module.css';

export interface StageDotProps {
  status: ApplicationStatus;
  /** A hollow dot (a ring) marks an entry that is not the current stage. Filled is the default. */
  hollow?: boolean;
}

/**
 * The colored dot of a stage. Decorative: the stage name next to it carries the meaning, so the
 * filled and hollow forms need a text cue too (such as a "Current" tag) wherever they are used.
 */
export function StageDot({ status, hollow = false }: StageDotProps) {
  return (
    <span
      className={styles.dot}
      data-status={status}
      data-hollow={hollow || undefined}
      aria-hidden="true"
    />
  );
}
