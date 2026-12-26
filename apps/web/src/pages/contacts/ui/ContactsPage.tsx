import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useContacts, type ContactListItem } from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import {
  countApplications,
  describeSubtitle,
  pickSelectedContact,
  sortContacts,
} from '../model/contact-list';
import { ContactDetail } from './ContactDetail';
import { ContactsEmpty } from './ContactsEmpty';
import { ContactsLoadError } from './ContactsLoadError';
import { ContactsTable } from './ContactsTable';
import styles from './ContactsPage.module.css';

/**
 * The contacts of the signed-in user across applications: a table, and a detail panel beside it
 * (below it on narrow screens). The selected contact is in the URL (`?contact=<id>`), so a link opens
 * it and Back undoes a selection. On desktop, with no or an unknown id, the first contact is shown
 * without changing the URL; on narrow screens nothing is shown until a contact is picked.
 *
 * Search, adding a contact and the separate narrow-screen list and detail are not here yet.
 */
export function ContactsPage() {
  const contacts = useContacts();
  const [params] = useSearchParams();
  const isDesktop = useIsDesktop();
  const data = contacts.data;
  const sorted = useMemo(
    () => (data === undefined ? undefined : sortContacts(data.items)),
    [data],
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Contacts</h1>
        {sorted !== undefined ? (
          <p className={styles.subtitle}>
            {describeSubtitle(sorted.length, countApplications(sorted))}
          </p>
        ) : null}
      </header>

      {sorted === undefined ? (
        contacts.isError ? (
          <ContactsLoadError
            retrying={contacts.isFetching}
            onRetry={() => void contacts.refetch()}
          />
        ) : (
          <p role="status" className={styles.loading}>
            Loading contacts…
          </p>
        )
      ) : sorted.length === 0 ? (
        <ContactsEmpty />
      ) : (
        <ContactsList
          sorted={sorted}
          selected={pickSelectedContact(
            sorted,
            params.get('contact'),
            isDesktop,
          )}
        />
      )}
    </div>
  );
}

interface ContactsListProps {
  sorted: readonly ContactListItem[];
  selected: ContactListItem | undefined;
}

function ContactsList({ sorted, selected }: ContactsListProps) {
  return (
    <div className={styles.layout}>
      <div className={styles.main}>
        <ContactsTable contacts={sorted} selectedId={selected?.id} />
      </div>
      {selected !== undefined ? (
        <div className={styles.side}>
          <ContactDetail contact={selected} />
        </div>
      ) : null}
    </div>
  );
}
