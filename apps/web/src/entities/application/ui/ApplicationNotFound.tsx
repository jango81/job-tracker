import { ButtonLink } from '@/shared/ui';
import { ApplicationLoadState } from './ApplicationLoadState';

/** The content for an application that does not exist (or no longer belongs to the user). */
export function ApplicationNotFound() {
  return (
    <ApplicationLoadState
      title="Application not found"
      text="It may have been deleted."
    >
      <ButtonLink to="/" variant="secondary">
        Back to board
      </ButtonLink>
    </ApplicationLoadState>
  );
}
