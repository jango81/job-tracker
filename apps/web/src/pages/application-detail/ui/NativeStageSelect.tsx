import type { Ref } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  type ApplicationStatus,
  isApplicationStatus,
  STAGE_OPTIONS,
  StageDot,
} from '@/entities/application';
import styles from './NativeStageSelect.module.css';

export interface NativeStageSelectProps {
  status: ApplicationStatus;
  onChoose: (status: ApplicationStatus) => void;
  /** Lets the parent move the focus here when the layout swaps the control. */
  ref?: Ref<HTMLSelectElement>;
}

/**
 * The stage select of touch phones: the browser's own picker, which opens with a tap and works with
 * the platform's wheel. The select covers the whole row, so a tap anywhere opens it; the stage dot,
 * the word "Stage" and the chevron are drawn over it and ignore the pointer. Only the select is named,
 * so the value is read once.
 */
export function NativeStageSelect({
  status,
  onChoose,
  ref,
}: NativeStageSelectProps) {
  return (
    <div className={styles.field}>
      <span className={styles.prefix} aria-hidden="true">
        Stage
        <StageDot status={status} />
      </span>
      <select
        ref={ref}
        className={styles.select}
        aria-label="Stage"
        value={status}
        onChange={(event) => {
          if (isApplicationStatus(event.target.value)) {
            onChoose(event.target.value);
          }
        }}
      >
        {STAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className={styles.chevron} size={18} aria-hidden="true" />
    </div>
  );
}
