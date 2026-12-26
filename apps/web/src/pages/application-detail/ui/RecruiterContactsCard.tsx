import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus } from 'lucide-react';
import { CONTACT_LIMITS, type RecruiterContact } from '@/entities/application';
import { Button, VisuallyHidden } from '@/shared/ui';
import {
  ContactForm,
  type ContactFormTarget,
  type SavedContact,
} from './ContactForm';
import { ContactItem } from './ContactItem';
import { DeleteContactDialog } from './DeleteContactDialog';
import {
  useDeleteContact,
  usePendingContactDeletes,
} from '../model/use-delete-contact';
import styles from './RecruiterContactsCard.module.css';

export interface RecruiterContactsCardProps {
  /** The application the contacts belong to; a saved contact is written to it. */
  applicationId: string;
  /** The contacts of the application, in the order the API gives them. */
  contacts: readonly RecruiterContact[];
}

/**
 * Where the focus goes when a form or the delete dialog closes: the Add button, the Edit or Delete button of
 * one contact. A button that is gone is replaced by the heading.
 */
type FocusTarget =
  | { kind: 'add' }
  | { kind: 'edit'; id: string }
  | { kind: 'delete'; id: string };

/**
 * The recruiter contacts of the application: a count in the heading, one form at the top (adding a contact,
 * or editing one), then one row per contact in the API's order, or a note that none are saved. Each row has
 * Edit and Delete. While a form is open, Add and the row actions are hidden. Delete asks first; a confirmed
 * delete takes the row out at once and puts it back if it fails. A contact whose delete is pending is not
 * shown, even when the list reloads meanwhile. At the limit, Add stays focusable but does nothing.
 */
export function RecruiterContactsCard({
  applicationId,
  contacts,
}: RecruiterContactsCardProps) {
  const headingId = useId();
  const limitHintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The buttons of each row, by contact id. A button that unmounts removes its entry.
  const rowEditRefs = useRef(new Map<string, HTMLButtonElement>());
  const rowDeleteRefs = useRef(new Map<string, HTMLButtonElement>());
  // The form, with the contact it opened on. The snapshot keeps the form steady while the list reloads.
  const [form, setForm] = useState<ContactFormTarget | null>(null);
  // The contact whose delete is being confirmed. The snapshot keeps the dialog steady while the list reloads.
  const [confirming, setConfirming] = useState<RecruiterContact | null>(null);
  // Set when a confirmed delete was sent for the open dialog, so a second confirm in the same task sends nothing.
  const deleteSent = useRef(false);
  const [announcement, setAnnouncement] = useState('');
  const { remove } = useDeleteContact(applicationId);
  const pendingDeletes = usePendingContactDeletes(applicationId);
  const shown = contacts.filter((contact) => !pendingDeletes.has(contact.id));
  const atLimit = shown.length >= CONTACT_LIMITS.maxPerApplication;

  function announce(text: string) {
    // The text is cleared first, so the same text is announced again.
    flushSync(() => setAnnouncement(''));
    setAnnouncement(text);
  }

  function focusTo(target: FocusTarget) {
    if (target.kind === 'add') {
      addRef.current?.focus();
      return;
    }
    const button =
      target.kind === 'edit'
        ? rowEditRefs.current.get(target.id)
        : rowDeleteRefs.current.get(target.id);
    (button ?? headingRef.current)?.focus();
  }

  // The form and the buttons trade places in one commit, so the button is back before the focus moves.
  function closeForm(focus: FocusTarget | null) {
    flushSync(() => setForm(null));
    if (focus !== null) focusTo(focus);
  }

  /** The place the focus returns to when the form closed on `target`. */
  function focusFor(target: ContactFormTarget): FocusTarget {
    return target.kind === 'add'
      ? { kind: 'add' }
      : { kind: 'edit', id: target.contact.id };
  }

  function openAdd() {
    if (atLimit || form !== null || confirming !== null) return;
    setForm({ kind: 'add' });
  }

  function openEdit(contact: RecruiterContact) {
    if (form !== null || confirming !== null) return;
    setForm({ kind: 'edit', contact });
  }

  function openDelete(contact: RecruiterContact) {
    if (form !== null || confirming !== null) return;
    deleteSent.current = false;
    setConfirming(contact);
  }

  // The dialog closes and the focus moves in the same task. Radix would send the focus to the trigger,
  // so the close hands it over here.
  function closeDialog(focus: FocusTarget) {
    flushSync(() => setConfirming(null));
    focusTo(focus);
  }

  function confirmDelete(contact: RecruiterContact) {
    if (deleteSent.current) return;
    deleteSent.current = true;
    closeDialog({ kind: 'add' });
    announce(`Deleted ${contact.name}.`);
    remove(contact);
  }

  function onSaved({ kind, contact }: SavedContact, restoreFocus: boolean) {
    closeForm(restoreFocus && form !== null ? focusFor(form) : null);
    announce(
      kind === 'add' ? `Added ${contact.name}.` : `Saved ${contact.name}.`,
    );
  }

  function setRowRef(
    refs: { current: Map<string, HTMLButtonElement> },
    id: string,
    element: HTMLButtonElement | null,
  ) {
    if (element === null) {
      refs.current.delete(id);
    } else {
      refs.current.set(id, element);
    }
  }

  // The row actions are hidden while a form is open. The delete dialog is modal, so the rows behind it stay
  // where they are.
  const rowActionsShown = form === null;

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className={styles.heading}
        >
          Recruiter contacts · {shown.length}
        </h2>
        {form === null ? (
          <Button
            ref={addRef}
            variant="secondary"
            className={styles.add}
            aria-label="Add contact"
            aria-disabled={atLimit || undefined}
            aria-describedby={atLimit ? limitHintId : undefined}
            onClick={openAdd}
          >
            <Plus size={16} aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {atLimit ? (
        <p id={limitHintId} className={styles.hint}>
          Limit of {CONTACT_LIMITS.maxPerApplication} contacts reached.
        </p>
      ) : null}

      {form !== null ? (
        <ContactForm
          applicationId={applicationId}
          target={form}
          onClose={(restoreFocus) =>
            closeForm(restoreFocus ? focusFor(form) : null)
          }
          onSaved={onSaved}
        />
      ) : null}

      {confirming !== null ? (
        <DeleteContactDialog
          name={confirming.name}
          onClose={() => closeDialog({ kind: 'delete', id: confirming.id })}
          onConfirm={() => confirmDelete(confirming)}
          onCloseAutoFocus={(event) => {
            // The focus is put by `closeDialog` and `confirmDelete`; Radix must not send it to the body.
            event.preventDefault();
          }}
        />
      ) : null}

      {shown.length === 0 ? (
        <p className={styles.empty}>No contacts yet.</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((contact) => (
            <ContactItem
              key={contact.id}
              contact={contact}
              onEdit={rowActionsShown ? () => openEdit(contact) : undefined}
              editRef={(element) => setRowRef(rowEditRefs, contact.id, element)}
              onDelete={rowActionsShown ? () => openDelete(contact) : undefined}
              deleteRef={(element) =>
                setRowRef(rowDeleteRefs, contact.id, element)
              }
            />
          ))}
        </ul>
      )}

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>
    </section>
  );
}
