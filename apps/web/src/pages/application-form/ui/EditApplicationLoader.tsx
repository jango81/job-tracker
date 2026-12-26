import {
  ApplicationLoadError,
  ApplicationNotFound,
  boardPathForStage,
  isApplicationId,
  useApplicationLoad,
} from '@/entities/application';
import { ApplicationForm } from './ApplicationForm';
import { ApplicationFormHeader } from './ApplicationFormHeader';
import { ApplicationFormLayout } from './ApplicationFormLayout';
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
  // The API sends and the cache keys ids in lowercase, so a route id in capitals is lowercased once here.
  return <LoadedApplication id={id.toLowerCase()} />;
}

function LoadedApplication({ id }: { id: string }) {
  const { application, load, retry } = useApplicationLoad(id);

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
        <ApplicationLoadError retrying={load.retrying} onRetry={retry} />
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
      <ApplicationNotFound />
    </ApplicationFormLayout>
  );
}
