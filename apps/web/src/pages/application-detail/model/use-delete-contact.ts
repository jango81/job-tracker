import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';
import {
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  deleteRecruiterContact,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  reloadContactListAfterWrite,
  type ApplicationWriteVariables,
  type RecruiterContact,
} from '@/entities/application';
import { getSessionEpoch, ProblemDetailsError } from '@/shared/api';
import { useToast } from '@/shared/ui';
import {
  isContactListed,
  restoreContactInCache,
  takeContactFromCache,
} from './cached-contacts';
import { describeRequestFailure, logRequestFailure } from './request-failure';

const RESTORED_MESSAGE = 'The contact is back in the list.';
const NOT_DELETED_MESSAGE = 'The contact was not deleted.';
const GONE_MESSAGE = 'This application no longer exists.';

/** A delete of one contact. `removed` is the contact taken out of the cache, or null when it was not there. */
export interface DeleteContactVariables extends ApplicationWriteVariables {
  kind: 'delete';
  contactId: string;
  name: string;
  removed: RecruiterContact | null;
}

interface DeleteContactContext {
  /** The token session of the delete. An answer that comes after it ended changes nothing. */
  epoch: number;
}

function isDeleteVariables(value: unknown): value is DeleteContactVariables {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    value.kind === 'delete' &&
    'contactId' in value &&
    typeof value.contactId === 'string'
  );
}

/** A contact that is already gone counts as deleted. */
function isContactGone(error: unknown): boolean {
  return (
    error instanceof ProblemDetailsError &&
    error.status === 404 &&
    error.errorType === 'resource-not-found'
  );
}

function isApplicationGone(error: unknown): boolean {
  return (
    error instanceof ProblemDetailsError &&
    error.status === 404 &&
    error.errorType === 'application-not-found'
  );
}

/**
 * The ids of the contacts whose delete is pending. A list that reloads while a delete waits still holds
 * the contact, so the page hides it until the delete settles.
 */
export function usePendingContactDeletes(
  applicationId: string,
): ReadonlySet<string> {
  const pending = useMutationState({
    filters: { mutationKey: applicationWriteKeys.contact, status: 'pending' },
    select: (mutation) => mutation.state.variables,
  });
  const ids = new Set<string>();
  for (const variables of pending) {
    if (
      isDeleteVariables(variables) &&
      variables.applicationId === applicationId
    ) {
      ids.add(variables.contactId);
    }
  }
  return ids;
}

/**
 * Deletes a recruiter contact. The contact leaves the cached list at once, and so does its count on the
 * board. The delete is sent even when offline, and it waits in the application write scope like the other
 * writes. A failure puts back only this contact, in the order of the list as it is now, and shows a toast
 * with Retry. A contact that is already gone counts as deleted.
 */
export function useDeleteContact(applicationId: string) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const mutation = useMutation<
    void,
    unknown,
    DeleteContactVariables,
    DeleteContactContext
  >({
    mutationKey: applicationWriteKeys.contact,
    scope: applicationWriteScope,
    // Offline, the delete fails at once and the toast says so. The default would hold the request.
    networkMode: 'always',
    mutationFn: async ({ applicationId: id, contactId }) => {
      try {
        await deleteRecruiterContact(id, contactId);
      } catch (error: unknown) {
        if (!isContactGone(error)) throw error;
      }
    },
    onMutate: () => ({ epoch: getSessionEpoch() }),
    onSuccess: (_data, variables, context) => {
      if (context.epoch !== getSessionEpoch()) return;
      // A load that landed while the delete waited may hold the contact again, and the reload after this
      // write may not run (another write is waiting, or it fails). The contact stays out, as it was at once.
      cancelCachedReads(queryClient, variables.applicationId);
      takeContactFromCache(
        queryClient,
        variables.applicationId,
        variables.contactId,
      );
    },
    onError: (error, variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      logRequestFailure('contact delete failed', error);
      // The toast keeps the default time of an error: the name must not outlive the session that showed it.
      if (isApplicationGone(error)) {
        toast.show({
          tone: 'error',
          title: `Couldn't delete ${variables.name}.`,
          description: GONE_MESSAGE,
        });
        return;
      }
      if (variables.removed === null) {
        // The contact was not in the cache when the delete started, so nothing is put back and a Retry
        // would only find nothing to delete.
        toast.show({
          tone: 'error',
          title: `Couldn't delete ${variables.name}.`,
          description: describeRequestFailure(error, NOT_DELETED_MESSAGE),
        });
        return;
      }
      restoreContactInCache(
        queryClient,
        variables.applicationId,
        variables.removed,
      );
      toast.show({
        tone: 'error',
        title: `Couldn't delete ${variables.name}.`,
        description: describeRequestFailure(error, RESTORED_MESSAGE),
        action: {
          label: 'Retry',
          onClick: () => retry(variables, context.epoch),
        },
      });
    },
    onSettled: (_data, _error, variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      reloadBoardAfterLastWrite(queryClient);
      reloadApplicationAfterLastWrite(queryClient, variables.applicationId);
      reloadContactListAfterWrite(queryClient);
    },
  });

  /**
   * Retry deletes again, but only while the session is the one the delete failed in, and the contact is
   * listed again. A toast can outlive its session, and a contact listed under a new session is not the
   * same decision.
   */
  function retry(variables: DeleteContactVariables, epoch: number) {
    if (epoch !== getSessionEpoch()) return;
    if (variables.removed === null) return;
    if (
      !isContactListed(
        queryClient,
        variables.applicationId,
        variables.contactId,
      )
    )
      return;
    remove(variables.removed);
  }

  /** Takes the contact out at once and sends the delete. The caller decides whether it may be sent. */
  function remove(contact: RecruiterContact) {
    cancelCachedReads(queryClient, applicationId);
    const removed = takeContactFromCache(
      queryClient,
      applicationId,
      contact.id,
    );
    mutation.mutate({
      kind: 'delete',
      applicationId,
      contactId: contact.id,
      name: contact.name,
      removed,
    });
  }

  return { remove };
}
