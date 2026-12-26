import { http, HttpResponse } from 'msw';
import type { Board } from '../src/entities/application/api/board.schema';
import type { CardMove } from '../src/features/move-application/model/card-move';
import { moveCardLocally } from '../src/features/move-application/model/move-card-locally';
import { BOARD_URL, type BoardFixture, MOVE_URL } from './msw/handlers/board';

function isCardMove(value: unknown): value is CardMove {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof value.status === 'string' &&
    'position' in value &&
    typeof value.position === 'number'
  );
}

/**
 * A server that answers like the API: a move it saves changes what the next load of the board
 * returns. The moves that arrive are kept, to assert the bodies that were sent.
 */
export function liveBoard(initial: BoardFixture) {
  let current: Board = initial;
  const moves: unknown[] = [];
  const handlers = [
    http.get(BOARD_URL, () => HttpResponse.json(current)),
    http.patch(MOVE_URL, async ({ params, request }) => {
      const body: unknown = await request.json();
      moves.push(body);
      if (isCardMove(body)) {
        current = moveCardLocally(current, String(params.id), body);
      }
      return HttpResponse.json({});
    }),
  ];
  return { handlers, moves };
}
