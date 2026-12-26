import { Button, ButtonLink } from '@/shared/ui';
import { ApplicationLoadState } from './ApplicationLoadState';

export interface ApplicationLoadErrorProps {
  /** A retry is running: the Try again button shows its busy state. */
  retrying: boolean;
  onRetry: () => void;
  /** Tells the page when the Try again button gets or loses focus. Optional: a page may not move focus. */
  onRetryFocusChange?: (focused: boolean) => void;
}

/** The content for an application that could not be loaded, with Try again and a way back. */
export function ApplicationLoadError({
  retrying,
  onRetry,
  onRetryFocusChange,
}: ApplicationLoadErrorProps) {
  return (
    <ApplicationLoadState
      title="We could not load this application"
      text="Check your connection and try again."
    >
      <Button
        variant="secondary"
        loading={retrying}
        onClick={onRetry}
        onFocus={() => {
          onRetryFocusChange?.(true);
        }}
        onBlur={() => {
          onRetryFocusChange?.(false);
        }}
      >
        Try again
      </Button>
      <ButtonLink to="/" variant="ghost">
        Back to board
      </ButtonLink>
    </ApplicationLoadState>
  );
}
