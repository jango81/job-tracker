import { useMemo, useState, type CSSProperties, type RefObject } from 'react';
import { sortContacts, useBoard, useContacts } from '@/entities/application';
import { VisuallyHidden } from '@/shared/ui';
import {
  describeContactsFound,
  describeSearchResult,
  findApplicationMatches,
  findContactMatches,
  isSearchActive,
} from '../../model/mobile-search/find-matches';
import {
  countQuickFilters,
  QUICK_FILTER_CONTACTS_NOTICE,
  type QuickFilter,
} from '../../model/mobile-search/quick-filters';
import {
  countSearchScopes,
  type SearchScope,
} from '../../model/mobile-search/search-scope';
import { useRecentSearches } from '../../model/mobile-search/use-recent-searches';
import { QuickFilters } from './QuickFilters';
import { RecentSearches } from './RecentSearches';
import { ScopeSwitch } from './ScopeSwitch';
import { SearchField } from './SearchField';
import { SearchResults, type ResultLoadState } from './SearchResults';
import styles from './SearchLayer.module.css';

type CssVariables = CSSProperties & Record<`--${string}`, string | number>;

/** The enter-animation index of a part of the layer; see `.stagger`. */
function stagger(index: number): CssVariables {
  return { '--i': index };
}

/** The state of a query: its data once loaded, failed after an error, loading until then. */
function loadStateOf(loaded: boolean, failed: boolean): ResultLoadState {
  if (loaded) return 'loaded';
  return failed ? 'failed' : 'loading';
}

export interface SearchLayerProps {
  userId: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
}

/**
 * The content of the search layer. It owns the search text, the quick filter and the scope, so all
 * of them start empty each time the layer opens. The board and the contacts are read here, so they
 * are requested only while the layer is open, and they are shared with the rest of the app through
 * the query cache. A quick filter concerns applications only, so with one picked no contact shows.
 */
export function SearchLayer({ userId, inputRef, onClose }: SearchLayerProps) {
  const board = useBoard();
  const contacts = useContacts();
  const recent = useRecentSearches(userId);
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState<QuickFilter | null>(null);
  const [scope, setScope] = useState<SearchScope>('all');

  const data = board.data;
  // The time of the last successful load, so the next-step tones agree with the board's.
  const now = new Date(board.dataUpdatedAt);
  const criteria = { query, quick };
  const active = isSearchActive(criteria);
  const boardState = loadStateOf(data !== undefined, board.isError);
  const contactsState = loadStateOf(
    contacts.data !== undefined,
    contacts.isError,
  );
  const applicationMatches =
    data !== undefined && active
      ? findApplicationMatches(data, criteria, now)
      : [];
  // The contacts in name order, as on the contacts page.
  const sortedContacts = useMemo(
    () =>
      contacts.data === undefined
        ? undefined
        : sortContacts(contacts.data.items),
    [contacts.data],
  );
  const contactMatches =
    sortedContacts !== undefined && active && quick === null
      ? findContactMatches(sortedContacts, query)
      : [];

  // The parts the scope shows; a hidden part is "loaded" so its message stays off.
  const showApplications = scope !== 'contacts';
  const showContacts = active && scope !== 'applications' && quick === null;
  const results = {
    applications: {
      loadState: showApplications ? boardState : 'loaded',
      matches: showApplications ? applicationMatches : [],
    },
    contacts: {
      loadState: showContacts ? contactsState : 'loaded',
      matches: showContacts ? contactMatches : [],
    },
  } as const;
  const ready =
    results.applications.loadState === 'loaded' &&
    results.contacts.loadState === 'loaded';
  // The counts cover the whole search, whatever the scope shows. Idle, there are none.
  const scopeCounts = countSearchScopes(
    active
      ? {
          applications:
            boardState === 'loaded' ? applicationMatches.length : undefined,
          // A quick filter leaves no contact in the results.
          contacts:
            quick !== null
              ? 0
              : contactsState === 'loaded'
                ? contactMatches.length
                : undefined,
        }
      : {},
  );

  // A quick filter concerns applications only: with the Contacts scope there is nothing to list.
  const quickHidesContacts = active && scope === 'contacts' && quick !== null;
  let announcement = '';
  if (active && ready) {
    if (quickHidesContacts) {
      announcement = QUICK_FILTER_CONTACTS_NOTICE;
    } else if (scope === 'contacts') {
      announcement = describeContactsFound(contactMatches.length);
    } else {
      announcement = describeSearchResult(
        results.applications.matches.length,
        showContacts ? results.contacts.matches.length : undefined,
      );
    }
  }

  function focusInput() {
    inputRef.current?.focus();
  }

  return (
    <>
      <div className={styles.bar}>
        <div className={styles.stagger} style={stagger(0)}>
          <SearchField
            query={query}
            quick={quick}
            inputRef={inputRef}
            onQueryChange={setQuery}
            onRemoveQuick={() => {
              setQuick(null);
              focusInput();
            }}
            onClear={() => {
              setQuery('');
              setQuick(null);
              focusInput();
            }}
            onSubmit={() => {
              recent.remember(query);
            }}
          />
        </div>
        <button type="button" className={styles.cancel} onClick={onClose}>
          Cancel
        </button>
      </div>
      <div className={styles.body}>
        <div className={styles.stagger} style={stagger(1)}>
          <ScopeSwitch scope={scope} counts={scopeCounts} onPick={setScope} />
        </div>
        {/* Always mounted, so each change in the result is announced. Silent until both parts have loaded. */}
        <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
        {active ? null : (
          <>
            <div className={styles.stagger} style={stagger(2)}>
              <RecentSearches
                searches={recent.searches}
                onPick={(text) => {
                  setQuery(text);
                  setQuick(null);
                  focusInput();
                }}
                onClear={() => {
                  recent.clear();
                  focusInput();
                }}
              />
            </div>
            <div className={styles.stagger} style={stagger(3)}>
              <QuickFilters
                counts={
                  data !== undefined ? countQuickFilters(data, now) : undefined
                }
                onPick={(filter) => {
                  setQuick(filter);
                  setQuery('');
                  focusInput();
                }}
              />
            </div>
          </>
        )}
        {quickHidesContacts ? (
          <p className={styles.notice}>{QUICK_FILTER_CONTACTS_NOTICE}</p>
        ) : active || boardState !== 'loaded' ? (
          <SearchResults
            applications={results.applications}
            contacts={results.contacts}
            query={query.trim()}
            searching={active}
            scope={scope}
            now={now}
          />
        ) : null}
      </div>
    </>
  );
}
