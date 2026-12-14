import {
  formatNextStepDate,
  formatNextStepLabel,
  getNextStepTone,
  type NextStepTone,
} from '@/shared/lib';
import type { BoardCard } from '../api/board.schema';
import type { ApplicationStatus } from '../config/application-status';

export type ApplicationNextStep = {
  tone: NextStepTone;
  label: string;
};

/** The next step of a board card. Cards, counts and filters all use it, so they agree. */
export function getCardNextStep(
  card: BoardCard,
  status: ApplicationStatus,
  now: Date,
): ApplicationNextStep {
  return getApplicationNextStep(
    status,
    card.nextStepAt === null ? null : new Date(card.nextStepAt),
    now,
  );
}

/**
 * The tone and label of an application's next step. A rejected application no longer needs its
 * next step, so a date on it is shown as a neutral plain date and never counts as overdue.
 */
export function getApplicationNextStep(
  status: ApplicationStatus,
  nextStepAt: Date | null,
  now: Date,
): ApplicationNextStep {
  if (status === 'rejected' && nextStepAt !== null) {
    return { tone: 'later', label: formatNextStepDate(nextStepAt) };
  }
  return {
    tone: getNextStepTone(nextStepAt, now),
    label: formatNextStepLabel(nextStepAt, now),
  };
}
