import { api, parseResponse } from '@/shared/api';
import {
  extractionAvailabilitySchema,
  vacancyDraftSchema,
  type ExtractionAvailability,
  type VacancyDraft,
} from './vacancy-extraction.schema';

/**
 * Longer than the client's default: the API reads the page and asks a model (up to 35 s), then
 * fetches the logo (up to 5 s), so up to 40 s in total.
 */
const EXTRACTION_TIMEOUT_MS = 45_000;

/**
 * Reads a vacancy page and returns a draft; no application is saved, though the API may store the
 * company logo. The request can spend one of the user's daily attempts, so it is never sent again
 * on a failure: only the client's 401 retry repeats it, and the API refuses that first send before
 * it reads anything.
 */
export async function extractVacancy(
  url: string,
  signal?: AbortSignal,
): Promise<VacancyDraft> {
  const res = await api.post(
    '/applications/extract',
    { url, language: 'en' },
    { signal, timeout: EXTRACTION_TIMEOUT_MS },
  );
  return parseResponse(
    vacancyDraftSchema,
    res.data,
    'POST /applications/extract',
  );
}

/** Whether autofill is offered, and how many attempts the user has left. It changes nothing. */
export async function fetchExtractionAvailability(
  signal?: AbortSignal,
): Promise<ExtractionAvailability> {
  const res = await api.get('/applications/extract/availability', { signal });
  return parseResponse(
    extractionAvailabilitySchema,
    res.data,
    'GET /applications/extract/availability',
  );
}
