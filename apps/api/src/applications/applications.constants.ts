import { ApplicationStatus } from './enums/application-status.enum.js';

/** Route of the applications endpoints: `/api/v1/applications/...`. */
export const APPLICATIONS_ROUTE = 'applications';

/** Status of a newly created application: the first board column. */
export const DEFAULT_APPLICATION_STATUS = ApplicationStatus.WISHLIST;

/** Length limits of the application text fields; they match the column sizes. */
export const APPLICATION_LIMITS = {
  /** Shortest accepted company, role and next step label, after trimming. */
  textMinLength: 1,
  /** Longest accepted company name; matches `applications.company varchar(200)`. */
  companyMaxLength: 200,
  /** Longest accepted role title; matches `applications.role varchar(200)`. */
  roleMaxLength: 200,
  /** Longest accepted vacancy link; matches `applications.vacancy_url varchar(2048)`. */
  vacancyUrlMaxLength: 2048,
  /** Longest accepted next step label; matches `applications.next_step_label varchar(200)`. */
  nextStepLabelMaxLength: 200,
  /** Longest accepted notes text; matches `applications.notes varchar(10000)`. */
  notesMaxLength: 10_000,
} as const;

/**
 * Largest accepted `position` of a move: the maximum of a PostgreSQL `integer`, the type
 * of the `board_order` column. A larger value would be clamped to the end of the column
 * anyway, but the contract states the bound instead of accepting any number.
 */
export const MAX_BOARD_POSITION = 2_147_483_647;

/** Accepted formats of the application fields. */
export const APPLICATION_FORMATS = {
  /** Schemes a vacancy link may use; matches `CHK_applications_vacancy_url_http`. */
  vacancyUrlProtocols: ['http', 'https'],
  /**
   * Date-time format accepted for `nextStepAt`: the RFC 3339 profile of ISO 8601,
   * `YYYY-MM-DDThh:mm[:ss[.fraction]]` followed by `Z` or `+hh:mm`/`-hh:mm`, with an
   * uppercase `T` and `Z`. Seconds may be omitted. The offset is required, so the moment
   * never depends on the server's time zone. Other ISO 8601 forms (week or ordinal dates,
   * basic format, hour-only times, comma fractions) are rejected because `new Date()`
   * cannot parse them. Field ranges (month 13, February 30) are checked separately by
   * `@IsISO8601({ strict: true })`.
   */
  nextStepAtPattern:
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/,
} as const;
