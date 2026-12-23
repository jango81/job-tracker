import type { PointerEvent, KeyboardEvent } from 'react';
import {
  type ApplicationStatus,
  isApplicationStatus,
  STAGE_OPTIONS,
} from '@/entities/application';
import { Select, VisuallyHidden } from '@/shared/ui';
import styles from './StageSelect.module.css';

export interface StageSelectProps {
  status: ApplicationStatus;
  /** The text of the last stage change, for the live region. */
  announcement: string;
  onChoose: (status: ApplicationStatus) => void;
  /** Called when the select is pressed or a key is pressed on it, before a choice is made. */
  onOpen: () => void;
}

/**
 * The stage of the application as a select. The word "Stage" is a decorative prefix, so the select
 * is named "Stage" and its value is read once. The live region announces a stage change, and a press
 * on the select clears the last announcement, so the same change is announced again.
 */
export function StageSelect({
  status,
  announcement,
  onChoose,
  onOpen,
}: StageSelectProps) {
  // Capture phase: the clear runs before the trigger handles the key, so a choice made by typeahead
  // (a letter on the closed select) sets the announcement after the clear. Only a press on the trigger
  // itself counts: the options are portalled, and their presses are choices.
  const onTrigger = (
    event: PointerEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>,
  ) => {
    if (
      event.target instanceof Node &&
      event.currentTarget.contains(event.target)
    ) {
      onOpen();
    }
  };

  return (
    <div
      className={styles.stage}
      onPointerDownCapture={onTrigger}
      onKeyDownCapture={onTrigger}
    >
      <Select
        aria-label="Stage"
        prefix="Stage"
        options={STAGE_OPTIONS}
        value={status}
        onValueChange={(value) => {
          if (isApplicationStatus(value)) onChoose(value);
        }}
      />
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
    </div>
  );
}
