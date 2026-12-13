import {
  formatNextStepDate,
  formatNextStepLabel,
  getNextStepTone,
  type NextStepTone,
} from '@/shared/lib';
import type { ApplicationStatus } from '../config/application-status';

export type ApplicationNextStep = {
  tone: NextStepTone;
  label: string;
};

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
