import { Plus } from 'lucide-react';
import { useRef } from 'react';
import { useBoard } from '@/entities/application';
import { ButtonLink, VisuallyHidden } from '@/shared/ui';
import { countActiveApplications } from '../model/count-active-applications';
import {
  countFilterChips,
  describeFilterResult,
  filterBoard,
  isBoardEmpty,
} from '../model/filter-board';
import { useBoardFilters } from '../model/use-board-filters';
import { BoardSearch } from './BoardSearch';
import { EmptyBoard } from './EmptyBoard';
import { NextStepFilter } from './NextStepFilter';
import { NoMatches } from './NoMatches';
import { StageColumn } from './StageColumn';
import styles from './BoardPage.module.css';

/**
 * The board page. The heading stays on screen in every state; the count, the search, the filter
 * chips and the stage columns appear once data exists. Cached data stays visible when a background
 * refetch fails, so the error shows only without data. The columns scroll sideways inside their own
 * region, never the page.
 *
 * A board with no application at all shows the empty state: the search and the chips are hidden,
 * and the URL filters have nothing to narrow.
 */
export function BoardPage() {
  const board = useBoard();
  const data = board.data;
  // The time of the last successful load, so the labels follow the data and a refetch on the
  // next day updates them, even when the board itself did not change.
  const now = new Date(board.dataUpdatedAt);
  const { query, filter, setQuery, setFilter, clearFilters } =
    useBoardFilters();
  const allChipRef = useRef<HTMLButtonElement>(null);

  const empty = data !== undefined && isBoardEmpty(data);
  const searchText = query.trim();
  const columns =
    data !== undefined ? filterBoard(data, filter, now, query) : undefined;
  const shown =
    columns?.reduce((total, column) => total + column.cards.length, 0) ?? 0;
  // The search or the chip hides every application: one panel replaces the columns.
  const noMatches =
    !empty && (filter !== 'all' || searchText !== '') && shown === 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1 className={styles.title}>Board</h1>
          {data !== undefined ? (
            <p className={styles.count}>
              {empty
                ? 'No applications yet'
                : activeLabel(countActiveApplications(data))}
            </p>
          ) : null}
        </div>
        <div className={styles.tools}>
          {data !== undefined && !empty ? (
            <BoardSearch query={query} onChange={setQuery} />
          ) : null}
          <ButtonLink to="/applications/new" className={styles.newApplication}>
            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
            New application
          </ButtonLink>
        </div>
      </header>
      {data !== undefined && !empty ? (
        <NextStepFilter
          filter={filter}
          counts={countFilterChips(data, now)}
          onSelect={setFilter}
          allRef={allChipRef}
        />
      ) : null}
      {/* Always mounted, so a change in the result is announced. Silent until there is data to count. */}
      <VisuallyHidden aria-live="polite">
        {data === undefined || empty
          ? ''
          : describeFilterResult(filter, shown, query)}
      </VisuallyHidden>
      {data === undefined && board.isError ? (
        <p role="alert" className={styles.message}>
          We could not load your board. Check your connection and reload the
          page.
        </p>
      ) : null}
      {data === undefined && !board.isError ? (
        <p role="status" className={styles.message}>
          Loading your board…
        </p>
      ) : null}
      {empty ? <EmptyBoard /> : null}
      {columns !== undefined && noMatches ? (
        <NoMatches
          query={searchText}
          onClear={() => {
            clearFilters();
            allChipRef.current?.focus();
          }}
        />
      ) : null}
      {columns !== undefined && !noMatches ? (
        <div
          role="region"
          aria-label="Stages"
          tabIndex={0}
          className={styles.columns}
        >
          {columns.map((column) => (
            <StageColumn
              key={column.status}
              status={column.status}
              count={column.count}
              cards={column.cards}
              now={now}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function activeLabel(count: number): string {
  return count === 1 ? '1 active application' : `${count} active applications`;
}
