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

  // A load answered application-not-found. Unlike `load.failure`, it also holds while the cached
  // application is shown; the edit form ignores it, so it keeps its form. It is sticky: a later failed
  // load keeps it, and only a load that succeeds clears it. No write turns a not-found query into a
  // success (see the move hook), so a success is a real load of the application.
  const gone =
    query.isError && describeLoadFailure(query.error) === 'not-found';
  const [goneShown, setGoneShown] = useState(false);
  const notFoundNow = gone || (goneShown && !query.isSuccess);
  if (notFoundNow !== goneShown) {
    setGoneShown(notFoundNow);
  }

  return {
    application: query.data,
    load,
    notFoundNow,
    /** When the cached application was last written or loaded, in epoch milliseconds. */
    dataUpdatedAt: query.dataUpdatedAt,
    retry: () => {
      void query.refetch();
    },
  };
}
