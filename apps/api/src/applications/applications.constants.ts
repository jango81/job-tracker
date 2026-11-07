import { ApplicationStatus } from './enums/application-status.enum.js';

/** Route of the applications endpoints: `/api/v1/applications/...`. */
export const APPLICATIONS_ROUTE = 'applications';

/** Status of a newly created application: the first board column. */
export const DEFAULT_APPLICATION_STATUS = ApplicationStatus.WISHLIST;

/** Longest accepted company name; matches `applications.company varchar(200)`. */
export const COMPANY_MAX_LENGTH = 200;

/** Longest accepted role title; matches `applications.role varchar(200)`. */
export const ROLE_MAX_LENGTH = 200;

/** Longest accepted vacancy link; matches `applications.vacancy_url varchar(2048)`. */
export const VACANCY_URL_MAX_LENGTH = 2048;

/** Longest accepted notes text; matches `applications.notes varchar(10000)`. */
export const NOTES_MAX_LENGTH = 10_000;

/** Longest accepted next step label; matches `applications.next_step_label varchar(200)`. */
export const NEXT_STEP_LABEL_MAX_LENGTH = 200;

/**
 * Unique constraint on `(user_id, status, board_order)`: no two cards of one user share
 * a position in a column. Deferrable, so a transaction that reorders a column can defer
 * it to commit; its btree index also serves the board query.
 */
export const APPLICATIONS_BOARD_POSITION_UNIQUE_CONSTRAINT =
  'UQ_applications_user_status_board_order';

/** Foreign key from `applications.user_id` to `users.id`, cascading on delete. */
export const APPLICATIONS_USER_FOREIGN_KEY = 'FK_applications_user_id';

/** Check that `applications.board_order` is not negative. */
export const APPLICATIONS_BOARD_ORDER_CHECK =
  'CHK_applications_board_order_non_negative';

/** Check that `applications.company` is not blank. */
export const APPLICATIONS_COMPANY_CHECK = 'CHK_applications_company_not_blank';

/** Check that `applications.role` is not blank. */
export const APPLICATIONS_ROLE_CHECK = 'CHK_applications_role_not_blank';

/** Check that `applications.vacancy_url`, when set, is an http or https link. */
export const APPLICATIONS_VACANCY_URL_CHECK =
  'CHK_applications_vacancy_url_http';

/** Name of the PostgreSQL enum type shared by `applications` and `status_history`. */
export const APPLICATION_STATUS_ENUM_NAME = 'application_status';

/** Foreign key from `status_history.application_id` to `applications.id`, cascading on delete. */
export const STATUS_HISTORY_APPLICATION_FOREIGN_KEY =
  'FK_status_history_application_id';

/**
 * Index on `status_history (application_id, changed_at)`: serves the chronological
 * history of one application and the cascade from `applications`.
 */
export const STATUS_HISTORY_APPLICATION_CHANGED_AT_INDEX =
  'IDX_status_history_application_id_changed_at';

/** Shortest accepted company, role and next step label, after trimming. */
export const TEXT_MIN_LENGTH = 1;

/** Schemes a vacancy link may use; matches `CHK_applications_vacancy_url_http`. */
export const VACANCY_URL_PROTOCOLS = ['http', 'https'];

/**
 * Explicit UTC offset at the end of an ISO 8601 date-time: `Z` or `+hh:mm`/`-hh:mm`.
 * Without an offset the moment would depend on the server's time zone.
 */
export const ISO_8601_OFFSET_PATTERN = /(?:Z|[+-]\d{2}:\d{2})$/;
