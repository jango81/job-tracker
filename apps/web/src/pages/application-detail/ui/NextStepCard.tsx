import { useId, useRef, useState } from 'react';
import {
  getApplicationNextStepChip,
  type ApplicationStatus,
} from '@/entities/application';
import { formatNextStepDateLine, formatNextStepTile } from '@/shared/lib';
import { Button, DateChip, VisuallyHidden } from '@/shared/ui';
import { focusMainContent } from '@/widgets/app-shell';
import type { NextStepPatch } from '../model/use-save-next-step';
import { NextStepDialog, type NextStepDialogMode } from './NextStepDialog';
import styles from './NextStepCard.module.css';

export interface NextStepCardProps {
  /** The next step date as the API sends it (an ISO string), or null. */
  nextStepAt: string | null;
  /** The next step label, or null. */
  nextStepLabel: string | null;
  status: ApplicationStatus;
  company: string;
  /** The reference day of the chip and the year rule: the time of the last load or write. */
  now: Date;
  /** The text of the polite live region. */
  announcement: string;
  onMarkDone: () => void;
  /** Saves a reschedule, a date or an added next step; the text is the announcement. */
  onSave: (patch: NextStepPatch, announcement: string) => void;
}

/** What the open button says, by what the card holds. */
const OPEN_LABELS: Record<NextStepDialogMode, string> = {
  add: 'Add next step',
  'set-date': 'Set date',
  reschedule: 'Reschedule',
};

/**
 * The next step of the application: the calendar tile, the label, the date line, the chip and the
 * actions. The open button opens the dialog that adds or changes the next step; its text follows the
 * card, so the button stays the same element through saves and rollbacks. Mark done is there while
 * there is a label or a date to clear.
 */
export function NextStepCard({
  nextStepAt,
  nextStepLabel,
  status,
  company,
  now,
  announcement,
  onMarkDone,
  onSave,
}: NextStepCardProps) {
  const headingId = useId();
  const openRef = useRef<HTMLButtonElement>(null);
  // The dialog's mode is taken when it opens, so a change of the card under it does not switch it.
  const [dialogMode, setDialogMode] = useState<NextStepDialogMode | null>(null);

  const date = nextStepAt === null ? null : new Date(nextStepAt);
  const label = nextStepLabel ?? '';
  const hasDate = date !== null;
  const hasLabel = label !== '';
  const hasNextStep = hasDate || hasLabel;
  const chip =
    date === null ? null : getApplicationNextStepChip(status, date, now);
  const tile = date === null ? null : formatNextStepTile(date);
  const openMode: NextStepDialogMode = hasDate
    ? 'reschedule'
    : hasLabel
      ? 'set-date'
      : 'add';

  function markDone() {
    // The focus moves to the open button first: Mark done leaves, and the open button stays.
    openRef.current?.focus();
    onMarkDone();
  }

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          Next step
        </h2>
        {chip === null ? null : (
          <span className={styles.chipSlot}>
            <DateChip tone={chip.tone} label={chip.label} />
          </span>
        )}
      </div>

      <div className={styles.body}>
        {date !== null && tile !== null && chip !== null ? (
          <div className={styles.tile} data-tone={chip.tone} aria-hidden="true">
            <span className={styles.tileMonth}>{tile.month}</span>
            <span className={styles.tileDay}>{tile.day}</span>
          </div>
        ) : null}

        <div className={styles.text}>
          {hasNextStep ? (
            <>
              {hasLabel ? <p className={styles.label}>{label}</p> : null}
              <p className={styles.date}>
                {date === null
                  ? 'No date set'
                  : formatNextStepDateLine(date, now)}
              </p>
            </>
          ) : (
            <p className={styles.empty}>No next step</p>
          )}
        </div>

        <div className={styles.actions}>
          <Button
            ref={openRef}
            variant={hasNextStep ? 'secondary' : 'primary'}
            className={styles.open}
            aria-haspopup="dialog"
            onClick={() => setDialogMode(openMode)}
          >
            {OPEN_LABELS[openMode]}
          </Button>
          {hasNextStep ? (
            <Button
              variant="primary"
              className={styles.action}
              onClick={markDone}
            >
              Mark done
            </Button>
          ) : null}
        </div>
      </div>

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>

      {dialogMode === null ? null : (
        <NextStepDialog
          mode={dialogMode}
          company={company}
          current={{ nextStepAt, nextStepLabel }}
          onClose={() => setDialogMode(null)}
          onSave={onSave}
          onCloseAutoFocus={(event) => {
            // The focus goes to the open button whatever closed the dialog. When the card is gone (the
            // application turned not found), the focus goes to the page content, not to the body.
            event.preventDefault();
            const open = openRef.current;
            if (open === null || !open.isConnected) {
              focusMainContent();
              return;
            }
            open.focus();
          }}
        />
      )}
    </section>
  );
}
