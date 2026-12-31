import { http, HttpResponse, delay } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  availabilityReturns,
  buildDraft,
  buildQuota,
  EXTRACT_URL,
  extractFails,
  extractReturns,
} from '../../../../test/msw/handlers/extraction';
import { server } from '../../../../test/msw/server';
import { ContractError, isNetworkFailure } from '@/shared/api';
import {
  extractVacancy,
  fetchExtractionAvailability,
} from './vacancy-extraction.requests';

const LINK = 'https://jobs.example.com/ai-developer';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('extractVacancy', () => {
  it('sends the link with the language and returns the draft', async () => {
    let body: unknown;
    server.use(
      extractReturns(buildDraft(), async (request) => {
        body = await request.json();
      }),
    );

    const draft = await extractVacancy(LINK);

    expect(body).toEqual({ url: LINK, language: 'en' });
    expect(draft).toEqual(buildDraft());
  });

  it('reads a response without notesShortened as not shortened', async () => {
    server.use(
      http.post(EXTRACT_URL, () =>
        HttpResponse.json({
          company: 'A',
          role: null,
          notes: 'Hybrid.',
          quota: buildQuota(),
        }),
      ),
    );

    const draft = await extractVacancy(LINK);

    expect(draft.notesShortened).toBe(false);
    expect(draft.logoKey).toBeNull();
  });

  it('keeps the logo key of the response', async () => {
    const logoKey = 'a'.repeat(64);
    server.use(extractReturns(buildDraft({ logoKey })));

    const draft = await extractVacancy(LINK);

    expect(draft.logoKey).toBe(logoKey);
  });

  it('keeps notesShortened when the response says it', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));

    const draft = await extractVacancy(LINK);

    expect(draft.notesShortened).toBe(true);
  });

  it('rejects a response without a quota as a contract error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server.use(
      http.post(EXTRACT_URL, () =>
        HttpResponse.json({ company: 'A', role: null, notes: null }),
      ),
    );

    await expect(extractVacancy(LINK)).rejects.toBeInstanceOf(ContractError);
  });

  it('sends the request once when the service fails', async () => {
    let sent = 0;
    server.use(
      extractFails(503, 'service-unavailable', {}, () => {
        sent += 1;
      }),
    );

    await expect(extractVacancy(LINK)).rejects.toThrow();

    expect(sent).toBe(1);
  });

  it('waits 45 seconds for the answer, not the 15 of other requests', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(
      http.post(EXTRACT_URL, async () => {
        await delay('infinite');
        return HttpResponse.json(buildDraft());
      }),
    );
    let failure: unknown;
    void extractVacancy(LINK).catch((error: unknown) => {
      failure = error;
    });

    await vi.advanceTimersByTimeAsync(44_000);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);

    await vi.waitFor(() => expect(isNetworkFailure(failure)).toBe(true));
  });
});

describe('fetchExtractionAvailability', () => {
  it('returns the status and the quota', async () => {
    server.use(availabilityReturns());

    await expect(fetchExtractionAvailability()).resolves.toEqual({
      status: 'available',
      quota: buildQuota(),
    });
  });

  it('accepts a disabled feature without a quota', async () => {
    server.use(availabilityReturns({ status: 'disabled', quota: null }));

    await expect(fetchExtractionAvailability()).resolves.toEqual({
      status: 'disabled',
      quota: null,
    });
  });
});
