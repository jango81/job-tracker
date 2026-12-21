/**
 * Length limits of the application text fields. The limits count code points, as the database
 * columns do (`varchar(n)`). They mirror `apps/api/src/applications/applications.constants.ts`;
 * keep both in step.
 */
export const APPLICATION_LIMITS = {
  companyMax: 200,
  roleMax: 200,
  vacancyUrlMax: 2048,
  nextStepLabelMax: 200,
  notesMax: 10_000,
} as const;
