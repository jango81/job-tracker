/**
 * Length limits of the application text fields, in characters (code points, as the API counts
 * them). They mirror `apps/api/src/applications/applications.constants.ts`; keep both in step.
 */
export const APPLICATION_LIMITS = {
  companyMax: 200,
  roleMax: 200,
  vacancyUrlMax: 2048,
  nextStepLabelMax: 200,
  notesMax: 10_000,
} as const;
