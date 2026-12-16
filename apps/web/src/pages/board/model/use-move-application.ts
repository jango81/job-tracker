import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useReducer } from 'react';
import {
  APPLICATION_STATUS_LABELS,
  applicationKeys,
  type Board,
} from '@/entities/application';
import { getSessionEpoch, toErrorLogContext } from '@/shared/api';
import { logger } from '@/shared/lib';
import { useToast } from '@/shared/ui';
import { moveApplication } from '../api/move-application';
import type { CardMove } from './card-move';
import { moveCardLocally } from './move-card-locally';

/** A card and the place it goes to on the full board. */
export interface MoveApplicationVariables extends CardMove {
  id: string;
  /** Names the card in the failure toast. */
  company: string;
}

interface MoveContext {
  /**
   * The place to put the card back to, or null when it was not on the cached board. It is where the
   * card was before the move; when an earlier move of the card fails, that move hands its own over.
   */
  from: CardMove | null;
  /** The token session of the move. An answer that comes after it ended must change nothing. */
  epoch: number;
}

const moveMutationKey = ['move-application'] as const;

/**
 * Moves a card: the cached board changes at once, the request follows, and a failure puts the card
 * back and offers a retry.
 *
 * Call it in the component that calls `useBoard`. TanStack Query tells its observers about a cache
 * write a moment later, so on its own a drop would paint the old order first (dnd kit has already
 * removed its transforms) and the new order after it. The returned function therefore also renders
 * the calling component, and the new order is in the same commit as the drop.
 *
 * The moves share one scope: each changes the cache at once, but the requests go out one by one, in
 * the order of the drops, because the position of a move assumes that the ones before it are saved.
 * When one of them fails, a later card can land one slot off; the board load after the last move
 * then shows the order of the server.
 */
export function useMoveApplication(): (move: MoveApplicationVariables) => void {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [, renderNow] = useReducer((count: number) => count + 1, 0);

  const { mutate } = useMutation<
    void,
    Error,
    MoveApplicationVariables,
    MoveContext
  >({
    mutationKey: moveMutationKey,
    scope: { id: 'move-application' },
    // Offline, a move fails at once and the card goes back. The default would hold the request
    // until the connection returns, and a reload would lose it without a word.
    networkMode: 'always',
    mutationFn: ({ id, ...target }) => moveApplication(id, target),
    // Nothing is awaited here: the cache must change before `mutate` returns. The cancel still
    // works, because it stops a running load before the write below.
    onMutate: ({ id, ...target }) => {
      const queryKey = applicationKeys.board();
      void queryClient.cancelQueries({ queryKey });
      const board = queryClient.getQueryData<Board>(queryKey);
      writeMove(queryClient, id, target);
      return {
        from: board ? findPlace(board, id) : null,
        epoch: getSessionEpoch(),
      };
    },
    onError: (error, variables, context) => {
      // The cache was cleared with the session: it may already belong to another user.
      if (context?.epoch !== getSessionEpoch()) return;
      logger.error('card move failed', toErrorLogContext(error));
      // The user has moved the card on since, so that move decides its place and shows the result.
      // Its own start was never saved, so it must go back to the start of this one.
      const next = findNextMove(queryClient, variables);
      if (next) {
        next.from = context.from;
        return;
      }

      const { from, epoch } = context;
      // Only this card goes back. A snapshot of the board would also undo the moves of other cards
      // that are still being saved.
      if (from) writeMove(queryClient, variables.id, from);
      toast.show({
        tone: 'error',
        title: `Couldn't move ${variables.company}.`,
        description: describeFailure(variables, from),
        action: {
          label: 'Retry',
          onClick: () => {
            // The toast outlives the session that showed it.
            if (epoch !== getSessionEpoch()) return;
            // An old toast must not undo what the user did with the card since.
            if (isLatestMove(queryClient, variables)) mutate(variables);
          },
        },
      });
    },
    onSettled: (_data, _error, _variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      // Only the last move loads the board again: an earlier load would undo the moves still
      // waiting. The move that settles is counted too.
      if (queryClient.isMutating({ mutationKey: moveMutationKey }) === 1) {
        void queryClient.invalidateQueries({
          queryKey: applicationKeys.board(),
        });
      }
    },
  });

  return (move) => {
    mutate(move);
    renderNow();
  };
}

function writeMove(queryClient: QueryClient, id: string, move: CardMove): void {
  queryClient.setQueryData<Board>(
    applicationKeys.board(),
    (board) => board && moveCardLocally(board, id, move),
  );
}

function findPlace(board: Board, id: string): CardMove | null {
  for (const { status, cards } of board.columns) {
    const position = cards.findIndex((card) => card.id === id);
    if (position !== -1) return { status, position };
  }
  return null;
}

/**
 * The context of the next waiting move of the same card. A waiting move is always newer, and the
 * first one found is the next: the moves settle in the order they were made.
 */
function findNextMove(
  queryClient: QueryClient,
  variables: MoveApplicationVariables,
): MoveContext | undefined {
  const next = queryClient
    .getMutationCache()
    .findAll({ mutationKey: moveMutationKey, status: 'pending' })
    .find(({ state }) => {
      const other = state.variables as MoveApplicationVariables | undefined;
      return other !== variables && other?.id === variables.id;
    });
  return next?.state.context as MoveContext | undefined;
}

/**
 * Whether the card has not been moved again since this move, saved or not. The mutation cache keeps
 * the settled moves in the order they were made, for longer than a toast stays.
 */
function isLatestMove(
  queryClient: QueryClient,
  variables: MoveApplicationVariables,
): boolean {
  const latest = queryClient
    .getMutationCache()
    .findAll({ mutationKey: moveMutationKey })
    .map(({ state }) => state.variables as MoveApplicationVariables | undefined)
    .findLast((other) => other?.id === variables.id);
  return latest === undefined || latest === variables;
}

function describeFailure(to: CardMove, from: CardMove | null): string {
  const target = APPLICATION_STATUS_LABELS[to.status];
  if (!from) return `The save to ${target} failed.`;
  if (from.status === to.status) {
    return "The new order wasn't saved, so it's back in its old place.";
  }
  return `The save to ${target} failed, so it's back in ${APPLICATION_STATUS_LABELS[from.status]}.`;
}
