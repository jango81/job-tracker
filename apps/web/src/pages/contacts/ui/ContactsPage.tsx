import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  matchesContactQuery,
  sortContacts,
  useContacts,
  type ContactListItem,
} from '@/entities/application';
import { getQueryLoadState } from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import {
  countApplications,
  describeSubtitle,
  pickSelectedContact,
} from '../model/contact-list';
import { LIST_ORIGIN_STATE } from '../model/contact-return';
import { describeContactResult } from '../model/contact-search';
import { useContactSearch } from '../model/use-contact-search';
import { useIsTwoPane } from '../model/use-is-two-pane';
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
 * subtitle keeps counting the whole list. In two-pane mode (from 1249px, `TWO_PANE_QUERY`), with no
 * contact or one that is not shown, the first shown contact is displayed without changing the URL;
 * with no row at all there is no detail.
 *
 * Below 1249px the list and the detail are two screens ("one pane"): a contact named in the URL
 * replaces the list (an unknown one shows the list), and the back control returns to it with the
 * search kept.
 *
 * A failed first load shows its error until the list arrives, with the busy Try again while a retry
 * runs; a retry that had the focus hands it to the heading when the list arrives.
 */
export function ContactsPage() {
  const contacts = useContacts();
  // Two-pane mode is its own breakpoint (1249px), not the app's desktop one (768px).
  const isTwoPane = useIsTwoPane();
  const search = useContactSearch({ keepSelection: isTwoPane });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Whether the Try again button holds the focus. It is removed when the list arrives, so the
  // heading takes the focus then; focus that moved elsewhere is left alone.
  const retryFocused = useRef(false);
  /**
   * The contact whose detail was last open in one-pane mode; the list focuses its row on return.
   */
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

  // Whether a failure has been shown. It is kept across renders, so a retry keeps the error on screen.
  // It is set during render, so no frame shows the loading text instead.
  const [failureShown, setFailureShown] = useState(false);
  const load = getQueryLoadState(
    {
      hasData: data !== undefined,
      isError: contacts.isError,
      errorUpdateCount: contacts.errorUpdateCount,
      fetchStatus: contacts.fetchStatus,
    },
    failureShown,
  );
  if (load.failureShown !== failureShown) {
    setFailureShown(load.failureShown);
  }

  useEffect(() => {
    if (data === undefined || !retryFocused.current) return;
    retryFocused.current = false;
    // Only when the focus was really lost with the button. Any other element the user moved to keeps it.
    const active = document.activeElement;
    if (active === null || active === document.body) {
      headingRef.current?.focus();
    }
  }, [data]);

  // The contact the detail shows: in one-pane mode only one named in the URL, never a fallback.
  const selected =
    shown === undefined
      ? undefined
      : pickSelectedContact(shown, search.contactId, isTwoPane);
  const selectedId = selected?.id;

  // A resize to two-pane mode forgets the remembered row: the list it leads back to is not a
  // one-pane return.
  useEffect(() => {
    if (isTwoPane) {
      lastDetailId.current = null;
    } else if (selectedId !== undefined) {
      lastDetailId.current = selectedId;
    }
  }, [isTwoPane, selectedId]);

  // The list screen after a one-pane detail, with no row to show: the remembered contact is not
  // there, so the heading takes the focus and the remembered id is forgotten. With rows, the table
  // takes the id when it mounts (its own effect runs first), so nothing is left to do here.
  const rowsShown = shown !== undefined && shown.length > 0;
  const onListScreen =
    !isTwoPane && selectedId === undefined && shown !== undefined;
  useEffect(() => {
    if (!onListScreen || rowsShown) return;
    if (lastDetailId.current !== null) {
      lastDetailId.current = null;
      headingRef.current?.focus();
    }
  }, [onListScreen, rowsShown]);

  const focusHeading = () => {
    headingRef.current?.focus();
  };

  if (!isTwoPane && selected !== undefined) {
    // In one-pane mode the detail is a screen of its own, so the list is not rendered with it.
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
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            Contacts
          </h1>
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
        load.loadFailed ? (
          <ContactsLoadError
            errorUpdateCount={contacts.errorUpdateCount}
            retrying={load.retrying}
            onRetry={() => void contacts.refetch()}
            onRetryFocusChange={(focused) => {
              retryFocused.current = focused;
            }}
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
          restoreFocusRef={isTwoPane ? undefined : lastDetailId}
          onRestoreMissed={focusHeading}
          pickState={isTwoPane ? undefined : LIST_ORIGIN_STATE}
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
  /** Holds the row to focus when the list appears again after a one-pane detail. */
  restoreFocusRef: RefObject<string | null> | undefined;
  /** Called when the remembered row is not in the list. */
  onRestoreMissed: () => void;
  /** The location state of a pick: set only in one-pane mode, where the list is the entry. */
  pickState: typeof LIST_ORIGIN_STATE | undefined;
}

function ContactsList({
  contacts,
  query,
  selected,
  restoreFocusRef,
  onRestoreMissed,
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
          onRestoreMissed={onRestoreMissed}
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
