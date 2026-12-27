import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import {
  matchesContactQuery,
  sortContacts,
  useContacts,
  type ContactListItem,
} from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import {
  countApplications,
  describeSubtitle,
  pickSelectedContact,
} from '../model/contact-list';
import { LIST_ORIGIN_STATE } from '../model/contact-return';
import { describeContactResult } from '../model/contact-search';
import { useContactSearch } from '../model/use-contact-search';
import { AddContactDialog } from './AddContactDialog';
import { BackToContacts } from './BackToContacts';
import { ContactDetail } from './ContactDetail';
import { ContactSearch } from './ContactSearch';
import { ContactsEmpty } from './ContactsEmpty';
import { ContactsLoadError } from './ContactsLoadError';
import { ContactsNoMatch } from './ContactsNoMatch';
import { ContactsTable } from './ContactsTable';
import styles from './ContactsPage.module.css';

/**
 * The contacts of the signed-in user across applications: a table, and a detail panel beside it. The
 * selected contact is in the URL (`?contact=<id>`), so a link opens it and Back undoes a selection.
 * The search text is in the URL too (`?q=`), and it narrows the rows by name, company and email; the
 * subtitle keeps counting the whole list. On desktop, with no or a contact that is not shown, the
 * first shown contact is displayed without changing the URL; with no row at all there is no detail.
 *
 * Below 768px the list and the detail are two screens: a contact named in the URL replaces the list
 * (an unknown one shows the list), and the back control returns to it with the search kept.
 */
export function ContactsPage() {
  const contacts = useContacts();
  const [params] = useSearchParams();
  const isDesktop = useIsDesktop();
  const search = useContactSearch({ keepSelection: isDesktop });
  const searchInputRef = useRef<HTMLInputElement>(null);
  /** The contact whose detail was last open on a narrow screen; the list focuses its row on return. */
  const lastDetailId = useRef<string | null>(null);
  const data = contacts.data;
  const sorted = useMemo(
    () => (data === undefined ? undefined : sortContacts(data.items)),
    [data],
  );
  const shown = useMemo(
    () =>
      sorted === undefined
        ? undefined
        : sorted.filter((contact) =>
            matchesContactQuery(contact, search.query),
          ),
    [sorted, search.query],
  );

  // The contact the detail shows: on narrow screens only one named in the URL, never a fallback.
  const selected =
    shown === undefined
      ? undefined
      : pickSelectedContact(shown, params.get('contact'), isDesktop);
  const selectedId = selected?.id;

  useEffect(() => {
    if (!isDesktop && selectedId !== undefined) {
      lastDetailId.current = selectedId;
    }
  }, [isDesktop, selectedId]);

  if (!isDesktop && selected !== undefined) {
    // On narrow screens the detail is a screen of its own, so the list is not rendered with it.
    return (
      <div className={styles.page}>
        <h1 className={styles.hiddenTitle}>Contacts</h1>
        <BackToContacts query={search.query} />
        <ContactDetail contact={selected} focusHeading />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1 className={styles.title}>Contacts</h1>
          {sorted !== undefined && sorted.length > 0 ? (
            <p className={styles.subtitle}>
              {describeSubtitle(sorted.length, countApplications(sorted))}
            </p>
          ) : null}
        </div>
        <AddContactDialog />
        {sorted !== undefined && sorted.length > 0 ? (
          <ContactSearch
            query={search.query}
            onChange={search.setQuery}
            inputRef={searchInputRef}
          />
        ) : null}
      </header>
      {/* Always mounted, so a change in the result is announced. Silent until there is data to count. */}
      <VisuallyHidden aria-live="polite">
        {shown === undefined
          ? ''
          : describeContactResult(shown.length, search.query)}
      </VisuallyHidden>

      {sorted === undefined || shown === undefined ? (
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
      ) : shown.length === 0 ? (
        <ContactsNoMatch
          query={search.query.trim()}
          onClear={() => {
            search.setQuery('');
            searchInputRef.current?.focus();
          }}
        />
      ) : (
        <ContactsList
          contacts={shown}
          query={search.query}
          selected={selected}
          restoreFocusRef={isDesktop ? undefined : lastDetailId}
          pickState={isDesktop ? undefined : LIST_ORIGIN_STATE}
        />
      )}
    </div>
  );
}

interface ContactsListProps {
  /** The contacts shown, in display order. */
  contacts: readonly ContactListItem[];
  query: string;
  selected: ContactListItem | undefined;
  /** Holds the row to focus when the list appears again after a narrow detail. */
  restoreFocusRef: RefObject<string | null> | undefined;
  /** The location state of a pick: set only on a narrow screen, where the list is the entry. */
  pickState: typeof LIST_ORIGIN_STATE | undefined;
}

function ContactsList({
  contacts,
  query,
  selected,
  restoreFocusRef,
  pickState,
}: ContactsListProps) {
  return (
    <div className={styles.layout}>
      <div className={styles.main}>
        <ContactsTable
          contacts={contacts}
          selectedId={selected?.id}
          query={query}
          restoreFocusRef={restoreFocusRef}
          pickState={pickState}
        />
      </div>
      {selected !== undefined ? (
        <div className={styles.side}>
          <ContactDetail contact={selected} />
        </div>
      ) : null}
    </div>
  );
}
