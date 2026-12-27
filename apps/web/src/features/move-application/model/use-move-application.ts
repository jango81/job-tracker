import {
  useMutation,
  useMutationState,
  useQueryClient,
  type Mutation,
  type QueryClient,
} from '@tanstack/react-query';
import { useReducer } from 'react';
import {
  APPLICATION_STATUS_LABELS,
  applicationKeys,
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  describeLoadFailure,
  patchCachedApplication,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  reloadContactListAfterWrite,
  type Application,
  type ApplicationStatus,
  type ApplicationWriteVariables,
  type Board,
  type CardMoveState,
} from '@/entities/application';
import { getSessionEpoch, toErrorLogContext } from '@/shared/api';
import { logger } from '@/shared/lib';
import { useToast } from '@/shared/ui';
import { moveApplication } from '../api/move-application';
import type { CardMove } from './card-move';
import { moveCardLocally } from './move-card-locally';
import { useRolledBackCards } from './use-rolled-back-cards';

/** A card and the place it goes to on the full board. */
export interface MoveApplicationVariables extends CardMove {
  id: string;
  /** Names the card in the failure toast. */
  company: string;
}

/** A move as the mutation carries it: the application it writes to, and the toast's company name. */
interface MoveWrite extends ApplicationWriteVariables, CardMove {
  company: string;
}

/** The cards whose last move still shows, by card id. The other cards are not in it. */
export type CardMoveStates = ReadonlyMap<string, CardMoveState>;

export interface MoveApplication {
  move: (move: MoveApplicationVariables) => void;
  moveStates: CardMoveStates;
}

interface MoveContext {
  /**
   * The place to put the card back to, or null when it was not on the cached board. It is where the
   * card was before the move; when an earlier move of the card fails, that move hands its own over.
   */
  from: CardMove | null;
  /**
   * The stage the cached application had before the move, or null when it was not cached. It is set
   * only where the application is cached, and it is handed over like `from`.
   */
  fromStatus: ApplicationStatus | null;
  /** The token session of the move. An answer that comes after it ended must change nothing. */
  epoch: number;
}

/**
 * Moves a card: the cached board and the cached application change at once, the request follows, and
 * a failure puts the card back and offers a retry.
 *
 * Call it in the component that shows the card: the board (which calls `useBoard`) or the detail page.
 * TanStack Query tells its observers about a cache write a moment later, so on its own a drop would
 * paint the old order first (dnd kit has already removed its transforms) and the new order after it.
 * The returned `move` therefore also renders the calling component, and the new order is in the same
 * commit as the drop.
 *
 * The moves share the application write scope: each changes the cache at once, but the requests go
 * out one by one, in the order of the drops, because the position of a move assumes that the ones
 * before it are saved. When one of them fails, a later card can land one slot off; the board load
 * after the last move then shows the order of the server.
 *
 * A card is `saving` while a move of it runs or waits, and `rolled-back` for a moment after it was put
 * back.
 */
