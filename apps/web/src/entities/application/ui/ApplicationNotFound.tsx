import type { Ref } from 'react';
import { ButtonLink } from '@/shared/ui';
import { ApplicationLoadState } from './ApplicationLoadState';

export interface ApplicationNotFoundProps {
  /** Lets a page move the focus to the heading, when the focus was lost with a Try again button. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The content for an application that does not exist (or no longer belongs to the user). */
export function ApplicationNotFound({ headingRef }: ApplicationNotFoundProps) {
  return (
    <ApplicationLoadState
      title="Application not found"
      text="It may have been deleted."
      headingRef={headingRef}
    >
      <ButtonLink to="/" variant="secondary">
        Back to board
      </ButtonLink>
    </ApplicationLoadState>
  );
}
