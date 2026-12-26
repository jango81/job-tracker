import { useRef } from 'react';
import { Button, Dialog } from '@/shared/ui';
import styles from './DeleteContactDialog.module.css';

export interface DeleteContactDialogProps {
  /** Names the contact in the text. */
  name: string;
  /** Every close request (Escape, a click outside, the close button, Cancel). */
  onClose: () => void;
  onConfirm: () => void;
  /** Where the focus goes when the dialog closes; the card decides. */
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * The confirmation before a contact is deleted. It is a separate dialog from the application's delete:
 * its text and its action are about one contact, and the list changes at once when Delete is pressed.
 */
export function DeleteContactDialog({
  name,
  onClose,
  onConfirm,
  onCloseAutoFocus,
}: DeleteContactDialogProps) {
  // The focus starts on Cancel: a stray Enter must not delete the contact.
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog
      title="Delete this contact?"
      description={`${name} will be removed from this application. You cannot undo this.`}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      initialFocusRef={cancelRef}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <div className={styles.actions}>
          <Button
            ref={cancelRef}
            variant="secondary"
            className={styles.button}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            className={styles.button}
            onClick={onConfirm}
          >
            Delete
          </Button>
        </div>
      }
    />
  );
}
