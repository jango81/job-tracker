/**
 * Limits of the recruiter contact fields, counted in code points as the database columns are.
 * They mirror `RECRUITER_CONTACT_LIMITS` in `apps/api/src/applications/applications.constants.ts`;
 * keep both in step.
 */
export const CONTACT_LIMITS = {
  nameMax: 200,
  emailMax: 254,
  phoneMax: 50,
  profileUrlMax: 2048,
  noteMax: 2000,
  /** Most contacts one application may have; the API answers `conflict` past it. */
  maxPerApplication: 20,
} as const;
