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

/** A WebP image as a base64 data URL, the only form the API sends a logo in. */
const WEBP_DATA_URL = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * The company logo of a draft, waiting 24 hours for the save: `draftId` is sent as `logoDraftId`
 * on create, and `dataUrl` is the picture to show.
 */
export const vacancyLogoSchema = z.object({
  draftId: z.uuid(),
  dataUrl: z.string().regex(WEBP_DATA_URL),
});

export const vacancyDraftSchema = z.object({
  company: z.string().nullable(),
  role: z.string().nullable(),
  notes: z.string().nullable(),
  /** Some facts did not fit into `notes`. A missing flag (an older API) reads as `false`. */
  notesShortened: z.boolean().default(false),
  quota: extractionQuotaSchema,
  /**
   * The page's logo, or `null`. A missing, malformed or unexpected logo reads as `null`: the logo is
   * decorative, so it never fails the draft.
   */
  logo: vacancyLogoSchema.nullable().catch(null),
});

export type ExtractionQuota = z.infer<typeof extractionQuotaSchema>;
export type ExtractionAvailability = z.infer<
  typeof extractionAvailabilitySchema
>;
export type VacancyDraft = z.infer<typeof vacancyDraftSchema>;
export type VacancyLogo = z.infer<typeof vacancyLogoSchema>;
