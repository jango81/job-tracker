import { useRef } from 'react';
import { Button, Dialog, VisuallyHidden } from '@/shared/ui';
import styles from './DeleteApplicationDialog.module.css';

export interface DeleteApplicationDialogProps {
  open: boolean;
  /** Names the application in the text: "{role} at {company} will be deleted ...". */
  role: string;
  company: string;
  /** The delete runs or has succeeded: the button is busy. Closing is decided by the caller (see `onClose`). */
  locked: boolean;
  /** The message of the last failed delete; the dialog stays open with it. */
  failure: string | null;
  /** Every close request (Escape, a click outside, the close button, Cancel). The caller decides whether it closes. */
  onClose: () => void;
  onConfirm: () => void;
  /** Where the focus goes when the dialog closes or goes away. */
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * The confirmation before a delete. It opens on Cancel, which is the safe choice. While the delete
 * is pending or done, it cannot be closed; a failure keeps it open with the message, and Delete can
 * be pressed again.
 */
export function DeleteApplicationDialog({
  open,
  role,
  company,
  locked,
  failure,
  onClose,
  onConfirm,
  onCloseAutoFocus,
}: DeleteApplicationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog
      title="Delete this application?"
      description={`${role} at ${company} will be deleted with its notes, contacts and status history. You cannot undo this.`}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      initialFocusRef={cancelRef}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <div className={styles.actions}>
          {/* Mounted with the dialog and only its text changes: a live region added with its text is often missed. */}
          <VisuallyHidden role="status">
            {locked ? 'Deleting…' : ''}
          </VisuallyHidden>
          <Button
            ref={cancelRef}
            variant="secondary"
            className={styles.cancel}
            // Focusable, and it says why it does nothing: Cancel is not a button that can be left out of reach.
            aria-disabled={locked || undefined}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button variant="danger" loading={locked} onClick={onConfirm}>
            Delete
          </Button>
        </div>
      }
    >
      {/* No body unless there is an alert: an empty body would still leave its padding. */}
      {failure ? (
        <p role="alert" className={styles.alert}>
          {failure}
        </p>
      ) : undefined}
    </Dialog>
  );
}
