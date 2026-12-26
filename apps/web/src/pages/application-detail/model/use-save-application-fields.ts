import {
  useMutation,
  useQueryClient,
  type Mutation,
  type MutationKey,
  type QueryClient,
} from '@tanstack/react-query';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import {
  applicationKeys,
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

/** The application fields a save can send. */
const SAVABLE_FIELDS = ['nextStepAt', 'nextStepLabel', 'notes'] as const;
export type SavableField = (typeof SAVABLE_FIELDS)[number];

/** The fields the board card holds. Every other savable field is detail only. */
const BOARD_CARD_FIELDS = ['nextStepAt', 'nextStepLabel'] as const;
type BoardCardField = (typeof BOARD_CARD_FIELDS)[number];

const GONE_MESSAGE = 'This application no longer exists.';

/**
 * The fields of one save. A field that is not in the object is not sent and not written; `null` clears
 * it. The API's `PATCH` takes the same fields.
 */
export type SavePatch<F extends SavableField> = Partial<
  Pick<ApplicationFields, F>
>;

/**
 * The data of one kind of save: its mutation key, its fields and its texts. It holds no behaviour: the
 * rules are the same for every kind.
 */
export interface SaveFieldsConfig<F extends SavableField> {
  /**
   * The mutation key of the kind. Save kinds must not share fields: hand-over and Retry only consider
   * saves of the same mutation key.
   */
  mutationKey: MutationKey;
  /** The fields this kind sends. */
  fields: readonly F[];
  /** The title of the failure toast. */
  failedTitle: string;
  /** The description of the failure toast for a failure that is not a network or rate limit one. */
  failedMessage: string;
  /** The log event of a failed save. */
  logEvent: string;
  /**
   * Milliseconds the failure toast stays. Undefined keeps the toast default; `Infinity` keeps it until
   * it is dismissed.
   */
  failureToastDuration?: number;
}

export interface FieldsSave<F extends SavableField> {
  /** Sends the given fields. Nothing is awaited: the cache changes in the same commit. */
  save: (patch: SavePatch<F>) => void;
  /**
   * Sets the polite announcement. The text is cleared first, so the same text is announced again.
   */
  announce: (text: string) => void;
  /** The text of the last announcement, for a polite live region. */
  announcement: string;
}

/** Values of fields: the fields of a sent save, or the start values to put back. */
type FieldValues = SavePatch<SavableField>;

interface FieldsWrite extends ApplicationWriteVariables {
  patch: FieldValues;
}

interface FieldsContext {
  /**
   * The values of the sent fields before this save, or the fields that were not known. When an
   * earlier save of the same application fails while this one waits, that save hands its own start
   * over here, so a failure of this save goes back to the value before the first of them.
   */
  from: FieldValues;
  /** The token session of the save. An answer that comes after it ended must change nothing. */
  epoch: number;
}

type ToastApi = ReturnType<typeof useToast>;

/**
 * Saves some fields of one application (`PATCH` with only those fields). The save is optimistic: the
 * detail shows the new fields at once, and so does the board card for the fields that the card holds.
 * A failure puts back only the fields this save sent, so a stage move made meanwhile stays as it is.
 *
 * It shares the application write scope with the moves and the delete, so the requests go out one by
 * one in the order of the calls, and only the last write loads the board and the application again.
 * It does not merge the answer into the cache: the answer carries a stage that a waiting move may have
 * changed already.
 *
 * The hook is called by a page, which keeps it while the page is shown. The toast and the retry work
 * after the page is left, as with the moves.
 */
export function useSaveApplicationFields<F extends SavableField>(
  applicationId: string,
  config: SaveFieldsConfig<F>,
): FieldsSave<F> {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [announcement, setAnnouncement] = useState('');

  const { mutate } = useMutation<void, Error, FieldsWrite, FieldsContext>({
    mutationKey: config.mutationKey,
    scope: applicationWriteScope,
    // Offline, a save fails at once and the toast says so. The default would hold the request until
    // the connection returns, and the detail would show a value that never reached the server.
    networkMode: 'always',
    mutationFn: async ({ applicationId: id, patch }) => {
      await updateApplication(id, patch);
    },
    // Nothing is awaited here: the cache must change before `mutate` returns.
    onMutate: ({ applicationId: id, patch }) =>
      startOptimisticSave(queryClient, id, config.fields, patch),
    onError: (error, variables, context): void =>
      handleSaveFailure({
        queryClient,
        toast,
        config,
        error,
        variables,
        context,
        mutate,
      }),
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
 * Cancels the reads the save changes, writes its fields to the cache and returns the context that a
 * failure needs. Nothing is awaited, so the cache changes in the same commit as the caller.
 */
function startOptimisticSave(
  queryClient: QueryClient,
  applicationId: string,
  fields: readonly SavableField[],
  patch: FieldValues,
): FieldsContext {
  cancelCachedReads(queryClient, applicationId);
  const from = readStart(queryClient, applicationId, fields, patch);
  writeFields(queryClient, applicationId, patch);
  return { from, epoch: getSessionEpoch() };
}

interface FailureArgs {
  queryClient: QueryClient;
  toast: ToastApi;
  config: SaveFieldsConfig<SavableField>;
  error: unknown;
  variables: FieldsWrite;
  context: FieldsContext | undefined;
  mutate: (variables: FieldsWrite) => void;
}

/**
 * Rolls back the fields of a failed save, logs the failure and tells the user. Retry is offered only
 * when no later save of the same kind waits and the application still exists.
 */
function handleSaveFailure({
  queryClient,
  toast,
  config,
  error,
  variables,
  context,
  mutate,
}: FailureArgs): void {
  // The cache was cleared with the session: it may already belong to another user.
  if (context?.epoch !== getSessionEpoch()) return;
  logRequestFailure(config.logEvent, error);
  const later = laterSaves(queryClient, config.mutationKey, variables);
  const restored = rollBackFields(
    queryClient,
    variables.applicationId,
    config.fields,
    context.from,
    later,
  );
  if (Object.keys(restored).length === 0) return;

  // A deleted application gets no Retry, since it would find nothing.
  const gone = describeLoadFailure(error) === 'not-found';
  // Retry would send fields that a later save may send, so it is left out rather than made to guess.
  const retry =
    gone || later.length > 0
      ? undefined
      : retryFailedSave(
          queryClient,
          config.mutationKey,
          variables,
          mutate,
          context.epoch,
        );
  showFailure(
    toast,
    config,
    gone ? GONE_MESSAGE : describeRequestFailure(error, config.failedMessage),
    retry,
  );
}

/**
 * The Retry of a failed save. The toast outlives the session that showed it, and an old toast must not
 * send an old value over a newer save, so both are checked when the button is pressed.
 */
function retryFailedSave(
  queryClient: QueryClient,
  mutationKey: MutationKey,
  variables: FieldsWrite,
  mutate: (variables: FieldsWrite) => void,
  epoch: number,
): () => void {
  return () => {
    if (epoch !== getSessionEpoch()) return;
    if (isLatestSave(queryClient, mutationKey, variables)) mutate(variables);
  };
}

/**
 * The values the sent fields have now: the cached application, else the cached board card. A field
 * that neither holds is left out, so a failure does not write it.
 */
function readStart(
  queryClient: QueryClient,
  applicationId: string,
  fields: readonly SavableField[],
  patch: FieldValues,
): FieldValues {
  const from: FieldValues = {};
  for (const field of fields) {
    if (!(field in patch)) continue;
    const start = startValue(queryClient, applicationId, field);
    if (start !== undefined) from[field] = start;
  }
  return from;
}

/** The value of one field now, or `undefined` when no cache holds it. */
function startValue(
  queryClient: QueryClient,
  applicationId: string,
  field: SavableField,
): string | null | undefined {
  const application = queryClient.getQueryData<Application>(
    applicationKeys.detail(applicationId),
  );
  if (application !== undefined) return application[field];
  if (!isBoardCardField(field)) return undefined;
  return findBoardCard(
    queryClient.getQueryData<Board>(applicationKeys.board()),
    applicationId,
  )?.[field];
}

function findBoardCard(
  board: Board | undefined,
  applicationId: string,
): BoardCard | undefined {
  return board?.columns
    .flatMap((column) => column.cards)
    .find((card) => card.id === applicationId);
}

/** Whether the board card holds the field. */
function isBoardCardField(field: SavableField): field is BoardCardField {
  return (BOARD_CARD_FIELDS as readonly SavableField[]).includes(field);
}

/**
 * Writes the given fields to the cached application and, for the fields the card holds, to its board
 * card. Nothing is written to the card for a field it does not hold.
 */
function writeFields(
  queryClient: QueryClient,
  applicationId: string,
  values: FieldValues,
): void {
  if (Object.keys(values).length === 0) return;
  patchCachedApplication(queryClient, applicationId, values);
  const card = boardCardPart(values);
  if (Object.keys(card).length > 0) {
    patchCachedCard(queryClient, applicationId, card);
  }
}

/** The part of the values that the board card holds. */
function boardCardPart(values: FieldValues): Omit<Partial<BoardCard>, 'id'> {
  const card: Omit<Partial<BoardCard>, 'id'> = {};
  for (const field of BOARD_CARD_FIELDS) {
    if (field in values) card[field] = values[field];
  }
  return card;
}

/**
 * Puts back the start of each field that the failed save sent. A field that a later waiting save of
 * the same kind also sends is handed to that save instead. Returns the fields that went back now.
 */
function rollBackFields(
  queryClient: QueryClient,
  applicationId: string,
  fields: readonly SavableField[],
  start: FieldValues,
  later: Mutation[],
): FieldValues {
  const restore: FieldValues = {};
  for (const field of fields) {
    const value = start[field];
    if (value === undefined) continue;
    const holder = later.find((mutation) => sendsField(mutation, field));
    if (holder === undefined) {
      restore[field] = value;
    } else {
      handOverField(holder, field, value);
    }
  }
  writeFields(queryClient, applicationId, restore);
  return restore;
}

/** Shows the failure toast, with Retry when it is given. */
function showFailure(
  toast: ToastApi,
  config: SaveFieldsConfig<SavableField>,
  description: string,
  retry: (() => void) | undefined,
): void {
  toast.show({
    tone: 'error',
    title: config.failedTitle,
    description,
    duration: config.failureToastDuration,
    action: retry ? { label: 'Retry', onClick: retry } : undefined,
  });
}

/**
 * The saves of the application of the same kind that were made after `failed` and still wait, in the
 * order they were made. An earlier save is not one of them: its answer comes first, and its values are
 * already in the failed save's start.
 */
function laterSaves(
  queryClient: QueryClient,
  mutationKey: MutationKey,
  failed: FieldsWrite,
): Mutation[] {
  const pending = queryClient
    .getMutationCache()
    .findAll({ mutationKey, status: 'pending' });
  const index = pending.findIndex(
    (mutation) => mutation.state.variables === failed,
  );
  if (index === -1) return [];
  return pending
    .slice(index + 1)
    .filter(
      (mutation) =>
        (mutation.state.variables as FieldsWrite | undefined)?.applicationId ===
        failed.applicationId,
    );
}

/** Whether the save sends the field. */
function sendsField(mutation: Mutation, field: SavableField): boolean {
  const write = mutation.state.variables as FieldsWrite | undefined;
  return write !== undefined && field in write.patch;
}

/** Gives a waiting save the start of one field that a failed save changed. */
function handOverField(
  mutation: Mutation,
  field: SavableField,
  start: string | null,
): void {
  const context = mutation.state.context as FieldsContext | undefined;
  if (context !== undefined) context.from[field] = start;
}

/**
 * Whether no later save of the application of the same kind has been made since this one, saved or
 * not. The mutation cache keeps the settled saves in the order they were made.
 */
function isLatestSave(
  queryClient: QueryClient,
  mutationKey: MutationKey,
  variables: FieldsWrite,
): boolean {
  const latest = queryClient
    .getMutationCache()
    .findAll({ mutationKey })
    .map(({ state }) => state.variables as FieldsWrite | undefined)
    .findLast((other) => other?.applicationId === variables.applicationId);
  return latest === undefined || latest === variables;
}
