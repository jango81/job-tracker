import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ApplicationStatus, useBoard } from '@/entities/application';
import { useIsDesktop } from '@/shared/lib';
import { VisuallyHidden } from '@/shared/ui';
import { countActiveApplications } from '../model/count-active-applications';
import { getMoveToStageEnd } from '../model/card-move';
import {
  countFilterChips,
  describeFilterResult,
  filterBoard,
  isBoardEmpty,
} from '../model/filter-board';
import { getBoardLoadState } from '../model/board-load-state';
import { movedToStageText } from '../model/move-announcements';
import { useBoardFilters } from '../model/use-board-filters';
import { useMoveApplication } from '../model/use-move-application';
import { useStagePicker } from '../model/use-stage-picker';
import { BoardSearch } from './BoardSearch';
import { BoardLoadError } from './BoardLoadError';
import { BoardSkeleton } from './BoardSkeleton';
import { EmptyBoard } from './EmptyBoard';
import { NextStepFilter } from './NextStepFilter';
import { NewApplicationLink } from './NewApplicationLink';
import { NoMatches } from './NoMatches';
import { BoardColumns } from './BoardColumns';
import { StagePicker } from './StagePicker';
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
  const { move, moveStates } = useMoveApplication();
  // The time of the last successful load or move, so the labels follow the data and a refetch on the
  // next day updates them, even when the board itself did not change. The memo keeps the object the
  // same between them: a new one would render every memoized card again.
  const now = useMemo(
    () => new Date(board.dataUpdatedAt),
    [board.dataUpdatedAt],
  );
  const { query, filter, stage, setQuery, setFilter, setStage, clearFilters } =
    useBoardFilters();
  const allChipRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Whether the Try again button holds the focus. It is removed when the board arrives, so the
  // heading takes the focus then; focus that moved elsewhere is left alone.
  const retryFocused = useRef(false);
  useEffect(() => {
    if (data === undefined || !retryFocused.current) return;
    retryFocused.current = false;
    // Only when the focus was really lost with the button. Any other element the user moved to keeps it.
    const active = document.activeElement;
    if (active === null || active === document.body) {
      headingRef.current?.focus();
    }
  }, [data]);

  // The stage picker of the Move buttons. Its card is read from the board, so it closes when the card
  // leaves the board.
  const {
    picked,
    open: openStagePicker,
    close: closeStagePicker,
  } = useStagePicker(data);
  const [announcement, setAnnouncement] = useState('');
  // The card whose picker was opened last: its Move button gets the focus back when the picker closes.
  const pickerCardRef = useRef<string | null>(null);
  // The card of a move from the picker. Its Move button is in the new column only once the board shows
  // the new order, so the focus moves there with the first board change after the choice.
  const pendingMoveFocusRef = useRef<string | null>(null);
  const selectedTabRef = useRef<HTMLButtonElement | null>(null);

  const focusAfterPicker = useCallback((cardId: string | null) => {
    const moveButton =
      cardId === null
        ? null
        : document.querySelector<HTMLButtonElement>(
            `li[data-card-id="${cardId}"] button`,
          );
    // The card's Move button, else the selected stage tab on mobile, else the heading.
    (moveButton ?? selectedTabRef.current ?? headingRef.current)?.focus();
  }, []);

  useEffect(() => {
    const cardId = pendingMoveFocusRef.current;
    if (data === undefined || cardId === null) return;
    pendingMoveFocusRef.current = null;
    // Only when the focus was lost with the old place of the card. Focus the user moved stays.
    const active = document.activeElement;
    if (active === null || active === document.body) {
      focusAfterPicker(cardId);
    }
  }, [data, focusAfterPicker]);

  const openPicker = useCallback(
    (id: string) => {
      pickerCardRef.current = id;
      setAnnouncement('');
      openStagePicker(id);
    },
    [openStagePicker],
  );

  function chooseStage(status: ApplicationStatus) {
    if (picked === null || data === undefined) return;
    const place = getMoveToStageEnd(data, picked.id, status);
    closeStagePicker();
    // The current stage is disabled in the picker, so this only guards a stale choice.
    if (place === null) return;
    pendingMoveFocusRef.current = picked.id;
    setAnnouncement(movedToStageText(picked.company, status));
    move({ id: picked.id, company: picked.company, ...place });
  }
  // The desktop columns and the mobile stage tabs are separate branches; only one is rendered.
  const isDesktop = useIsDesktop();

  // Whether a failure has been shown. It is kept across renders, so a load that goes offline and
  // runs again keeps the error on screen. It is set during render, so no frame shows the skeleton.
  const [failureShown, setFailureShown] = useState(false);
  const load = getBoardLoadState(
    {
      hasData: data !== undefined,
      isError: board.isError,
      errorUpdateCount: board.errorUpdateCount,
      fetchStatus: board.fetchStatus,
    },
    failureShown,
  );
  if (load.failureShown !== failureShown) {
    setFailureShown(load.failureShown);
  }
  const { skeleton, loadFailed, retrying } = load;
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
    !isDesktop && (data !== undefined ? !empty : loadFailed);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            Board
          </h1>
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
      {/* Always mounted, so the move from the stage picker is announced. Cleared when the picker opens. */}
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
      {loadFailed ? (
        <BoardLoadError
          errorUpdateCount={board.errorUpdateCount}
          retrying={retrying}
          offline={board.fetchStatus === 'paused'}
          onRetry={() => void board.refetch()}
          onRetryFocusChange={(focused) => {
            retryFocused.current = focused;
          }}
        />
      ) : null}
      {skeleton ? (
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
          moveStates={moveStates}
          onMoveClick={openPicker}
          selectedTabRef={selectedTabRef}
        />
      ) : null}
      {data !== undefined &&
      columns !== undefined &&
      !noMatches &&
      isDesktop ? (
        <BoardColumns
          board={data}
          columns={columns}
          now={now}
          moveStates={moveStates}
          onMove={move}
          onMoveClick={openPicker}
        />
      ) : null}
      <StagePicker
        card={picked}
        placement={isDesktop ? 'center' : 'bottom-sheet'}
        onClose={closeStagePicker}
        onChoose={chooseStage}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          focusAfterPicker(pickerCardRef.current);
        }}
      />
      {floatingNewShown ? (
        <NewApplicationLink variant="floating" stage={stage} />
      ) : null}
    </div>
  );
}

function activeLabel(count: number): string {
  return count === 1 ? '1 active application' : `${count} active applications`;
}
