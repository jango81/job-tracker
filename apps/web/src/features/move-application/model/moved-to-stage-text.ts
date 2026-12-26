import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from '@/entities/application';

/** Announced after a move of a card to the end of a stage, from the `Move` button or the detail page. */
export function movedToStageText(
  company: string,
  status: ApplicationStatus,
): string {
  return `Moved ${company} to the end of ${APPLICATION_STATUS_LABELS[status]}.`;
}
