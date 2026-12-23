import { useState } from 'react';
import type { Application, ApplicationStatus } from '@/entities/application';
import {
  END_OF_STAGE_POSITION,
  movedToStageText,
  useMoveApplication,
} from '@/features/move-application';

export interface StageChange {
  /** Moves the application to the end of `status`. Choosing its current stage sends nothing. */
  choose: (status: ApplicationStatus) => void;
  /** The text of the last stage change, for the live region. */
  announcement: string;
  /** Clears the announcement; the select calls it when it is pressed, before a choice. */
  clearAnnouncement: () => void;
}

/**
 * The stage change of the detail page: the same move as the board's `Move` button, to the end of
 * the chosen stage. The status it compares with and shows is the cached one, which the move has
 * already changed, so a quick second change compares with the first.
 */
export function useStageChange(application: Application): StageChange {
  const { move } = useMoveApplication();
  const [announcement, setAnnouncement] = useState('');

  function choose(status: ApplicationStatus) {
    if (status === application.status) return;
    setAnnouncement(movedToStageText(application.company, status));
    move({
      id: application.id,
      company: application.company,
      status,
      position: END_OF_STAGE_POSITION,
    });
  }

  return {
    choose,
    announcement,
    clearAnnouncement: () => setAnnouncement(''),
  };
}
