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
