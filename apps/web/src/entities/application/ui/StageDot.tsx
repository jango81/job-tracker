import type { ApplicationStatus } from '../config/application-status';
import styles from './StageDot.module.css';

export interface StageDotProps {
  status: ApplicationStatus;
}

/** The colored dot of a stage. Decorative: the stage name next to it carries the meaning. */
export function StageDot({ status }: StageDotProps) {
  return (
    <span className={styles.dot} data-status={status} aria-hidden="true" />
  );
}
