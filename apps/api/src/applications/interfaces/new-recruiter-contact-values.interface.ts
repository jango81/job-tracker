import type { RecruiterContact } from '../entities/recruiter-contact.entity.js';

/**
 * Column values of a new contact that come from the request body, with every unset
 * field already `null`. `id` and `applicationId` are left out on purpose: the service
 * sets them.
 */
export type NewRecruiterContactValues = Pick<
  RecruiterContact,
  'name' | 'email' | 'phone' | 'profileUrl' | 'note'
>;
