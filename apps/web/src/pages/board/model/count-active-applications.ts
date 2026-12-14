import type { Board } from '@/entities/application';

/** The applications still in progress: every card except the rejected ones. */
export function countActiveApplications(board: Board): number {
  return board.columns.reduce(
    (total, column) =>
      column.status === 'rejected' ? total : total + column.cards.length,
    0,
  );
}
