import type { Mutation, QueryClient } from '@tanstack/react-query';
import { describeLoadFailure } from '../model/application-load';
import { applicationKeys } from './application.keys';
import type { ApplicationDetail } from './application.schema';
import type { Board, BoardCard } from './board.schema';

/**
 * The writes of applications: a stage move, a next-step save, a notes save, a contact add, edit or delete.
 * They share one mutation scope, so their requests go out one by one in the order they were
 * made, and one key prefix, so a pending write can be counted and found among the other mutations.
 */
export const applicationWriteKeys = {
  all: ['application-write'] as const,
  move: ['application-write', 'move'] as const,
  nextStep: ['application-write', 'next-step'] as const,
  notes: ['application-write', 'notes'] as const,
  delete: ['application-write', 'delete'] as const,
  contact: ['application-write', 'contact'] as const,
};

/** The scope of every application write: one request at a time, in the order of the calls. */
export const applicationWriteScope = { id: 'application-write' } as const;

/**
 * The variables every application write carries. The helpers below use `applicationId` to find the
 * pending writes of one application.
 */
export interface ApplicationWriteVariables {
  applicationId: string;
}

/**
 * Cancels the reads that a write is about to change, so an in-flight load cannot land after the
 * optimistic write and undo it. The cancel is not awaited, so the write happens in the same commit.
 */
export function cancelCachedReads(
  queryClient: QueryClient,
  applicationId: string,
): void {
  void queryClient.cancelQueries({ queryKey: applicationKeys.board() });
  // Exact: the history of the application has the detail key as a prefix, and its load must go on.
  void queryClient.cancelQueries({
    queryKey: applicationKeys.detail(applicationId),
    exact: true,
  });
}

/**
 * Sets fields of the cached application. Without a cached application nothing is written, and a
 * query that answered not found is left alone: a write would make it a success, and the page would
 * show the deleted application again.
 */
export function patchCachedApplication(
  queryClient: QueryClient,
  applicationId: string,
  patch: Partial<ApplicationDetail>,
): void {
  if (isApplicationNotFound(queryClient, applicationId)) return;
  queryClient.setQueryData<ApplicationDetail>(
    applicationKeys.detail(applicationId),
    (application) => application && { ...application, ...patch },
  );
}

/**
 * Sets fields of one card of the cached board, in place: the card keeps its stage and its place. The
 * id cannot change. A card that is not on the cached board, or a board that is not cached, is left
 * as it is.
 */
export function patchCachedCard(
  queryClient: QueryClient,
  cardId: string,
  patch: Omit<Partial<BoardCard>, 'id'>,
): void {
  queryClient.setQueryData<Board>(
    applicationKeys.board(),
    (board) =>
      board &&
      changeBoardCard(board, cardId, (card) => ({ ...card, ...patch })),
  );
}

/**
 * Removes one card from the cached board. The board has no position or count fields: a stage's
 * position is the index of its card in the column, so the cards after it move up by one, as the API
 * renumbers them, and the stages stay, even when empty.
 */
export function removeCachedCard(
  queryClient: QueryClient,
  cardId: string,
): void {
  queryClient.setQueryData<Board>(
    applicationKeys.board(),
    (board) => board && changeBoardCard(board, cardId, () => null),
  );
}

/**
 * Loads the board again after the last application write. Call it from `onSettled`: the write that
 * is settling is still pending there and counts as the one. Another write that is still waiting
 * keeps the board as it is, so an earlier load does not undo the writes that have not saved yet.
 */
export function reloadBoardAfterLastWrite(queryClient: QueryClient): void {
  if (countPendingWrites(queryClient) > 1) return;
  void queryClient.invalidateQueries({ queryKey: applicationKeys.board() });
}

/**
 * Loads one application again after the last write of it. A write of another application does not
 * hold it back. The same rule as `reloadBoardAfterLastWrite` applies to the settling write. The
 * prefix also reloads the history, on purpose.
 */
export function reloadApplicationAfterLastWrite(
  queryClient: QueryClient,
  applicationId: string,
): void {
  if (countPendingWrites(queryClient, applicationId) > 1) return;
  void queryClient.invalidateQueries({
    queryKey: applicationKeys.detail(applicationId),
  });
}

/**
 * Loads the contact list again after a write that changes it: a contact add, edit or delete, an
 * application delete, a stage move, or an edit of the company or role. Each of these writes calls it,
 * whether or not another write is pending. It is not gated like the board: a gated reload is skipped
 * while another write is pending, and that other write (such as a notes save) does not reload the
 * contact list itself, so the list would stay stale. The list is never written optimistically.
 *
 * A load that is running may have read the list before this write was saved. Without an observer,
 * invalidating joins that load, and it settles as fresh with the old list, so the running load is
 * cancelled first. The cancel keeps the cached list, if there is one, and the invalidation marks it
 * stale; a watched list then loads again at once. Neither call is awaited.
 */
export function reloadContactListAfterWrite(queryClient: QueryClient): void {
  void queryClient.cancelQueries({ queryKey: applicationKeys.contacts() });
  void queryClient.invalidateQueries({ queryKey: applicationKeys.contacts() });
}

/** Whether the cached application answered application-not-found on its last load. */
export function isApplicationNotFound(
  queryClient: QueryClient,
  applicationId: string,
): boolean {
  const error = queryClient.getQueryState(
    applicationKeys.detail(applicationId),
  )?.error;
  return error != null && describeLoadFailure(error) === 'not-found';
}

/** The pending application writes, of one application when an id is given. */
function countPendingWrites(
  queryClient: QueryClient,
  applicationId?: string,
): number {
  if (applicationId === undefined) {
    return queryClient.isMutating({ mutationKey: applicationWriteKeys.all });
  }
  return queryClient.isMutating({
    mutationKey: applicationWriteKeys.all,
    predicate: (mutation) => writeApplicationId(mutation) === applicationId,
  });
}

/** The application a mutation writes to, or undefined when its variables do not name one. */
function writeApplicationId(mutation: Mutation): string | undefined {
  const variables: unknown = mutation.state.variables;
  if (
    typeof variables !== 'object' ||
    variables === null ||
    !('applicationId' in variables)
  ) {
    return undefined;
  }
  return typeof variables.applicationId === 'string'
    ? variables.applicationId
    : undefined;
}

/**
 * The board with one card changed by `change`; `null` removes it. A board without the card is
 * returned as it is, so a write that finds nothing changes nothing.
 */
function changeBoardCard(
  board: Board,
  cardId: string,
  change: (card: BoardCard) => BoardCard | null,
): Board {
  const holdsCard = board.columns.some((column) =>
    column.cards.some((card) => card.id === cardId),
  );
  if (!holdsCard) return board;
  return {
    ...board,
    columns: board.columns.map((column) => {
      if (!column.cards.some((card) => card.id === cardId)) return column;
      const cards = column.cards.flatMap((card) => {
        if (card.id !== cardId) return [card];
        const next = change(card);
        return next ? [next] : [];
      });
      return { ...column, cards };
    }),
  };
}
