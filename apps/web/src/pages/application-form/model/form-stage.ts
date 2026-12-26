import {
  DEFAULT_STAGE,
  type ApplicationStatus,
  isApplicationStatus,
} from '@/entities/application';

/**
 * The stage the form was opened for: the `stage` search param when it names one of the six stages,
 * Applied when it is missing or unknown.
 */
export function readFormStage(search: string): ApplicationStatus {
  const value = new URLSearchParams(search).get('stage');
  return isApplicationStatus(value) ? value : DEFAULT_STAGE;
}
