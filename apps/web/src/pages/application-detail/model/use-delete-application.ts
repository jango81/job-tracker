import {
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useNavigation } from 'react-router';
import {
  applicationKeys,
  applicationWriteKeys,
  applicationWriteScope,
  boardPathForStage,
  DEFAULT_STAGE,
  deleteApplication,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  reloadContactListAfterWrite,
  removeCachedCard,
  type ApplicationWriteVariables,
  type Application,
  type ApplicationStatus,
  type Board,
} from '@/entities/application';
import { getSessionEpoch, ProblemDetailsError } from '@/shared/api';
import { useToast } from '@/shared/ui';
import { describeRequestFailure, logRequestFailure } from './request-failure';

const FAILED_MESSAGE = 'We could not delete the application. Try again.';

/** The variables of a delete. The company names the application in the success toast. */
interface DeleteVariables extends ApplicationWriteVariables {
  company: string;
}

interface DeleteContext {
  /** The token session of the delete. An answer that comes after it ended changes nothing. */
  epoch: number;
}

export interface ApplicationDelete {
  /** Sends the delete. Does nothing while one runs or after one succeeded (no double submission). */
  remove: () => void;
  /** True while the delete runs or waits, and after it succeeded: the Delete button stays busy. */
  locked: boolean;
  /** The message of the last failed delete, or null. It clears when a new delete starts. */
  failure: string | null;
  /** Whether the delete succeeded. A ref read, so it is right even after the page has unmounted. */
  wasDeleted: () => boolean;
  /**
   * Whether a delete was sent and has not failed. A ref read, set in the same task as the press, so a
   * close in that task is refused too; `locked` only follows the observer notification, a task later.
   */
  isBusy: () => boolean;
}

/**
 * Deletes the application. It is not optimistic: the dialog waits for the server, and a failure keeps
 * the application on the page with the message, so the user can try again.
 *
 * The success side effects are options of the mutation, not of `mutate`, so they run even when the
 * page was left while the delete was pending. On success the card leaves the cached board, and the
 * board is loaded again after the last write. The detail and the history are removed from the cache
 * when the page is gone: loading them again would answer not found. If the page is still there, it
 * goes to the board of the stage the application was in, with `replace`, so Back does not return to
 * the deleted application.
 *
 * A failure reloads the board and the application as well: a stage move that was waiting behind the
 * delete settled while the delete was pending, and its own reload was held back for the delete.
 *
 * The delete waits in the application write scope, so a stage move that was made before it is saved
 * first. A 404 `application-not-found` counts as a success: the application is gone either way.
 */
export function useDeleteApplication({
  id,
  company,
}: {
  id: string;
  company: string;
}): ApplicationDelete {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const toast = useToast();
  // The token session the page was shown in. A failure of an older session is not shown.
  const [mountedIn] = useState(getSessionEpoch);
  // Set on the first press, cleared by a failure: a second press before the re-render is ignored.
  const requested = useRef(false);
  const deleted = useRef(false);
  // The page is shown. Set in an effect, so a StrictMode mount and unmount leave it true.
  const onPage = useRef(false);
  const navigationIdle = useRef(true);

  useEffect(() => {
    navigationIdle.current = navigation.state === 'idle';
  }, [navigation.state]);

  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
      // A delete that succeeded while the page was shown is removed with the page. Removing it earlier
      // would make the query load again, and the answer would be not found. Its success is forgotten
      // too, so a page opened later for the same application does not take it for its own delete.
      if (deleted.current) {
        queryClient.removeQueries({ queryKey: applicationKeys.detail(id) });
        forgetSucceededDeletes(queryClient, id);
      }
    };
  }, [queryClient, id]);

  const mutation = useMutation<void, Error, DeleteVariables, DeleteContext>({
    mutationKey: applicationWriteKeys.delete,
    scope: applicationWriteScope,
    // Offline, the delete fails at once and the dialog shows it. The default would hold the request
    // until the connection returns, and the dialog would stay busy without a word.
    networkMode: 'always',
    mutationFn: async ({ applicationId }) => {
      try {
        await deleteApplication(applicationId);
      } catch (error: unknown) {
        if (!isAlreadyDeleted(error)) throw error;
      }
    },
    onMutate: () => ({ epoch: getSessionEpoch() }),
    onError: (error, { applicationId }, context) => {
      // Once per failed request, and the next press may try again.
      requested.current = false;
      logRequestFailure('application delete failed', error);
      // The cache was cleared with the session: nothing is reloaded for a session that ended.
      if (context?.epoch !== getSessionEpoch()) return;
      // This write still counts as pending here, so the reloads run for the last write, as on success.
      reloadBoardAfterLastWrite(queryClient);
      reloadApplicationAfterLastWrite(queryClient, applicationId);
      reloadContactListAfterWrite(queryClient);
    },
    onSuccess: (_data, { applicationId, company: deletedCompany }, context) => {
      // The cache was cleared with the session: it may belong to another user now.
      if (context.epoch !== getSessionEpoch()) return;
      deleted.current = true;
      // Read before the card leaves the board: the stage the application was in.
      const stage = stageOf(queryClient, applicationId);
      // A board load that is running may hold the card; it must not land after the removal.
      void queryClient.cancelQueries({ queryKey: applicationKeys.board() });
      removeCachedCard(queryClient, applicationId);
      reloadBoardAfterLastWrite(queryClient);
      // Before the early return below: a page that was left still changes the contact list.
      reloadContactListAfterWrite(queryClient);
      if (!onPage.current) {
        // Left before the answer: nothing shows this application now. A page that was opened again
        // meanwhile still shows its detail, so that query is loaded again and answers not found.
        queryClient.removeQueries({
          queryKey: applicationKeys.detail(applicationId),
          type: 'inactive',
        });
        void queryClient.invalidateQueries({
          queryKey: applicationKeys.detail(applicationId),
          type: 'active',
        });
        // This delete still shows as pending here: its success is recorded after this callback, so it is
        // found by its context, the object that `onMutate` returned.
        forgetDelete(queryClient, context);
        return;
      }
      toast.show({ title: `Deleted ${deletedCompany}.` });
      // Another navigation in progress leaves the page on its own; this one must not replace it.
      if (navigationIdle.current) {
        navigate(boardPathForStage(stage), { replace: true });
      }
    },
  });

  return {
    remove: () => {
      if (requested.current) return;
      requested.current = true;
      mutation.mutate({ applicationId: id, company });
    },
    locked: mutation.isPending || mutation.isSuccess,
    failure:
      mutation.isError && mountedIn === getSessionEpoch()
        ? describeRequestFailure(mutation.error, FAILED_MESSAGE)
        : null,
    wasDeleted: () => deleted.current,
    isBusy: () => requested.current,
  };
}

