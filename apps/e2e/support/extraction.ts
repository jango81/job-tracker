import type { Page, Route } from '@playwright/test';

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

/** The key of the logo in the stubbed draft. The real api holds no claim for it. */
export const LOGO_KEY = '0123456789abcdef'.repeat(4);

// A 1x1 PNG: it has to decode, so the spec can tell a shown image from a broken one.
const LOGO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQTX4NAAIkAXSaGkHUAAAAAElFTkSuQmCC',
  'base64',
);

/** Answers the logo requests, which the e2e stack has no storage for. */
export async function stubLogos(page: Page): Promise<void> {
  await page.route('**/logos/*', (route) =>
    route.fulfill({ contentType: 'image/png', body: LOGO_PNG }),
  );
}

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

export async function fulfillDraftWithLogo(route: Route): Promise<void> {
  await route.fulfill({
    json: { ...DRAFT, logoKey: LOGO_KEY, quota: quota(26) },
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
