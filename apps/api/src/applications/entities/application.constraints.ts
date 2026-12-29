/**
 * Unique constraint on `(user_id, status, position)`: no two cards of one user share
 * a position in a column. Deferrable, so a transaction that reorders a column can defer
 * it to commit; its btree index also serves the board query.
 */
export const APPLICATIONS_POSITION_UNIQUE_CONSTRAINT =
  'UQ_applications_user_status_position';

/** Foreign key from `applications.user_id` to `users.id`, cascading on delete. */
export const APPLICATIONS_USER_FOREIGN_KEY = 'FK_applications_user_id';

/** Check that `applications.position` is not negative. */
export const APPLICATIONS_POSITION_CHECK =
  'CHK_applications_position_non_negative';

/** Check that `applications.company` is not blank. */
export const APPLICATIONS_COMPANY_CHECK = 'CHK_applications_company_not_blank';

/** Check that `applications.role` is not blank. */
export const APPLICATIONS_ROLE_CHECK = 'CHK_applications_role_not_blank';

/** Check that `applications.vacancy_url`, when set, is an http or https link. */
export const APPLICATIONS_VACANCY_URL_CHECK =
  'CHK_applications_vacancy_url_http';

/**
 * Check that `applications.logo_key`, when set, is a SHA-256 hex digest: 64 lowercase
 * hexadecimal characters.
 */
export const APPLICATIONS_LOGO_KEY_CHECK = 'CHK_applications_logo_key_sha256';

/** Name of the PostgreSQL enum type shared by `applications` and `status_history`. */
export const APPLICATION_STATUS_ENUM_NAME = 'application_status';
