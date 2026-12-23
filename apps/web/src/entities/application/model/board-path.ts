import {
  DEFAULT_STAGE,
  type ApplicationStatus,
} from '../config/application-status';

/**
 * The board path that shows a stage: plain `/` for the default stage (Applied), and `/?stage=` for
 * the other stages, so a mobile user lands on the right tab.
 */
export function boardPathForStage(stage: ApplicationStatus): string {
  return stage === DEFAULT_STAGE ? '/' : `/?stage=${stage}`;
}
