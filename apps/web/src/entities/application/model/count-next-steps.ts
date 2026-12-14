import type { Board } from '../api/board.schema';
import { getCardNextStep } from './application-next-step';

export interface NextStepCounts {
  /** Applications whose next step is before today. */
  overdue: number;
  /** Applications whose next step is today, tomorrow or the day after. */
  soon: number;
}

/**
 * How many applications are overdue or due soon. It uses the same tones as the cards, so the
 * counts, the filters and the cards always agree; rejected applications never count.
 */
export function countNextSteps(board: Board, now: Date): NextStepCounts {
  const counts: NextStepCounts = { overdue: 0, soon: 0 };
  for (const column of board.columns) {
    for (const card of column.cards) {
      const { tone } = getCardNextStep(card, column.status, now);
      if (tone === 'overdue') counts.overdue += 1;
      if (tone === 'soon') counts.soon += 1;
    }
  }
  return counts;
}
