import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  applicationKeys,
  type ApplicationDetail,
  createApplication,
  type CreateApplicationBody,
  reloadContactListAfterWrite,
  updateApplication,
  type UpdateApplicationBody,
} from '@/entities/application';
import {
  logUnexpectedSaveFailure,
  logUnmappedSavePointers,
} from './application-save-errors';

/** A save of the form: a new application, or the changes of an existing one. */
export type SaveApplicationRequest =
  | { mode: 'create'; body: CreateApplicationBody }
  | { mode: 'edit'; id: string; body: UpdateApplicationBody };

/**
 * Saves the application form. Not optimistic and not retried: the form waits for the server, and a
 * failed save keeps the values in the form. On success the board is invalidated, and the detail of
 * an edited application too. The invalidations are started, not awaited: a slow or failing refetch
 * must not delay the form's navigation. The form records the saved id in its own `onSuccess` and
 * navigates from an effect, so a form that was left while saving is not pulled to the detail page.
 */
export function useSaveApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: SaveApplicationRequest) =>
      request.mode === 'create'
        ? createApplication(request.body)
        : updateApplication(request.id, request.body),
    // Once per failed request. The form maps the error itself, in its own mutate call.
    onError: (error, request) => {
      logUnmappedSavePointers(error, request.mode);
      logUnexpectedSaveFailure(error, request.mode);
    },
    onSuccess: (saved, request) => {
      if (request.mode === 'edit') {
        // The refetch below is aborted when the form unmounts, and a reopened edit form reads the
        // cache at once. So the saved answer goes into the cache now. It merges over cached data
        // only: the answer has no contacts, and a cache cleared by sign-out must stay empty.
        queryClient.setQueryData<ApplicationDetail>(
          applicationKeys.detail(request.id),
          (old) => old && { ...old, ...saved },
        );
      }
      void queryClient.invalidateQueries({ queryKey: applicationKeys.board() });
      if (request.mode === 'edit') {
        void queryClient.invalidateQueries({
          queryKey: applicationKeys.detail(request.id),
        });
        // The contact list shows the company and the role of the application.
        reloadContactListAfterWrite(queryClient);
      }
    },
  });
}
