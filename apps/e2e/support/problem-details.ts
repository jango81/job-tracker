import type { Route } from '@playwright/test';

/** Answers a routed api request with the `500` Problem Details body of the api. */
export async function fulfillInternalError(route: Route): Promise<void> {
  await route.fulfill({
    status: 500,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      type: 'https://job-tracker.example/errors/internal-error',
      title: 'Internal error',
      status: 500,
      instance: new URL(route.request().url()).pathname,
      requestId: 'e2e-internal-error',
    }),
  });
}
