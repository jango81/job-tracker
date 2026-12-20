import { useState } from 'react';
import { useApplication } from '@/entities/application';
import { Button, ButtonLink } from '@/shared/ui';
import { boardPathForStage } from '../model/form-stage';
import {
  type ApplicationLoadFailure,
  getApplicationLoadState,
  isApplicationId,
} from '../model/application-load';
import { ApplicationForm } from './ApplicationForm';
import { ApplicationFormHeader } from './ApplicationFormHeader';
import { ApplicationFormLayout } from './ApplicationFormLayout';
import { ApplicationLoadState } from './ApplicationLoadState';
import styles from './EditApplicationLoader.module.css';

export interface EditApplicationLoaderProps {
  /** The `:id` of the route. Anything that is not a UUID is not an application. */
  id: string;
}

/**
 * The edit page. It loads the application and shows the form once it is there. Until then it shows
 * the header and a loading placeholder, or the load state for a missing or failed application. A
 * failed background refetch never hides the form, so unsaved edits stay. A non-UUID id is not found
 * without a request.
 */
export function EditApplicationLoader({ id }: EditApplicationLoaderProps) {
  if (!isApplicationId(id)) {
    return <NotFound />;
  }
  return <LoadedApplication id={id} />;
}

function LoadedApplication({ id }: { id: string }) {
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

  const application = query.data;
  if (application !== undefined) {
    const exitTo = boardPathForStage(application.status);
    return (
      <ApplicationFormLayout>
        <ApplicationFormHeader mode="edit" exitTo={exitTo} />
        <ApplicationForm
          key={application.id}
          mode="edit"
          application={application}
          exitTo={exitTo}
        />
      </ApplicationFormLayout>
    );
  }

  if (load.failure === 'not-found') {
    return <NotFound />;
  }
  if (load.failure === 'error') {
    return (
      <ApplicationFormLayout>
        <ApplicationLoadState
          title="We could not load this application"
          text="Check your connection and try again."
        >
          <Button
            variant="secondary"
            loading={load.retrying}
            onClick={() => {
              void query.refetch();
            }}
          >
            Try again
          </Button>
          <ButtonLink to="/" variant="ghost">
            Back to board
          </ButtonLink>
        </ApplicationLoadState>
      </ApplicationFormLayout>
    );
  }

  return (
    <ApplicationFormLayout>
      <ApplicationFormHeader mode="edit" exitTo="/" />
      <div
        className={styles.placeholder}
        role="status"
        aria-label="Loading application"
        aria-busy="true"
      />
    </ApplicationFormLayout>
  );
}

function NotFound() {
  return (
    <ApplicationFormLayout>
      <ApplicationLoadState
        title="Application not found"
        text="It may have been deleted."
      >
        <ButtonLink to="/" variant="secondary">
          Back to board
        </ButtonLink>
      </ApplicationLoadState>
    </ApplicationFormLayout>
  );
}
