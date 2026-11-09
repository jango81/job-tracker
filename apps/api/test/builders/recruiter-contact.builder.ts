import { RecruiterContact } from '@/applications/entities/recruiter-contact.entity.js';
import { APPLICATION_ID } from './application.builder.js';

/** Id of the default test contact. */
export const RECRUITER_CONTACT_ID = '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d';

/** Name of the default test contact. */
export const RECRUITER_CONTACT_NAME = 'Jane Recruiter';

/** Email of the default test contact. */
export const RECRUITER_CONTACT_EMAIL = 'jane.recruiter@example.com';

/** Phone number of the default test contact. */
export const RECRUITER_CONTACT_PHONE = '+380 44 123-45-67';

/** Profile link of the default test contact. */
export const RECRUITER_CONTACT_PROFILE_URL =
  'https://www.linkedin.com/in/jane-recruiter';

/** Note of the default test contact. */
export const RECRUITER_CONTACT_NOTE = 'Prefers email in the morning.';

/** Creation time of the default test contact. */
export const RECRUITER_CONTACT_CREATED_AT = new Date(
  '2026-02-03T10:00:00.000Z',
);

/**
 * Builds a stored contact of the default test application with every field set.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildRecruiterContact(
  overrides: Partial<RecruiterContact> = {},
): RecruiterContact {
  return Object.assign(new RecruiterContact(), {
    id: RECRUITER_CONTACT_ID,
    applicationId: APPLICATION_ID,
    name: RECRUITER_CONTACT_NAME,
    email: RECRUITER_CONTACT_EMAIL,
    phone: RECRUITER_CONTACT_PHONE,
    profileUrl: RECRUITER_CONTACT_PROFILE_URL,
    note: RECRUITER_CONTACT_NOTE,
    createdAt: RECRUITER_CONTACT_CREATED_AT,
    updatedAt: RECRUITER_CONTACT_CREATED_AT,
    ...overrides,
  });
}
