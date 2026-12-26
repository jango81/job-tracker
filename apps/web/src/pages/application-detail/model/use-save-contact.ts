import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  applicationWriteKeys,
  applicationWriteScope,
  cancelCachedReads,
  createRecruiterContact,
  reloadApplicationAfterLastWrite,
  reloadBoardAfterLastWrite,
  type ApplicationWriteVariables,
  type CreateRecruiterContactBody,
  type RecruiterContact,
} from '@/entities/application';
import { getSessionEpoch } from '@/shared/api';
import { addContactToCache } from './cached-contacts';
import { logRequestFailure } from './request-failure';

/** A new contact of one application. */
export interface AddContactVariables extends ApplicationWriteVariables {
  body: CreateRecruiterContactBody;
}

interface AddContactContext {
  /** The token session of the save. An answer that comes after it ended changes nothing. */
  epoch: number;
}

/**
 * Adds a recruiter contact. The save waits for the server: nothing is shown before the answer, so the
 * form stays open and busy. The write shares the application write scope, so it runs after the moves
 * and field saves that were made before it. The form handles its own success and failure; the cache
 * and the logging are handled here, so they still happen when the form was left meanwhile.
 */
export function useSaveContact() {
  const queryClient = useQueryClient();
  return useMutation<
    RecruiterContact,
    unknown,
    AddContactVariables,
    AddContactContext
  >({
    mutationKey: applicationWriteKeys.contact,
    scope: applicationWriteScope,
    // Offline, the save fails at once and the form says so. The default would hold the request.
    networkMode: 'always',
    mutationFn: ({ applicationId, body }) =>
      createRecruiterContact(applicationId, body),
    onMutate: () => ({ epoch: getSessionEpoch() }),
    onSuccess: (contact, { applicationId }, context) => {
      if (context.epoch !== getSessionEpoch()) return;
      // A load that started before the save must not land after it and drop the new contact.
      cancelCachedReads(queryClient, applicationId);
      addContactToCache(queryClient, applicationId, contact);
    },
    onError: (error, _variables, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      logRequestFailure('contact save failed', error);
    },
    onSettled: (_data, _error, { applicationId }, context) => {
      if (context?.epoch !== getSessionEpoch()) return;
      reloadBoardAfterLastWrite(queryClient);
      reloadApplicationAfterLastWrite(queryClient, applicationId);
    },
  });
}
