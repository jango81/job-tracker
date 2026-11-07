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
 * Single-line text without any control character (Unicode category `Cc`: C0 controls
 * including NUL, tab, line feed and carriage return, DEL and C1 controls). PostgreSQL
 * rejects NUL in `varchar`, and the other controls have no place in a one-line value.
 */
export const SINGLE_LINE_TEXT_PATTERN = /^\P{Cc}*$/u;

/** Validation message for {@link SINGLE_LINE_TEXT_PATTERN}. */
export const SINGLE_LINE_TEXT_MESSAGE =
  '$property must not contain control characters';

/**
 * Multi-line text: like {@link SINGLE_LINE_TEXT_PATTERN}, but tab, line feed and
 * carriage return are allowed, so `\n` and `\r\n` line breaks are kept.
 */
export const MULTI_LINE_TEXT_PATTERN = /^(?:\P{Cc}|[\t\n\r])*$/u;

/** Validation message for {@link MULTI_LINE_TEXT_PATTERN}. */
export const MULTI_LINE_TEXT_MESSAGE =
  '$property must not contain control characters other than tab and line breaks';

/**
 * Date-time format accepted for `nextStepAt`: the RFC 3339 profile of ISO 8601,
 * `YYYY-MM-DDThh:mm[:ss[.fraction]]` followed by `Z` or `+hh:mm`/`-hh:mm`, with an
 * uppercase `T` and `Z`. Seconds may be omitted. The offset is required, so the moment
 * never depends on the server's time zone. Other ISO 8601 forms (week or ordinal dates,
 * basic format, hour-only times, comma fractions) are rejected because `new Date()`
 * cannot parse them. Field ranges (month 13, February 30) are checked separately by
 * `@IsISO8601({ strict: true })`.
 */
export const RFC_3339_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
