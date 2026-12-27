import { expect, type Page } from '@playwright/test';
import type { RegisteredUser } from './fixtures.ts';

/** The fields of `POST /api/v1/applications/:id/contacts` that the specs set. */
export interface NewContact {
  name: string;
  /** Left out when the contact has no email. */
  email?: string;
  /** Left out when the contact has no phone. */
  phone?: string;
  /** Left out when the contact has no profile link. */
  profileUrl?: string;
  /** Left out when the contact has no note. */
  note?: string;
}

/**
 * Adds a recruiter contact to an application of `user` through the api. Returns the id of the
 * created contact. The contact list (`GET /api/v1/contacts`) shows it once the page is loaded.
 */
export async function createContact(
  page: Page,
  user: RegisteredUser,
  applicationId: string,
  contact: NewContact,
): Promise<string> {
  const response = await page.request.post(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/contacts`,
    {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: contact,
    },
  );
  expect(response.status(), `adding ${contact.name}`).toBe(201);
  const { id } = (await response.json()) as { id: string };
  return id;
}
