import { BIDI_CONTROL_CHARACTER_CLASS } from '@/common/validation/text-patterns.js';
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
  /** Exact length of a logo key: a SHA-256 hash in hex; matches `applications.logo_key char(64)`. */
  logoKeyLength: 64,
} as const;

/**
 * Route of the recruiter contact endpoints of one application:
 * `/api/v1/applications/:id/contacts/...`.
 */
export const RECRUITER_CONTACTS_ROUTE = `${APPLICATIONS_ROUTE}/:id/contacts`;

/** Route of the contacts list: every recruiter contact of the user, `/api/v1/contacts`. */
export const CONTACTS_ROUTE = 'contacts';

/** Limits of the recruiter contacts; the lengths match the column sizes. */
export const RECRUITER_CONTACT_LIMITS = {
  /** Shortest accepted contact name, after trimming. */
  nameMinLength: 1,
  /** Longest accepted contact name; matches `recruiter_contacts.name varchar(200)`. */
  nameMaxLength: 200,
  /** Longest accepted email address (RFC 5321); matches `recruiter_contacts.email varchar(254)`. */
  emailMaxLength: 254,
  /** Longest accepted phone number; matches `recruiter_contacts.phone varchar(50)`. */
  phoneMaxLength: 50,
  /** Longest accepted profile link; matches `recruiter_contacts.profile_url varchar(2048)`. */
  profileUrlMaxLength: 2048,
  /** Longest accepted note; matches `recruiter_contacts.note varchar(2000)`. */
  noteMaxLength: 2000,
  /** Most contacts one application may have. */
  maxPerApplication: 20,
} as const;

/** Accepted formats of the recruiter contact fields. */
export const RECRUITER_CONTACT_FORMATS = {
  /**
   * Characters an email address may contain, checked on top of `@IsEmail()`. It
   * rejects whitespace, quotes, angle brackets, backslashes, commas, semicolons,
   * colons, parentheses and square brackets, so quoted local parts
   * (`"<img src=x>"@example.com`), display names and IP-literal domains never pass,
   * and control and bidirectional formatting characters as in the text fields.
   */
  emailPattern: new RegExp(
    `^[^\\s"<>\\\\,;:()\\[\\]\\p{Cc}${BIDI_CONTROL_CHARACTER_CLASS}]+$`,
    'u',
  ),
  /** Validation message for `emailPattern`. */
  emailMessage:
    'email must not contain whitespace, quotes, angle brackets, backslashes, commas, semicolons, colons, parentheses, square brackets or control characters',
  /**
   * Phone number: at least one digit, plus spaces, parentheses, dots and hyphens, with
   * an optional leading `+`. Loose on purpose: numbers are written in many national
   * styles.
   */
  phonePattern: /^\+?(?=.*\d)[0-9 ().-]+$/,
  /** Validation message for `phonePattern`. */
  phoneMessage:
    'phone must contain at least one digit and only digits, spaces, parentheses, dots, hyphens and a leading +',
} as const;

/**
 * Largest accepted `position` of a move: the maximum of a PostgreSQL `integer`, the type
 * of the `position` column. A larger value would be clamped to the end of the column
 * anyway, but the contract states the bound instead of accepting any number.
 */
export const MAX_BOARD_POSITION = 2_147_483_647;

/** Accepted formats of the application fields. */
export const APPLICATION_FORMATS = {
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
  /** Logo key: a SHA-256 hash as lowercase hex, `APPLICATION_LIMITS.logoKeyLength` long. */
  logoKeyPattern: /^[0-9a-f]{64}$/,
  /** Validation message for `logoKeyPattern`. */
  logoKeyMessage: 'logoKey must be 64 lowercase hexadecimal characters',
} as const;
