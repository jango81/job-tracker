import { useRef } from 'react';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from '@/entities/application';
import { Dialog, type DialogPlacement } from '@/shared/ui';
import { StageDot } from './StageDot';
import styles from './StagePicker.module.css';

export interface StagePickerProps {
  /** The card the picker is for, or `null` while it is closed. */
  card: { company: string; status: ApplicationStatus } | null;
  /** A bottom sheet on mobile, a centered dialog on desktop. */
  placement: DialogPlacement;
  /** Called when the picker closes without a choice: Escape, the close button or a click outside. */
  onClose: () => void;
  /** Called with the chosen stage. The stage the card is in cannot be chosen. */
  onChoose: (status: ApplicationStatus) => void;
  /** Lets the board decide where the focus goes when the picker closes. */
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * The `Move` picker: the six stages, and the card goes to the end of the one that is chosen. The
 * stage the card is in is marked as current and does nothing. Focus starts on the first stage that
 * can be chosen.
 */
export function StagePicker({
  card,
  placement,
  onClose,
  onChoose,
  onCloseAutoFocus,
}: StagePickerProps) {
  const firstChoiceRef = useRef<HTMLButtonElement>(null);
  const currentStatus = card?.status ?? null;
  const firstChoice = APPLICATION_STATUSES.find(
    (status) => status !== currentStatus,
  );

  return (
    <Dialog
      title={card === null ? '' : `Move ${card.company}`}
      description="Choose a stage. The card goes to the end of it."
      open={card !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      placement={placement}
      initialFocusRef={firstChoiceRef}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {card === null ? null : (
        <ul className={styles.list}>
          {APPLICATION_STATUSES.map((status) => {
            const current = status === currentStatus;
            return (
              <li key={status}>
                <button
                  type="button"
                  className={styles.row}
                  // aria-disabled, not disabled: the row stays focusable and announces why it does nothing.
                  aria-disabled={current || undefined}
                  ref={status === firstChoice ? firstChoiceRef : undefined}
                  onClick={() => {
                    if (!current) onChoose(status);
                  }}
                >
                  <StageDot status={status} />
                  <span className={styles.name}>
                    {APPLICATION_STATUS_LABELS[status]}
                  </span>
                  {current ? (
                    <span className={styles.current}>Current</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
