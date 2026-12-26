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
import styles from './RecruiterContactsCard.module.css';

export interface RecruiterContactsCardProps {
  /** The application the contacts belong to; a saved contact is written to it. */
  applicationId: string;
  /** The contacts of the application, in the order the API gives them. */
  contacts: readonly RecruiterContact[];
}

/** Where the focus goes when a form closes: the Add button, or the Edit button of one contact. */
type FocusTarget = { kind: 'add' } | { kind: 'row'; id: string };

/**
 * The recruiter contacts of the application: a count in the heading, one form at the top (adding a
 * contact, or editing one), then one row per contact in the API's order, or a note that none are saved.
 * While a form is open, Add and every row's Edit button are hidden. At the limit, Add stays focusable but
 * does nothing, with the reason shown next to it. The polite region announces a saved contact. When the
 * form closes, the focus goes back to where it was opened from, unless the user moved it elsewhere; if
 * that contact is gone, the focus goes to the heading.
 */
export function RecruiterContactsCard({
  applicationId,
  contacts,
}: RecruiterContactsCardProps) {
  const headingId = useId();
  const limitHintId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The Edit button of each row, by contact id. A button that unmounts removes its entry.
  const rowEditRefs = useRef(new Map<string, HTMLButtonElement>());
  // The form, with the contact it opened on. The snapshot keeps the form steady while the list reloads.
  const [form, setForm] = useState<ContactFormTarget | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const atLimit = contacts.length >= CONTACT_LIMITS.maxPerApplication;

  function announce(text: string) {
    // The text is cleared first, so the same text is announced again.
    flushSync(() => setAnnouncement(''));
    setAnnouncement(text);
  }

  // The form and the buttons trade places in one commit, so the button is back before the focus moves.
  function closeForm(focus: FocusTarget | null) {
    flushSync(() => setForm(null));
    if (focus === null) return;
    if (focus.kind === 'add') {
      addRef.current?.focus();
      return;
    }
    // A row that is gone has no Edit button: the focus goes to the heading, and is not brought back.
    (rowEditRefs.current.get(focus.id) ?? headingRef.current)?.focus();
  }

  /** The place the focus returns to when the form closed on `target`. */
  function focusFor(target: ContactFormTarget): FocusTarget {
    return target.kind === 'add'
      ? { kind: 'add' }
      : { kind: 'row', id: target.contact.id };
  }

  function openAdd() {
    if (atLimit || form !== null) return;
    setForm({ kind: 'add' });
  }

  function openEdit(contact: RecruiterContact) {
    if (form !== null) return;
    setForm({ kind: 'edit', contact });
  }

  function onSaved({ kind, contact }: SavedContact, restoreFocus: boolean) {
    closeForm(restoreFocus && form !== null ? focusFor(form) : null);
    announce(
      kind === 'add' ? `Added ${contact.name}.` : `Saved ${contact.name}.`,
    );
  }

  function setRowEditRef(id: string, element: HTMLButtonElement | null) {
    if (element === null) {
      rowEditRefs.current.delete(id);
    } else {
      rowEditRefs.current.set(id, element);
    }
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
          Recruiter contacts · {contacts.length}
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

      {contacts.length === 0 ? (
        <p className={styles.empty}>No contacts yet.</p>
      ) : (
        <ul className={styles.list}>
          {contacts.map((contact) => (
            <ContactItem
              key={contact.id}
              contact={contact}
              onEdit={form === null ? () => openEdit(contact) : undefined}
              editRef={(element) => setRowEditRef(contact.id, element)}
            />
          ))}
        </ul>
      )}

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>
    </section>
  );
}
