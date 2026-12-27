import { useId } from 'react';
import { ButtonLink } from '@/shared/ui';
import styles from './ContactsStates.module.css';

/** The start panel of the contacts page when no application has a contact yet. */
export function ContactsEmpty() {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <h2 id={titleId} className={styles.title}>
        No contacts yet
      </h2>
      <p className={styles.text}>
        Contacts you add to an application appear here.
      </p>
      <ButtonLink to="/" variant="secondary">
        Go to board
      </ButtonLink>
    </section>
  );
}
