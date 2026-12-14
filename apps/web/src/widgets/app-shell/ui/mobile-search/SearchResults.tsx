import { useId } from 'react';
import type { ApplicationStatus, BoardCard } from '@/entities/application';
import { ApplicationMatch } from './ApplicationMatch';
import styles from './SearchResults.module.css';

export interface SearchResultsProps {
  /**
   * Whether the board has loaded. Without data, a loading or a failed message is shown instead of
   * a result, so an empty list never reads as "no results".
   */
  loadState: 'loading' | 'failed' | 'loaded';
  matches: ReadonlyArray<{ status: ApplicationStatus; card: BoardCard }>;
  /** The trimmed search text; blank when only a quick filter narrows the list. */
  query: string;
  now: Date;
}

/** The results under the field: the matches, or the message for no matches, loading or failure. */
export function SearchResults({
  loadState,
  matches,
  query,
  now,
}: SearchResultsProps) {
  const headingId = useId();

  if (loadState === 'loading') {
    return (
      <p role="status" className={styles.message}>
        Loading your applications…
      </p>
    );
  }
  if (loadState === 'failed') {
    return (
      <p role="alert" className={styles.message}>
        We could not load your applications. Check your connection and try
        again.
      </p>
    );
  }
  if (matches.length === 0) {
    return (
      <div className={styles.empty}>
        {query === '' ? (
          <p className={styles.emptyTitle}>No applications match this filter</p>
        ) : (
          <>
            <p className={styles.emptyTitle}>No results for “{query}”</p>
            <p className={styles.emptyHint}>Try a company or a role.</p>
          </>
        )}
      </div>
    );
  }
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className={styles.heading}>
        Applications · {matches.length}
      </h2>
      <ul className={styles.list}>
        {matches.map(({ status, card }) => (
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
  );
}
