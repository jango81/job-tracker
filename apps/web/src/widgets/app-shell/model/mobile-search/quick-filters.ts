import {
  type Board,
  type BoardCard,
  type ApplicationStatus,
  countNextSteps,
  getCardNextStep,
} from '@/entities/application';

/** The quick filters of the mobile search. Each one narrows the applications, never the contacts. */
export type QuickFilter = 'overdue' | 'soon' | 'interview';

export const QUICK_FILTERS: readonly QuickFilter[] = [
  'overdue',
  'soon',
  'interview',
];

/** The text shown and announced when a quick filter is picked with the Contacts scope. */
export const QUICK_FILTER_CONTACTS_NOTICE =
  'Quick filters apply to applications only.';

export const QUICK_FILTER_LABELS: Readonly<Record<QuickFilter, string>> = {
  overdue: 'Overdue',
  soon: 'Due soon',
  interview: 'Interview',
};

/**
 * Whether an application passes a quick filter. The next-step filters use the same tone as the
 * cards and the board chips, so a rejected application never passes them.
 */
export function matchesQuickFilter(
  card: BoardCard,
  status: ApplicationStatus,
  filter: QuickFilter,
  now: Date,
): boolean {
  if (filter === 'interview') return status === 'interview';
  const { tone } = getCardNextStep(card, status, now);
  return filter === 'overdue' ? tone === 'overdue' : tone === 'soon';
}

/** The number of applications behind each quick filter, over the whole board. */
export function countQuickFilters(
  board: Board,
  now: Date,
): Record<QuickFilter, number> {
  const { overdue, soon } = countNextSteps(board, now);
  const interview =
    board.columns.find((column) => column.status === 'interview')?.cards
      .length ?? 0;
  return { overdue, soon, interview };
}
