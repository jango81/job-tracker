import {
  useMutation,
  useQueryClient,
  type Mutation,
  type QueryClient,
} from '@tanstack/react-query';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import {
  applicationKeys,
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  describeLoadFailure,
  patchCachedApplication,
  patchCachedCard,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  updateApplication,
  type Application,
  type ApplicationFields,
  type ApplicationWriteVariables,
  type Board,
  type BoardCard,
} from '@/entities/application';
import { getSessionEpoch } from '@/shared/api';
import { useToast } from '@/shared/ui';
import { describeRequestFailure, logRequestFailure } from './request-failure';

const FAILED_TITLE = "Couldn't save the next step.";
const FAILED_MESSAGE = 'The save failed, so the next step is back as it was.';
const GONE_MESSAGE = 'This application no longer exists.';

/**
 * The next step fields of a save. A field that is not in the object is not sent and not written; `null`
 * clears it. The API's `PATCH` takes the same fields.
 */
export type NextStepPatch = Partial<
  Pick<ApplicationFields, 'nextStepAt' | 'nextStepLabel'>
>;

interface NextStepWrite extends ApplicationWriteVariables {
  patch: NextStepPatch;
}

interface NextStepContext {
  /**
   * The values of the sent fields before this save, or the fields that were not known. When an
   * earlier save of the same application fails while this one waits, that save hands its own start
   * over here, so a failure of this save goes back to the value before the first of them.
   */
  from: NextStepPatch;
  /** The token session of the save. An answer that comes after it ended must change nothing. */
  epoch: number;
}

export interface NextStepSave {
  /** Sends the given next step fields. Nothing is awaited: the cache changes in the same commit. */
  save: (patch: NextStepPatch) => void;
  /**
   * Sets the polite announcement. The text is cleared first, so the same text is announced again.
   */
  announce: (text: string) => void;
  /** The text of the last announcement, for a polite live region. */
  announcement: string;
}

/**
 * Saves the next step of one application (`PATCH` with only the next step fields). The save is
 * optimistic: the detail and its board card show the new fields at once, and a failure puts back only
 * the fields this save sent, so a stage move made meanwhile stays as it is.
 *
 * It shares the application write scope with the moves and the delete, so the requests go out one by
 * one in the order of the calls, and only the last write loads the board and the application again.
 * It does not merge the answer into the cache: the answer carries a stage that a waiting move may have
 * changed already.
 *
 * The hook is called by the detail page, which keeps it while the page is shown. The toast and the
 * retry work after the page is left, as with the moves.
 */
export function useSaveNextStep(applicationId: string): NextStepSave {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [announcement, setAnnouncement] = useState('');

  const { mutate } = useMutation<void, Error, NextStepWrite, NextStepContext>({
    mutationKey: applicationWriteKeys.nextStep,
    scope: applicationWriteScope,
    // Offline, a save fails at once and the toast says so. The default would hold the request until
    // the connection returns, and the detail would show a value that never reached the server.
    networkMode: 'always',
    mutationFn: async ({ applicationId: id, patch }) => {
      await updateApplication(id, patch);
    },
    // Nothing is awaited here: the cache must change before `mutate` returns.
    onMutate: ({ applicationId: id, patch }) => {
      cancelCachedReads(queryClient, id);
      const from = readStart(queryClient, id, patch);
      patchCachedApplication(queryClient, id, patch);
      patchCachedCard(queryClient, id, patch);
      return { from, epoch: getSessionEpoch() };
    },
    onError: (error, variables, context) => {
      // The cache was cleared with the session: it may already belong to another user.
      if (context?.epoch !== getSessionEpoch()) return;
      logRequestFailure('next step save failed', error);
      // Field by field: a field that a later waiting save of the application also sends is left to
      // that save, which gets this save's start for the field, so its own failure goes back past this
      // one. Any other field goes back now. Only the saves made after this one count.
      const later = laterSaves(queryClient, variables);
      const restore: NextStepPatch = {};
      for (const field of NEXT_STEP_FIELDS) {
        const start = context.from[field];
        if (start === undefined) continue;
        const holder = later.find((mutation) => sendsField(mutation, field));
        if (holder === undefined) {
          restore[field] = start;
        } else {
          handOverField(holder, field, start);
        }
      }
      if (Object.keys(restore).length === 0) return;

      // A deleted application gets no Retry, since it would find nothing. The fields go back anyway:
      // patchCachedApplication skips a query that answered not found.
      const gone = describeLoadFailure(error) === 'not-found';
      putBack(queryClient, variables.applicationId, restore);
      const { epoch } = context;
      // Retry is offered only when no later save is waiting: it would send fields that a later save
      // may send, so it is left out rather than made to guess.
      const retryable = !gone && later.length === 0;
      toast.show({
        tone: 'error',
        title: FAILED_TITLE,
        description: gone
          ? GONE_MESSAGE
          : describeRequestFailure(error, FAILED_MESSAGE),
        action: retryable
          ? {
              label: 'Retry',
              onClick: () => {
                // The toast outlives the session that showed it.
                if (epoch !== getSessionEpoch()) return;
                // An old toast must not send an old value over a newer save.
                if (isLatestSave(queryClient, variables)) mutate(variables);
              },
            }
          : undefined,
      });
    },
    onSettled: (_data, _error, variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      // Only the last write loads the board and the application again, as with the moves.
      reloadBoardAfterLastWrite(queryClient);
      reloadApplicationAfterLastWrite(queryClient, variables.applicationId);
    },
  });

  return {
    save: (patch) => mutate({ applicationId, patch }),
    announce: (text) => {
      // The clear is committed first, so a repeated text is a change for the live region.
      flushSync(() => setAnnouncement(''));
      setAnnouncement(text);
    },
    announcement,
  };
}

