import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
} from '../config/application-status';
import { StageDot } from './StageDot';

/** The six stages as the options of a stage `Select`, each with its colored dot. */
export const STAGE_OPTIONS = APPLICATION_STATUSES.map((status) => ({
  value: status,
  label: APPLICATION_STATUS_LABELS[status],
  icon: <StageDot status={status} />,
}));