export function useMoveApplication(): MoveApplication {
  const queryClient = useQueryClient();
  const toast = useToast();
  const rolledBack = useRolledBackCards();
  // Only the ids, so the board renders when a move starts or settles and not on its other changes.
  const savingIds = useMutationState({
    filters: { mutationKey: applicationWriteKeys.move, status: 'pending' },
    select: ({ state }) =>
      (state.variables as MoveWrite | undefined)?.applicationId,
  });
  const [, renderNow] = useReducer((count: number) => count + 1, 0);

  const { mutate } = useMutation<void, Error, MoveWrite, MoveContext>({
    mutationKey: applicationWriteKeys.move,
    scope: applicationWriteScope,
    // Offline, a move fails at once and the card goes back. The default would hold the request
    // until the connection returns, and a reload would lose it without a word.
    networkMode: 'always',
    mutationFn: ({ applicationId, status, position }) =>
      moveApplication(applicationId, { status, position }),
    // Nothing is awaited here: the cache must change before `mutate` returns. The cancel still
    // works, because it stops a running load before the write below.
    onMutate: ({ applicationId, status, position }) => {
      cancelCachedReads(queryClient, applicationId);
      rolledBack.clear(applicationId);
      const board = queryClient.getQueryData<Board>(applicationKeys.board());
      const application = queryClient.getQueryData<Application>(
        applicationKeys.detail(applicationId),
      );
      writeMove(queryClient, applicationId, { status, position });
      patchCachedApplication(queryClient, applicationId, { status });
      return {
        from: board ? findPlace(board, applicationId) : null,
        fromStatus: application?.status ?? null,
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
        // A start this move did not know (the card or the application was not cached yet) must not
        // overwrite the one the newer move knows. An older known start still wins.
        next.from = context.from ?? next.from;
        next.fromStatus = context.fromStatus ?? next.fromStatus;
        return;
      }

      const { from, fromStatus, epoch } = context;
      // Only this card goes back. A snapshot of the board would also undo the moves of other cards
      // that are still being saved. The cached application gets its stage back, and only that.
      if (from) {
        writeMove(queryClient, variables.applicationId, from);
        rolledBack.show(variables.applicationId);
      }
      // A deleted application gets no Retry, since it would find nothing. Its stage still goes back,
      // because the reload can fail and leave the page as it is. patchCachedApplication skips a
      // query that answered not found.
      const gone = describeLoadFailure(error) === 'not-found';
      if (fromStatus) {
        patchCachedApplication(queryClient, variables.applicationId, {
          status: fromStatus,
        });
      }
      toast.show({
        tone: 'error',
        title: `Couldn't move ${variables.company}.`,
        description: gone
          ? 'This application no longer exists.'
          : describeFailure(variables, from, fromStatus),
        action: gone
          ? undefined
          : {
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
    onSettled: (_data, _error, variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      // Only the last write loads the board again: an earlier load would undo the writes still
      // waiting. The move that settles is counted too.
      reloadBoardAfterLastWrite(queryClient);
      // Only the last write of this application reloads it: a write of another card does not hold
      // it back.
      reloadApplicationAfterLastWrite(queryClient, variables.applicationId);
      // Not gated: the stage shown in the contact list changed, even if a notes save waits.
      reloadContactListAfterWrite(queryClient);
    },
  });

  const moveStates = new Map<string, CardMoveState>();
  for (const id of savingIds) {
    if (id !== undefined) moveStates.set(id, 'saving');
  }
  // After the saving cards: a move still counts as pending while its failure is handled. A newer
  // move has already removed the mark.
  for (const id of rolledBack.ids) moveStates.set(id, 'rolled-back');

  return {
    move: ({ id, company, status, position }) => {
      mutate({ applicationId: id, company, status, position });
      renderNow();
    },
    moveStates,
  };
}

function writeMove(queryClient: QueryClient, id: string, move: CardMove): void {
  queryClient.setQueryData<Board>(
    applicationKeys.board(),
    (board) => board && moveCardLocally(board, id, move),
  );
}

function isMoveOf(mutation: Mutation, id: string): boolean {
  return (
    (mutation.state.variables as MoveWrite | undefined)?.applicationId === id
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
  variables: MoveWrite,
): MoveContext | undefined {
  const next = queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.move, status: 'pending' })
    .find((mutation) => {
      const other = mutation.state.variables as MoveWrite | undefined;
      return other !== variables && isMoveOf(mutation, variables.applicationId);
    });
  return next?.state.context as MoveContext | undefined;
}

/**
 * Whether the card has not been moved again since this move, saved or not. The mutation cache keeps
 * the settled moves in the order they were made, for longer than a toast stays.
 */
function isLatestMove(queryClient: QueryClient, variables: MoveWrite): boolean {
  const latest = queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.move })
    .map(({ state }) => state.variables as MoveWrite | undefined)
    .findLast((other) => other?.applicationId === variables.applicationId);
  return latest === undefined || latest === variables;
}

/**
 * The toast text. The hook serves the board and the detail page, so it cannot tell which stage is on
 * screen when the board place and the cached application are both known and differ: the text then
 * names no previous stage. When they agree, or only one is known, the stage is named as before.
 */
function describeFailure(
  to: CardMove,
  from: CardMove | null,
  fromStatus: ApplicationStatus | null,
): string {
  const target = APPLICATION_STATUS_LABELS[to.status];
  const generic = `The save to ${target} failed.`;
  const boardStatus = from?.status ?? null;
  if (
    boardStatus !== null &&
    fromStatus !== null &&
    boardStatus !== fromStatus
  ) {
    return generic;
  }
  const known = boardStatus ?? fromStatus;
  if (known === null) return generic;
  if (known === to.status) {
    // A move inside one stage is only known from the board, where the card has a place.
    return from === null
      ? generic
      : "The new order wasn't saved, so it's back in its old place.";
  }
  return `The save to ${target} failed, so it's back in ${APPLICATION_STATUS_LABELS[known]}.`;
}
