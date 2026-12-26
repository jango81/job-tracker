import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus } from 'lucide-react';
import { CONTACT_LIMITS, type RecruiterContact } from '@/entities/application';
import { Button, VisuallyHidden } from '@/shared/ui';
import { ContactForm } from './ContactForm';
import { ContactItem } from './ContactItem';
import styles from './RecruiterContactsCard.module.css';

export interface RecruiterContactsCardProps {
  /** The application the contacts belong to; a saved contact is written to it. */
  applicationId: string;
  /** The contacts of the application, in the order the API gives them. */
  contacts: readonly RecruiterContact[];
}

/**
 * The recruiter contacts of the application: a count in the heading, a form to add one at the top,
 * then one row per contact in the API's order, or a note that none are saved. Add is hidden while the
 * form is open; at the limit it stays focusable but does nothing, with the reason shown next to it.
 * The polite region announces a saved contact. Focus goes back to Add when the form closes, unless it
 * was moved elsewhere.
 */
export function RecruiterContactsCard({
  applicationId,
  contacts,
}: RecruiterContactsCardProps) {
  const headingId = useId();
  const limitHintId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const atLimit = contacts.length >= CONTACT_LIMITS.maxPerApplication;

  function announce(text: string) {
    // The text is cleared first, so the same text is announced again.
    flushSync(() => setAnnouncement(''));
    setAnnouncement(text);
  }

  // The form and the Add button trade places in one commit, so the button is back before the focus moves.
  function closeForm(focusAdd: boolean) {
    flushSync(() => setAdding(false));
    if (focusAdd) addRef.current?.focus();
  }

  function openForm() {
    if (atLimit) return;
    setAdding(true);
  }

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          Recruiter contacts · {contacts.length}
        </h2>
        {adding ? null : (
          <Button
            ref={addRef}
            variant="secondary"
            className={styles.add}
            aria-label="Add contact"
            aria-disabled={atLimit || undefined}
            aria-describedby={atLimit ? limitHintId : undefined}
            onClick={openForm}
          >
            <Plus size={16} aria-hidden="true" />
          </Button>
        )}
      </div>

      {atLimit ? (
        <p id={limitHintId} className={styles.hint}>
          Limit of {CONTACT_LIMITS.maxPerApplication} contacts reached.
        </p>
      ) : null}

      {adding ? (
        <ContactForm
          applicationId={applicationId}
          onCancel={() => closeForm(true)}
          onSaved={(contact, restoreFocus) => {
            closeForm(restoreFocus);
            announce(`Added ${contact.name}.`);
          }}
        />
      ) : null}

      {contacts.length === 0 ? (
        <p className={styles.empty}>No contacts yet.</p>
      ) : (
        <ul className={styles.list}>
          {contacts.map((contact) => (
            <ContactItem key={contact.id} contact={contact} />
          ))}
        </ul>
      )}

      <VisuallyHidden role="status">{announcement}</VisuallyHidden>
    </section>
  );
}
