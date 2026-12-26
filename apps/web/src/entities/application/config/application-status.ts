import type { StatusBadgeTone } from '@/shared/ui';

/**
 * The stages of an application, in board column order. Mirrors `ApplicationStatus` in
 * `apps/api/src/applications/enums/application-status.enum.ts`.
 */
export const APPLICATION_STATUSES = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** The stage names as the UI shows them. */
export const APPLICATION_STATUS_LABELS: Readonly<
  Record<ApplicationStatus, string>
> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
};

/** The dot color of each stage, the same colors as the stage headers. */
export const APPLICATION_STATUS_TONES: Readonly<
  Record<ApplicationStatus, StatusBadgeTone>
> = {
  wishlist: 'teal',
  applied: 'neutral',
  screening: 'blue',
  interview: 'violet',
  offer: 'green',
  rejected: 'muted',
};

/** True when `value` is one of the stages, which is also the id of its droppable. */
export function isApplicationStatus(
  value: unknown,
): value is ApplicationStatus {
  return (
    typeof value === 'string' &&
    (APPLICATION_STATUSES as readonly string[]).includes(value)
  );
}

/** The stage the board opens on, and the stage a new application starts in when none is given. */
export const DEFAULT_STAGE: ApplicationStatus = 'applied';
