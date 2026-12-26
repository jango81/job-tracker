import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from '@/entities/application';

export interface StatusChangeInput {
  /** `null` only for the entry written when the application was created. */
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
}

/**
 * The text of one status history entry: "Created in Wishlist" for the first entry,
 * "Moved from Screening to Interview" for every later move.
 */
export function describeStatusChange({
  fromStatus,
  toStatus,
}: StatusChangeInput): string {
  const to = APPLICATION_STATUS_LABELS[toStatus];
  if (fromStatus === null) {
    return `Created in ${to}`;
  }
  return `Moved from ${APPLICATION_STATUS_LABELS[fromStatus]} to ${to}`;
}
