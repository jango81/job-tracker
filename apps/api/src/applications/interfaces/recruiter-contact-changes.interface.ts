import type { RecruiterContact } from '../entities/recruiter-contact.entity.js';

/**
 * Column values of a partial contact update: only the fields a client may edit.
 * `id`, `applicationId` and the timestamps are left out on purpose, so an edit can
 * never move a contact to another application.
 */
export type RecruiterContactChanges = Partial<
  Pick<RecruiterContact, 'name' | 'email' | 'phone' | 'profileUrl' | 'note'>
>;