/**
 * The values the sent fields have now: the cached application, else the cached board card. A field
 * that neither holds is left out, so a failure does not write it.
 */
function readStart(
  queryClient: QueryClient,
  applicationId: string,
  patch: NextStepPatch,
): NextStepPatch {
  const application = queryClient.getQueryData<Application>(
    applicationKeys.detail(applicationId),
  );
  const source: Pick<Application, 'nextStepAt' | 'nextStepLabel'> | undefined =
    application ??
    findBoardCard(
      queryClient.getQueryData<Board>(applicationKeys.board()),
      applicationId,
    );
  const from: NextStepPatch = {};
  if (source === undefined) return from;
  if ('nextStepAt' in patch) from.nextStepAt = source.nextStepAt;
  if ('nextStepLabel' in patch) from.nextStepLabel = source.nextStepLabel;
  return from;
}

function findBoardCard(
  board: Board | undefined,
  applicationId: string,
): BoardCard | undefined {
  return board?.columns
    .flatMap((column) => column.cards)
    .find((card) => card.id === applicationId);
}

/** Writes the given fields back to the cached application and its board card. */
function putBack(
  queryClient: QueryClient,
  applicationId: string,
  from: NextStepPatch,
): void {
  if (Object.keys(from).length === 0) return;
  patchCachedApplication(queryClient, applicationId, from);
  patchCachedCard(queryClient, applicationId, from);
}

const NEXT_STEP_FIELDS = ['nextStepAt', 'nextStepLabel'] as const;
type NextStepField = (typeof NEXT_STEP_FIELDS)[number];

/**
 * The saves of the application that were made after `failed` and still wait, in the order they were made.
 * An earlier save is not one of them: its answer comes first, and its values are already in the failed
 * save's start.
 */
function laterSaves(
  queryClient: QueryClient,
  failed: NextStepWrite,
): Mutation[] {
  const pending = queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.nextStep, status: 'pending' });
  const index = pending.findIndex(
    (mutation) => mutation.state.variables === failed,
  );
  if (index === -1) return [];
  return pending
    .slice(index + 1)
    .filter(
      (mutation) =>
        (mutation.state.variables as NextStepWrite | undefined)
          ?.applicationId === failed.applicationId,
    );
}

/** Whether the save sends the field. */
function sendsField(mutation: Mutation, field: NextStepField): boolean {
  const write = mutation.state.variables as NextStepWrite | undefined;
  return write !== undefined && field in write.patch;
}

/** Gives a waiting save the start of one field that a failed save changed. */
function handOverField(
  mutation: Mutation,
  field: NextStepField,
  start: string | null,
): void {
  const context = mutation.state.context as NextStepContext | undefined;
  if (context !== undefined) context.from[field] = start;
}

/**
 * Whether no later save of the application has been made since this one, saved or not. The mutation
 * cache keeps the settled saves in the order they were made.
 */
function isLatestSave(
  queryClient: QueryClient,
  variables: NextStepWrite,
): boolean {
  const latest = queryClient
    .getMutationCache()
    .findAll({ mutationKey: applicationWriteKeys.nextStep })
    .map(({ state }) => state.variables as NextStepWrite | undefined)
    .findLast((other) => other?.applicationId === variables.applicationId);
  return latest === undefined || latest === variables;
}
