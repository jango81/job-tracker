import { useId } from 'react';
import type { RecruiterContact } from '@/entities/application';
import { ContactItem } from './ContactItem';
import styles from './RecruiterContactsCard.module.css';

export interface RecruiterContactsCardProps {
  /** The contacts of the application, in the order the API gives them. */
  contacts: readonly RecruiterContact[];
}

/**
 * The recruiter contacts of the application: a count in the heading, then one row per contact in the
 * API's order, or a note that none are saved. Read-only; adding, editing and deleting come later.
 */
export function RecruiterContactsCard({
  contacts,
}: RecruiterContactsCardProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId} className={styles.heading}>
        Recruiter contacts · {contacts.length}
      </h2>

      {contacts.length === 0 ? (
        <p className={styles.empty}>No contacts yet.</p>
      ) : (
        <ul className={styles.list}>
          {contacts.map((contact) => (
            <ContactItem key={contact.id} contact={contact} />
          ))}
        </ul>
      )}
    </section>
  );
}
