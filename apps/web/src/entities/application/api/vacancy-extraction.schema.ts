import { z } from 'zod';

/**
 * Mirrors the response DTOs of `apps/api/src/vacancy-extraction/`. See
 * `apps/api/docs/vacancy-extraction.md`.
 */

export const extractionQuotaSchema = z.object({
  limit: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
  /** When the counter resets: the next midnight UTC. */
  resetsAt: z.iso.datetime({ offset: true }),
});

export const extractionAvailabilitySchema = z.object({
  status: z.enum(['available', 'disabled', 'unavailable-today']),
  /** `null` while the feature is `disabled`. */
  quota: extractionQuotaSchema.nullable(),
});

export const vacancyDraftSchema = z.object({
  company: z.string().nullable(),
  role: z.string().nullable(),
  notes: z.string().nullable(),
  /** Some facts did not fit into `notes`. A missing flag (an older API) reads as `false`. */
  notesShortened: z.boolean().default(false),
  /** The stored company logo of the page. A missing field (an older API) reads as `null`. */
  logoKey: z.string().nullable().default(null),
  quota: extractionQuotaSchema,
});

export type ExtractionQuota = z.infer<typeof extractionQuotaSchema>;
export type ExtractionAvailability = z.infer<
  typeof extractionAvailabilitySchema
>;
export type VacancyDraft = z.infer<typeof vacancyDraftSchema>;
