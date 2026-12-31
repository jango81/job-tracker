import { http, HttpResponse, type HttpHandler } from 'msw';
import type {
  ExtractionAvailability,
  ExtractionQuota,
  VacancyDraft,
} from '../../../src/entities/application/api/vacancy-extraction.schema';
import { problemResponse, type RequestObserver } from './auth';

/** Handlers and fixtures of vacancy extraction; every response matches the API's DTOs. */

export const EXTRACT_URL = '/api/v1/applications/extract';
export const AVAILABILITY_URL = '/api/v1/applications/extract/availability';

export function buildQuota(
  overrides: Partial<ExtractionQuota> = {},
): ExtractionQuota {
  return {
    limit: 30,
    remaining: 27,
    resetsAt: '2099-01-02T00:00:00Z',
    ...overrides,
  };
}

export function buildDraft(
  overrides: Partial<VacancyDraft> = {},
): VacancyDraft {
  return {
    company: 'Northwind Oy',
    role: 'AI Developer',
    notes: 'Python, Azure. Hybrid, Vantaa.',
    notesShortened: false,
    logoKey: null,
    quota: buildQuota({ remaining: 26 }),
    ...overrides,
  };
}

export function availabilityReturns(
  availability: Partial<ExtractionAvailability> = {},
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(AVAILABILITY_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({
      status: 'available',
      quota: buildQuota(),
      ...availability,
    });
  });
}

export function availabilityDisabled(): HttpHandler {
  return availabilityReturns({ status: 'disabled', quota: null });
}

export function extractReturns(
  draft: VacancyDraft = buildDraft(),
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(EXTRACT_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(draft);
  });
}

/** Answers `POST /applications/extract` with a problem of the given status and type. */
export function extractFails(
  status: number,
  type: string,
  extensions: Parameters<typeof problemResponse>[3] = {},
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(EXTRACT_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(status, type, EXTRACT_URL, extensions);
  });
}
