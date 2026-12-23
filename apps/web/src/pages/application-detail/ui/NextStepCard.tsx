import { useId, useRef } from 'react';
import {
  getApplicationNextStepChip,
  type ApplicationStatus,
} from '@/entities/application';
import { formatNextStepDateLine, formatNextStepTile } from '@/shared/lib';
import { Button, DateChip, VisuallyHidden } from '@/shared/ui';
import styles from './NextStepCard.module.css';

export interface NextStepCardProps {
  /** The next step date as the API sends it (an ISO string), or null. */
  nextStepAt: string | null;
  /** The next step label, or null. */
  nextStepLabel: string | null;
  status: ApplicationStatus;
  /** The reference day of the chip and the year rule: the time of the last load or write. */
  now: Date;
  /** The text of the polite live region. */
  announcement: string;
  onMarkDone: () => void;
}

/**
 * The next step of the application: the calendar tile, the label, the date line and the chip. With
 * no next step it says so. A label without a date shows "No date set" and no chip. The calendar tile
 * is decorative; the date line carries the same date for screen readers.
 */
export function NextStepCard({
  nextStepAt,
  nextStepLabel,
  status,
  now,
  announcement,
  onMarkDone,
}: NextStepCardProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const date = nextStepAt === null ? null : new Date(nextStepAt);
  const label = nextStepLabel ?? '';
  const chip =
    date === null ? null : getApplicationNextStepChip(status, date, now);
  const tile = date === null ? null : formatNextStepTile(date);
  const hasNextStep = date !== null || label !== '';

  function markDone() {
    // The button leaves with the save, so the focus moves to the heading before it is removed.
    headingRef.current?.focus();
    onMarkDone();
  }

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className={styles.heading}
        >
          Next step
        </h2>
        {chip === null ? null : (
          <span className={styles.chipSlot}>
            <DateChip tone={chip.tone} label={chip.label} />
          </span>
        )}
      </div>

      {hasNextStep ? (
        <div className={styles.body}>
          {date !== null && tile !== null && chip !== null ? (
            <div
              className={styles.tile}
              data-tone={chip.tone}
              aria-hidden="true"
            >
              <span className={styles.tileMonth}>{tile.month}</span>
              <span className={styles.tileDay}>{tile.day}</span>
            </div>
          ) : null}
          <div className={styles.text}>
            {label === '' ? null : <p className={styles.label}>{label}</p>}
            <p className={styles.date}>
              {date === null
                ? 'No date set'
                : formatNextStepDateLine(date, now)}
            </p>
          </div>
          <div className={styles.actions}>
            <Button
              variant="primary"
              className={styles.action}
              onClick={markDone}
            >
              Mark done
            </Button>
          </div>
        </div>
      ) : (
        <p className={styles.empty}>No next step</p>
      )}

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>
    </section>
  );
}
