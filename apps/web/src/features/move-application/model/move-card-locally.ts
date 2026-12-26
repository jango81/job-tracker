import type { Board } from '@/entities/application';
import type { CardMove } from './card-move';

/**
 * The board after the card `id` has moved, as the API would leave it
 * (`BoardPositionService.moveCard`). The order of the array is the position, so taking the card out
 * and inserting it at `position` renumbers both stages. A position past the end puts the card last.
 *
 * The stages the move does not touch keep their identity, and the input is never changed. A card or
 * a stage that is not on the board returns the same board.
 */
export function moveCardLocally(
  board: Board,
  id: string,
  { status, position }: CardMove,
): Board {
  const card = board.columns
    .flatMap((column) => column.cards)
    .find((candidate) => candidate.id === id);
  const hasTarget = board.columns.some((column) => column.status === status);
  if (!card || !hasTarget) return board;

  return {
    ...board,
    columns: board.columns.map((column) => {
      const isTarget = column.status === status;
      if (!isTarget && !column.cards.includes(card)) return column;
      const cards = column.cards.filter((candidate) => candidate !== card);
      // `splice` clamps an index past the end to the end, as the API does.
      if (isTarget) cards.splice(position, 0, card);
      return { ...column, cards };
    }),
  };
}
