import { ButtonLink, Button } from '@/shared/ui';
import { useApplication } from '@/entities/application';
import { boardPathForStage } from '../model/form-stage';
import {
  describeLoadFailure,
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
 * The edit page. It loads the application and shows the form once it is there; until then the
 * header and a loading placeholder, and for a missing or failed application the load state. A
 * non-UUID id is answered as not found without a request.
 */
export function EditApplicationLoader({ id }: EditApplicationLoaderProps) {
  if (!isApplicationId(id)) {
    return <NotFound />;
  }
  return <LoadedApplication id={id} />;
}

function LoadedApplication({ id }: { id: string }) {
  const query = useApplication(id);

  if (query.isError) {
    return describeLoadFailure(query.error) === 'not-found' ? (
      <NotFound />
    ) : (
      <ApplicationFormLayout>
        <ApplicationLoadState
          title="We could not load this application"
          text="Check your connection and try again."
        >
          <Button
            variant="secondary"
            loading={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
          >
            Try again
          </Button>
        </ApplicationLoadState>
      </ApplicationFormLayout>
    );
  }

  if (!query.data) {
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

  const application = query.data;
  return (
    <ApplicationFormLayout>
      <ApplicationFormHeader
        mode="edit"
        exitTo={boardPathForStage(application.status)}
      />
      <ApplicationForm
        key={application.id}
        mode="edit"
        application={application}
        exitTo={boardPathForStage(application.status)}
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
