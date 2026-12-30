import type { Page, Route } from '@playwright/test';
import { LOGO_DATA_URL, LOGO_DRAFT_ID } from './company-logos.ts';

// The e2e api runs with blank LLM_* settings, so autofill is `disabled` there. These stubs answer
// the two extraction endpoints in the browser, so no model and no vacancy site is ever called.
// Everything else goes to the real api.

const AVAILABILITY_PATH = '**/api/v1/applications/extract/availability';
const EXTRACT_PATH = '**/api/v1/applications/extract';

function quota(remaining: number) {
  return { limit: 30, remaining, resetsAt: '2099-01-02T00:00:00Z' };
}

/** What the stubbed model finds on the page. */
export const DRAFT = {
  company: 'Northwind Oy',
  role: 'AI Developer',
  notes: 'Python, PyTorch, Azure. Hybrid, Vantaa. Full-time, permanent.',
};

/** Turns autofill on, with `remaining` attempts left. */
export async function stubAvailability(
  page: Page,
  remaining = 27,
): Promise<void> {
  await page.route(AVAILABILITY_PATH, (route) =>
    route.fulfill({
      json: { status: 'available', quota: quota(remaining) },
    }),
  );
}

/** Routes `POST /applications/extract` to `answer`. */
export async function stubExtraction(
  page: Page,
  answer: (route: Route) => Promise<void>,
): Promise<void> {
  await page.route(EXTRACT_PATH, answer);
}

export async function fulfillDraft(route: Route): Promise<void> {
  await route.fulfill({ json: { ...DRAFT, quota: quota(26) } });
}

/** The answer when the page has a logo: the draft with the logo the save will attach. */
export async function fulfillDraftWithLogo(route: Route): Promise<void> {
  await route.fulfill({
    json: {
      ...DRAFT,
      quota: quota(26),
      logo: { draftId: LOGO_DRAFT_ID, dataUrl: LOGO_DATA_URL },
    },
  });
}

/** The answer when the API had to leave some facts out of the notes. */
export async function fulfillShortenedDraft(route: Route): Promise<void> {
  await route.fulfill({
    json: { ...DRAFT, notesShortened: true, quota: quota(26) },
  });
}

/** The API's answer when the model fails. */
export async function fulfillUnavailable(route: Route): Promise<void> {
  await route.fulfill({
    status: 503,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      type: 'https://job-tracker.example/errors/service-unavailable',
      title: 'Service unavailable',
      status: 503,
      instance: new URL(route.request().url()).pathname,
      requestId: 'e2e-service-unavailable',
    }),
  });
}