/**
 * Whether a delete of this application is pending, or has succeeded on the page that shows it. The
 * detail page uses it to ignore a not-found answer while the application is being deleted: a reload
 * of a queued move, or a refetch, can find it gone before the page leaves. A success is forgotten
 * when its page leaves, so a page opened later for the same application does not hide not found.
 */
export function useIsDeleting(applicationId: string): boolean {
  const deletes = useMutationState({
    filters: { mutationKey: applicationWriteKeys.delete },
    select: ({ state }) => ({
      status: state.status,
      variables: state.variables,
    }),
  });
  return deletes.some(
    ({ status, variables }) =>
      (status === 'pending' || status === 'success') &&
      isDeleteOf(variables, applicationId),
  );
}

function isDeleteOf(variables: unknown, applicationId: string): boolean {
  return (
    typeof variables === 'object' &&
    variables !== null &&
    'applicationId' in variables &&
    variables.applicationId === applicationId
  );
}

/** Removes the delete that returned `context` from the mutation cache. */
function forgetDelete(queryClient: QueryClient, context: DeleteContext): void {
  const cache = queryClient.getMutationCache();
  for (const mutation of cache.findAll({
    mutationKey: applicationWriteKeys.delete,
  })) {
    if (mutation.state.context === context) cache.remove(mutation);
  }
}

/** Removes the succeeded deletes of one application from the mutation cache. */
function forgetSucceededDeletes(
  queryClient: QueryClient,
  applicationId: string,
): void {
  const cache = queryClient.getMutationCache();
  for (const mutation of cache.findAll({
    mutationKey: applicationWriteKeys.delete,
    status: 'success',
  })) {
    if (isDeleteOf(mutation.state.variables, applicationId)) {
      cache.remove(mutation);
    }
  }
}

function isAlreadyDeleted(error: unknown): boolean {
  return (
    error instanceof ProblemDetailsError &&
    error.status === 404 &&
    error.errorType === 'application-not-found'
  );
}

/**
 * The stage the application is in now: the cached application, else its column on the cached board,
 * else the default stage. Read before the card leaves the board.
 */
function stageOf(
  queryClient: QueryClient,
  applicationId: string,
): ApplicationStatus {
  const application = queryClient.getQueryData<Application>(
    applicationKeys.detail(applicationId),
  );
  if (application) return application.status;
  const board = queryClient.getQueryData<Board>(applicationKeys.board());
  const column = board?.columns.find((candidate) =>
    candidate.cards.some((card) => card.id === applicationId),
  );
  return column?.status ?? DEFAULT_STAGE;
}
