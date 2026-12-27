import { useId } from 'react';
import type {
  ApplicationStatus,
  BoardCard,
  ContactListItem,
} from '@/entities/application';
import { ApplicationMatch } from './ApplicationMatch';
import { describeNoResults } from '../../model/mobile-search/no-results-copy';
import type { SearchScope } from '../../model/mobile-search/search-scope';
import { ContactMatch } from './ContactMatch';
import styles from './SearchResults.module.css';

/** Whether a part of the results has loaded. */
export type ResultLoadState = 'loading' | 'failed' | 'loaded';

export interface SearchResultsProps {
  /**
   * The applications to list, and the state of their load. A part that the scope hides is passed
   * as loaded with no matches, so its message is not shown.
   */
  applications: {
    loadState: ResultLoadState;
    matches: ReadonlyArray<{ status: ApplicationStatus; card: BoardCard }>;
  };
  /** The contacts to list, and the state of their load; hidden like the applications. */
  contacts: {
    loadState: ResultLoadState;
    matches: readonly ContactListItem[];
  };
  /** The trimmed search text; blank when only a quick filter narrows the list. */
  query: string;
  /** Whether a search is on. Without one, no no-results text is shown. */
  searching: boolean;
  /** The scope the user picked; the no-results text names the kind of result it searched. */
  scope: SearchScope;
  now: Date;
}

/**
 * The results under the field: the applications and the contacts that match, each part with its
 * own loading or failure message. A part that is still loading or has failed never reads as "no
 * results", and it does not hide the matches of the other part.
 */
export function SearchResults({
  applications,
  contacts,
  query,
  searching,
  scope,
  now,
}: SearchResultsProps) {
  const applicationsHeadingId = useId();
  const contactsHeadingId = useId();
  const ready =
    applications.loadState === 'loaded' && contacts.loadState === 'loaded';
  const total = applications.matches.length + contacts.matches.length;
  const noResults = describeNoResults(scope, query);

  return (
    <>
      {applications.loadState === 'loading' ? (
        <p role="status" className={styles.message}>
          Loading your applications…
        </p>
      ) : null}
      {applications.loadState === 'failed' ? (
        <p role="alert" className={styles.message}>
          We could not load your applications. Check your connection and try
          again.
        </p>
      ) : null}
      {contacts.loadState === 'loading' &&
      applications.loadState !== 'loading' ? (
        <p role="status" className={styles.message}>
          Loading your contacts…
        </p>
      ) : null}
      {contacts.loadState === 'failed' ? (
        <p role="alert" className={styles.message}>
          We could not load your contacts. Check your connection and try again.
        </p>
      ) : null}
      {applications.matches.length > 0 ? (
        <section
          aria-labelledby={applicationsHeadingId}
          className={styles.section}
        >
          <h2 id={applicationsHeadingId} className={styles.heading}>
            Applications · {applications.matches.length}
          </h2>
          <ul className={styles.list}>
            {applications.matches.map(({ status, card }) => (
              <li key={card.id}>
                <ApplicationMatch
                  status={status}
                  card={card}
                  now={now}
                  query={query}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {contacts.matches.length > 0 ? (
        <section aria-labelledby={contactsHeadingId} className={styles.section}>
          <h2 id={contactsHeadingId} className={styles.heading}>
            Contacts · {contacts.matches.length}
          </h2>
          <ul className={styles.list}>
            {contacts.matches.map((contact) => (
              <li key={contact.id}>
                <ContactMatch contact={contact} query={query} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {searching && ready && total === 0 ? (
        <div className={styles.empty}>
          {query === '' ? (
            <p className={styles.emptyTitle}>
              No applications match this filter
            </p>
          ) : (
            <>
              <p className={styles.emptyTitle}>{noResults.title}</p>
              <p className={styles.emptyHint}>{noResults.hint}</p>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
