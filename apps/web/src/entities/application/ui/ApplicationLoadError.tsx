import { Button, ButtonLink } from '@/shared/ui';
import { ApplicationLoadState } from './ApplicationLoadState';

export interface ApplicationLoadErrorProps {
  /** A retry is running: the Try again button shows its busy state. */
  retrying: boolean;
  onRetry: () => void;
}

/** The content for an application that could not be loaded, with Try again and a way back. */
export function ApplicationLoadError({
  retrying,
  onRetry,
}: ApplicationLoadErrorProps) {
  return (
    <ApplicationLoadState
      title="We could not load this application"
      text="Check your connection and try again."
    >
      <Button variant="secondary" loading={retrying} onClick={onRetry}>
        Try again
      </Button>
      <ButtonLink to="/" variant="ghost">
        Back to board
      </ButtonLink>
    </ApplicationLoadState>
  );
}
