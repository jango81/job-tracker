import { expect, type Page } from '@playwright/test';
import type { RegisteredUser } from './fixtures.ts';

/** The fields of `POST /api/v1/applications` that the specs set. */
export interface NewApplication {
  company: string;
  role: string;
  status:
    'wishlist' | 'applied' | 'screening' | 'interview' | 'offer' | 'rejected';
  /** An ISO date-time with an offset. Left out when the application has no next step. */
  nextStepAt?: string;
  /** The next step's label. Left out when the application has no next step label. */
  nextStepLabel?: string;
  /** The notes, as free text. Left out when the application has no notes. */
  notes?: string;
  /** The vacancy link. Left out when the application has no vacancy link. */
  vacancyUrl?: string;
}

/**
 * Creates applications of `user` through the api, one after another, because each one goes to the
 * end of its column. Returns the ids of the created applications, in the same order.
 */
export async function createApplications(
  page: Page,
  user: RegisteredUser,
  applications: readonly NewApplication[],
): Promise<string[]> {
  const ids: string[] = [];
  for (const application of applications) {
    const response = await page.request.post('/api/v1/applications', {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: application,
    });
    expect(response.status(), `creating ${application.company}`).toBe(201);
    const { id } = (await response.json()) as { id: string };
    ids.push(id);
  }
  return ids;
}
