import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  applicationKeys,
  createApplication,
  type CreateApplicationBody,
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
 * failed save keeps the values in the form. On success the board is refetched, and the detail of
 * an edited application too. Navigation after the save comes with the save flow.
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
    onSuccess: async (_application, request) => {
      await queryClient.invalidateQueries({
        queryKey: applicationKeys.board(),
      });
      if (request.mode === 'edit') {
        await queryClient.invalidateQueries({
          queryKey: applicationKeys.detail(request.id),
        });
      }
    },
  });
}
