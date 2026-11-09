/** Foreign key from `recruiter_contacts.application_id` to `applications.id`, cascading on delete. */
export const RECRUITER_CONTACTS_APPLICATION_FOREIGN_KEY =
  'FK_recruiter_contacts_application_id';

/**
 * Index on `recruiter_contacts (application_id, created_at)`: serves the contacts of
 * one application in creation order, the per-application count and the cascade from
 * `applications`.
 */
export const RECRUITER_CONTACTS_APPLICATION_CREATED_AT_INDEX =
  'IDX_recruiter_contacts_application_id_created_at';

/** Check that `recruiter_contacts.name` is not blank. */
export const RECRUITER_CONTACTS_NAME_CHECK =
  'CHK_recruiter_contacts_name_not_blank';

/** Check that `recruiter_contacts.profile_url`, when set, is an http or https link. */
export const RECRUITER_CONTACTS_PROFILE_URL_CHECK =
  'CHK_recruiter_contacts_profile_url_http';
