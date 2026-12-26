import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  createRecruiterContact,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  reloadContactListAfterWrite,
  updateRecruiterContact,
  type ApplicationWriteVariables,
  type CreateRecruiterContactBody,
  type RecruiterContact,
  type UpdateRecruiterContactBody,
} from '@/entities/application';
import { getSessionEpoch } from '@/shared/api';
import { addContactToCache, replaceContactInCache } from './cached-contacts';
import { logRequestFailure } from './request-failure';

/**
 * One contact write: a new contact, or the changed fields of a saved one. The two kinds carry different
 * bodies, so a `PATCH` cannot be sent without the contact it changes.
 */
export type ContactWrite =
  | (ApplicationWriteVariables & {
      kind: 'add';
      body: CreateRecruiterContactBody;
    })
  | (ApplicationWriteVariables & {
      kind: 'edit';
      contactId: string;
      body: UpdateRecruiterContactBody;
    });

interface ContactWriteContext {
  /** The token session of the save. An answer that comes after it ended changes nothing. */
  epoch: number;
}

/**
 * Adds or edits a recruiter contact. The save waits for the server: nothing is shown before the answer,
 * so the form stays open and busy. The write shares the application write scope, so it runs after the
 * moves and field saves made before it. The form handles its own success and failure; the cache and the
 * logging are handled here, so they still happen when the form was left meanwhile.
 */
export function useSaveContact() {
  const queryClient = useQueryClient();
  return useMutation<
    RecruiterContact,
    unknown,
    ContactWrite,
    ContactWriteContext
  >({
    mutationKey: applicationWriteKeys.contact,
    scope: applicationWriteScope,
    // Offline, the save fails at once and the form says so. The default would hold the request.
    networkMode: 'always',
    mutationFn: (write) =>
      write.kind === 'add'
        ? createRecruiterContact(write.applicationId, write.body)
        : updateRecruiterContact(
            write.applicationId,
            write.contactId,
            write.body,
          ),
    onMutate: () => ({ epoch: getSessionEpoch() }),
    onSuccess: (contact, write, context) => {
      if (context.epoch !== getSessionEpoch()) return;
      // A load that started before the save must not land after it and undo it.
      cancelCachedReads(queryClient, write.applicationId);
      if (write.kind === 'add') {
        addContactToCache(queryClient, write.applicationId, contact);
      } else {
        replaceContactInCache(queryClient, write.applicationId, contact);
      }
    },
    onError: (error, _write, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      logRequestFailure('contact save failed', error);
    },
    onSettled: (_data, _error, write, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      reloadBoardAfterLastWrite(queryClient);
      reloadApplicationAfterLastWrite(queryClient, write.applicationId);
      reloadContactListAfterWrite(queryClient);
    },
  });
}
