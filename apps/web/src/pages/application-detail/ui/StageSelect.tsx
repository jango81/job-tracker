import {
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  type ApplicationStatus,
  isApplicationStatus,
  STAGE_OPTIONS,
} from '@/entities/application';
import { Select, VisuallyHidden } from '@/shared/ui';
import { useHasCoarsePointer, useIsDesktop } from '@/shared/lib';
import { NativeStageSelect } from './NativeStageSelect';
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
 * The stage of the application as a select. On touch phones (narrower than the desktop breakpoint, with
 * a coarse pointer) it is the browser's native select: a closed native select sends each arrow key as a
 * change, and every change here is a saved move with a history entry, so a mouse on a narrow window keeps
 * the Radix list. Only the control changes: the wrapper and the live region stay mounted, so the
 * announcement and the clear-before-choice survive a swap. The word "Stage" is a decorative prefix, so the
 * control is named "Stage" and its value is read once. A press on the control clears the last
 * announcement, so the same change is announced again. When a swap happens while the focus is on the
 * control, the focus moves to the new control, and only when it had fallen to the page body.
 */
export function StageSelect({
  status,
  announcement,
  onChoose,
  onOpen,
}: StageSelectProps) {
  const isDesktop = useIsDesktop();
  const hasCoarsePointer = useHasCoarsePointer();
  const native = !isDesktop && hasCoarsePointer;

  const radixRef = useRef<HTMLButtonElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);
  // Whether the focus is on the control (or was, when the control left the page).
  const focusOnControl = useRef(false);

  useLayoutEffect(() => {
    const control = native ? nativeRef.current : radixRef.current;
    const active = document.activeElement;
    if (!focusOnControl.current || control === null) return;
    // Only when the focus fell to the page: focus that is on another element is left alone.
    if (active === null || active === document.body) {
      control.focus();
    }
  }, [native]);

  // Capture phase: the clear runs before the control handles the key, so a choice made by typeahead
  // (a letter on the closed select) sets the announcement after the clear. Only a press on the control
  // itself counts: the Radix options are portalled, and their presses are choices.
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

  // The focus is on the control until a blur that is a real move: to an element outside the wrapper, or to
  // nothing while the control is still in the page. A swap removes the control that had the focus. In Chromium
  // that removal can send a blur while the control is still connected; the flag survives it because React does
  // not dispatch that blur: React ignores events of the control it is unmounting. So this must stay a React
  // handler (onBlur). A native blur listener on the control would see the removal and clear the flag.
  const onFocus = () => {
    focusOnControl.current = true;
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    const moved =
      next instanceof Node
        ? !event.currentTarget.contains(next)
        : event.target instanceof Node && event.target.isConnected;
    if (moved) focusOnControl.current = false;
  };

  return (
    <div
      className={styles.stage}
      onPointerDownCapture={onTrigger}
      onKeyDownCapture={onTrigger}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {native ? (
        <NativeStageSelect
          ref={nativeRef}
          status={status}
          onChoose={onChoose}
        />
      ) : (
        <Select
          ref={radixRef}
          aria-label="Stage"
          prefix="Stage"
          options={STAGE_OPTIONS}
          value={status}
          onValueChange={(value) => {
            if (isApplicationStatus(value)) onChoose(value);
          }}
        />
      )}
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
    </div>
  );
}
