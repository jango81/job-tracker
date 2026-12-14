import { useRef } from 'react';
import { useBoard } from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import { countActiveApplications } from '../model/count-active-applications';
import {
  countFilterChips,
  describeFilterResult,
  filterBoard,
  isBoardEmpty,
} from '../model/filter-board';
import { useBoardFilters } from '../model/use-board-filters';
import { BoardSearch } from './BoardSearch';
import { BoardSkeleton } from './BoardSkeleton';
import { EmptyBoard } from './EmptyBoard';
import { NextStepFilter } from './NextStepFilter';
import { NewApplicationLink } from './NewApplicationLink';
import { NoMatches } from './NoMatches';
import { StageColumn } from './StageColumn';
import { StageTabs } from './StageTabs';
import styles from './BoardPage.module.css';

/**
 * The board page. The heading stays on screen in every state; the count, the search, the filter
 * chips and the stage columns (the stage tabs on mobile) appear once data exists. Cached data stays
 * visible when a background refetch fails, so the error shows only without data. The columns scroll
 * sideways inside their own region, never the page.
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
  const { query, filter, stage, setQuery, setFilter, setStage, clearFilters } =
    useBoardFilters();
  const allChipRef = useRef<HTMLButtonElement>(null);
  // The desktop columns and the mobile stage tabs are separate branches; only one is rendered.
  const isDesktop = useIsDesktop();

  const empty = data !== undefined && isBoardEmpty(data);
  const searchText = query.trim();
  const columns =
    data !== undefined ? filterBoard(data, filter, now, query) : undefined;
  const shown =
    columns?.reduce((total, column) => total + column.cards.length, 0) ?? 0;
  // The search or the chip hides every application: one panel replaces the columns.
  const noMatches =
    !empty && (filter !== 'all' || searchText !== '') && shown === 0;
  // The mobile New button shows with the data, and on a failed first load; not while loading or on
  // the empty board, where the start panel already links to the form.
  const floatingNewShown =
    !isDesktop && (data !== undefined ? !empty : board.isError);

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
          {isDesktop ? <NewApplicationLink variant="header" /> : null}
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
          : describeFilterResult(
              filter,
              shown,
              query,
              isDesktop ? 'desktop' : 'mobile',
            )}
      </VisuallyHidden>
      {data === undefined && board.isError ? (
        <p role="alert" className={styles.message}>
          We could not load your board. Check your connection and reload the
          page.
        </p>
      ) : null}
      {data === undefined && !board.isError ? (
        <BoardSkeleton layout={isDesktop ? 'desktop' : 'mobile'} />
      ) : null}
      {empty && isDesktop ? <EmptyBoard /> : null}
      {columns !== undefined && noMatches ? (
        <NoMatches
          query={searchText}
          onClear={() => {
            clearFilters();
            allChipRef.current?.focus();
          }}
        />
      ) : null}
      {columns !== undefined && !noMatches && !isDesktop ? (
        <StageTabs
          columns={columns}
          stage={stage}
          onStageChange={setStage}
          empty={empty}
          now={now}
        />
      ) : null}
      {columns !== undefined && !noMatches && isDesktop ? (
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
      {floatingNewShown ? (
        <NewApplicationLink variant="floating" stage={stage} />
      ) : null}
    </div>
  );
}

function activeLabel(count: number): string {
  return count === 1 ? '1 active application' : `${count} active applications`;
}
