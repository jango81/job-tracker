import { useState, type CSSProperties, type RefObject } from 'react';
import { useBoard } from '@/entities/application';
import { VisuallyHidden } from '@/shared/ui';
import {
  describeSearchResult,
  findApplicationMatches,
  isSearchActive,
} from '../../model/mobile-search/find-matches';
import {
  countQuickFilters,
  type QuickFilter,
} from '../../model/mobile-search/quick-filters';
import { useRecentSearches } from '../../model/mobile-search/use-recent-searches';
import { QuickFilters } from './QuickFilters';
import { RecentSearches } from './RecentSearches';
import { SearchField } from './SearchField';
import { SearchResults } from './SearchResults';
import styles from './SearchLayer.module.css';

type CssVariables = CSSProperties & Record<`--${string}`, string | number>;

/** The enter-animation index of a part of the layer; see `.stagger`. */
function stagger(index: number): CssVariables {
  return { '--i': index };
}

export interface SearchLayerProps {
  userId: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
}

/**
 * The content of the search layer. It owns the search text and the quick filter, so both start
 * empty each time the layer opens. The board is read here, so it is requested only while the layer
 * is open, and it is shared with the rest of the app through the query cache.
 */
export function SearchLayer({ userId, inputRef, onClose }: SearchLayerProps) {
  const board = useBoard();
  const recent = useRecentSearches(userId);
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState<QuickFilter | null>(null);

  const data = board.data;
  // The time of the last successful load, so the next-step tones agree with the board's.
  const now = new Date(board.dataUpdatedAt);
  const criteria = { query, quick };
  const active = isSearchActive(criteria);
  const loadState =
    data !== undefined ? 'loaded' : board.isError ? 'failed' : 'loading';
  const matches =
    data !== undefined && active
      ? findApplicationMatches(data, criteria, now)
      : [];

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
        {/* Always mounted, so each change in the result is announced. */}
        <VisuallyHidden aria-live="polite">
          {data !== undefined && active
            ? describeSearchResult(matches.length)
            : ''}
        </VisuallyHidden>
        {active ? null : (
          <>
            <div className={styles.stagger} style={stagger(1)}>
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
            <div className={styles.stagger} style={stagger(2)}>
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
        {active || loadState !== 'loaded' ? (
          <SearchResults
            loadState={loadState}
            matches={matches}
            query={query.trim()}
            now={now}
          />
        ) : null}
      </div>
    </>
  );
}
