import { useState } from 'react';
import { useApplication } from '../api/use-application';
import {
  type ApplicationLoadFailure,
  describeLoadFailure,
  getApplicationLoadState,
} from './application-load';

/**
 * The application of a page that shows one, with what the page should show for its load. The
 * failure stays on screen while a retry runs, so the page does not fall back to the placeholder.
 */
export function useApplicationLoad(id: string) {
  const query = useApplication(id);
  // The failure shown on the previous render. It is kept as state, so a retry that starts does not
  // fall back to the placeholder. It is set during render, so no frame shows the wrong state.
  const [failureShown, setFailureShown] =
    useState<ApplicationLoadFailure | null>(null);
  const load = getApplicationLoadState(
    {
      hasData: query.data !== undefined,
      isError: query.isError,
      error: query.error,
      fetchStatus: query.fetchStatus,
    },
    failureShown,
  );
  if (load.failure !== failureShown) {
    setFailureShown(load.failure);
  }

  return {
    application: query.data,
    load,
    // The latest load answered application-not-found. Unlike `load.failure`, it also holds while the
    // cached application is shown; the edit form ignores it, so it keeps its form.
    notFoundNow:
      query.isError && describeLoadFailure(query.error) === 'not-found',
    retry: () => {
      void query.refetch();
    },
  };
}
