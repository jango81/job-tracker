import { Application } from '@/applications/entities/application.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { USER_ID } from './user.builder.js';

/** Id of the default test application. */
export const APPLICATION_ID = '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d';

/** Id of a user other than the default test user (the owner). */
export const OTHER_USER_ID = '7a2e4c6b-1d3f-4e5a-8b9c-0d1e2f3a4b5c';

/** Company of the default test application. */
export const APPLICATION_COMPANY = 'Acme Corp';

/** Role of the default test application. */
export const APPLICATION_ROLE = 'Backend Developer';

/** Vacancy link of the default test application. */
export const APPLICATION_VACANCY_URL =
  'https://jobs.example.com/backend-developer';

/** Creation time of the default test application. */
export const APPLICATION_CREATED_AT = new Date('2026-02-01T08:00:00.000Z');

/** A well-formed logo key: 64 lowercase hex characters. */
export const LOGO_KEY = 'a1'.repeat(32);

/**
 * Builds a stored application of the default test user with sensible defaults: an
 * `applied` card at the top of its column, with no next step and no notes.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildApplication(
  overrides: Partial<Application> = {},
): Application {
  return Object.assign(new Application(), {
    id: APPLICATION_ID,
    userId: USER_ID,
    company: APPLICATION_COMPANY,
    role: APPLICATION_ROLE,
    vacancyUrl: APPLICATION_VACANCY_URL,
    status: ApplicationStatus.APPLIED,
    position: 0,
    nextStepAt: null,
    nextStepLabel: null,
    notes: null,
    logoKey: null,
    createdAt: APPLICATION_CREATED_AT,
    updatedAt: APPLICATION_CREATED_AT,
    ...overrides,
  });
}
