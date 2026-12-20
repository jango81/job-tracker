import {
  type ApplicationStatus,
  isApplicationStatus,
} from '@/entities/application';

/** The stage the board opens on, and the stage a new application starts in when none is given. */
const DEFAULT_STAGE: ApplicationStatus = 'applied';

/**
 * The stage the form was opened for: the `stage` search param when it names one of the six stages,
 * Applied when it is missing or unknown.
 */
export function readFormStage(search: string): ApplicationStatus {
  const value = new URLSearchParams(search).get('stage');
  return isApplicationStatus(value) ? value : DEFAULT_STAGE;
}

/**
 * The board path that shows a stage: plain `/` for Applied, the board's default, and `/?stage=` for
 * the other stages, so a mobile user lands on the right tab.
 */
export function boardPathForStage(stage: ApplicationStatus): string {
  return stage === DEFAULT_STAGE ? '/' : `/?stage=${stage}`;
}
