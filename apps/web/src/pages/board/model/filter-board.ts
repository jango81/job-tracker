import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  type Board,
  type BoardCard,
  countNextSteps,
  getCardNextStep,
  matchesApplicationQuery,
} from '@/entities/application';
import type { NextStepTone } from '@/shared/lib';

/** The next-step chips. `all` shows every application, rejected ones included. */
export type BoardFilter = 'all' | 'overdue' | 'soon';

/** Reads a filter from the URL. Any value that is not a known filter means `all`. */
export function parseBoardFilter(value: string | null): BoardFilter {
  return value === 'overdue' || value === 'soon' ? value : 'all';
}

export interface FilteredColumn {
  status: ApplicationStatus;
  /** The unfiltered number of applications in the stage. */
  count: number;
  /** The cards that pass the filter, in the order the API sends them. */
  cards: BoardCard[];
}

/**
 * Keeps the cards that pass the chip filter and the search text. The column counts are not
 * filtered. Blank search text matches every card.
 */
export function filterBoard(
  board: Board,
  filter: BoardFilter,
  now: Date,
  query = '',
): FilteredColumn[] {
  return board.columns.map((column) => ({
    status: column.status,
    count: column.cards.length,
    cards: column.cards.filter(
      (card) =>
        matchesFilter(getCardNextStep(card, column.status, now).tone, filter) &&
        matchesApplicationQuery(card, query),
    ),
  }));
}

/**
 * True when no stage holds an application, so the board shows the empty state. A board with only
 * rejected applications is not empty.
 */
export function isBoardEmpty(board: Board): boolean {
  return board.columns.every((column) => column.cards.length === 0);
}

/** The number on each chip. Counts ignore everything but the filter chips. */
export function countFilterChips(
  board: Board,
  now: Date,
): Record<BoardFilter, number> {
  const { overdue, soon } = countNextSteps(board, now);
  const all = board.columns.reduce(
    (total, column) => total + column.cards.length,
    0,
  );
  return { all, overdue, soon };
}

/** The layout the board shows: the columns on desktop, the stage tabs on mobile. */
export type BoardLayout = 'desktop' | 'mobile';

/**
 * The text for the live region. Empty while neither a chip nor the search text narrows the board.
 * On mobile only one stage is on screen, so the text counts the matches over all stages instead
 * of saying they are shown.
 */
export function describeFilterResult(
  filter: BoardFilter,
  shown: number,
  query = '',
  layout: BoardLayout = 'desktop',
): string {
  const narrowed = filter !== 'all' || query.trim() !== '';
  if (!narrowed) return '';
  if (shown === 0) return 'No applications match';
  if (layout === 'mobile') {
    return shown === 1
      ? '1 application matches'
      : `${shown} applications match`;
  }
  return shown === 1 ? '1 application shown' : `${shown} applications shown`;
}

function matchesFilter(tone: NextStepTone, filter: BoardFilter): boolean {
  if (filter === 'all') return true;
  return filter === 'overdue' ? tone === 'overdue' : tone === 'soon';
}

/**
 * The stages, in status order, other than `open` that still hold a card after the filters. The
 * mobile board names them when the open stage shows "No matches".
 */
export function stagesWithMatches(
  columns: readonly FilteredColumn[],
  open: ApplicationStatus,
): ApplicationStatus[] {
  return columns
    .filter((column) => column.status !== open && column.cards.length > 0)
    .map((column) => column.status);
}

/**
 * The line that names the stages with matches: "Matches in Screening.", "Matches in Screening and
 * Interview.", "Matches in Applied, Screening and Interview.". Null when no stage has a match.
 */
export function describeStageMatches(
  stages: readonly ApplicationStatus[],
): string | null {
  const labels = stages.map((status) => APPLICATION_STATUS_LABELS[status]);
  const last = labels.pop();
  if (last === undefined) return null;
  if (labels.length === 0) return `Matches in ${last}.`;
  return `Matches in ${labels.join(', ')} and ${last}.`;
}
