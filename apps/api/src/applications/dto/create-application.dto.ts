import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { BlankToNull } from '@/common/decorators/blank-to-null.decorator.js';
import { Trim } from '@/common/decorators/trim.decorator.js';
import {
  COMPANY_MAX_LENGTH,
  MULTI_LINE_TEXT_MESSAGE,
  MULTI_LINE_TEXT_PATTERN,
  NEXT_STEP_LABEL_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  RFC_3339_DATE_TIME_PATTERN,
  ROLE_MAX_LENGTH,
  SINGLE_LINE_TEXT_MESSAGE,
  SINGLE_LINE_TEXT_PATTERN,
  TEXT_MIN_LENGTH,
  VACANCY_URL_MAX_LENGTH,
  VACANCY_URL_PROTOCOLS,
} from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/**
 * Body of `POST /api/v1/applications`.
 *
 * Single-line texts (`company`, `role`, `vacancyUrl`, `nextStepLabel`) are trimmed
 * before validation, so whitespace-only values are rejected as empty and stored values
 * never carry stray spaces. `notes` is free multi-line text and is kept as sent,
 * except that an empty or whitespace-only value becomes `null`.
 * Texts may not contain control characters (PostgreSQL rejects NUL in `varchar`);
 * only `notes` may contain tabs and line breaks.
 * Optional nullable fields may be omitted or sent as `null`; both mean "not set".
 */
export class CreateApplicationDto {
  /** Company name, 1-200 characters after trimming. */
  @ApiProperty({
    minLength: TEXT_MIN_LENGTH,
    maxLength: COMPANY_MAX_LENGTH,
    example: 'Acme Corp',
  })
  @Trim()
  @IsString()
  @Length(TEXT_MIN_LENGTH, COMPANY_MAX_LENGTH)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  company: string;

  /** Role (vacancy title), 1-200 characters after trimming. */
  @ApiProperty({
    minLength: TEXT_MIN_LENGTH,
    maxLength: ROLE_MAX_LENGTH,
    example: 'Backend Developer',
  })
  @Trim()
  @IsString()
  @Length(TEXT_MIN_LENGTH, ROLE_MAX_LENGTH)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  role: string;

  /**
   * Link to the vacancy: an absolute `http` or `https` URL, at most 2048 characters.
   * Credentials (`user:pass@host`, `user@host`) are rejected, so a link cannot pose as
   * another site when displayed (`https://linkedin.com@evil.com`). Internal hosts such
   * as `127.0.0.1` or `169.254.169.254` are accepted on purpose: the API never fetches
   * the link. Any future server-side fetch must block private, loopback and link-local
   * addresses.
   */
  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    maxLength: VACANCY_URL_MAX_LENGTH,
    nullable: true,
    example: 'https://jobs.example.com/backend-developer',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(VACANCY_URL_MAX_LENGTH)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  @IsUrl({
    protocols: VACANCY_URL_PROTOCOLS,
    require_protocol: true,
    disallow_auth: true,
  })
  vacancyUrl?: string | null;

  /**
   * Board column to create the card in; the service uses `wishlist` when it is
   * omitted. The card goes to the end of the column. `null` is rejected.
   */
  @ApiPropertyOptional({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    default: ApplicationStatus.WISHLIST,
  })
  // Unlike `@IsOptional()`, only a missing value skips validation; `null` is invalid.
  @ValidateIf((_object: object, value: unknown) => value !== undefined)
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  /**
   * When the next step happens: an RFC 3339 date-time with an explicit offset (`Z` or
   * `+hh:mm`/`-hh:mm`); seconds and a fraction are optional. Kept as a string here;
   * `ApplicationMapper` converts it to a `Date`, which keeps millisecond precision, so
   * digits after the third fractional one are dropped.
   */
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'RFC 3339 date-time with a time zone offset (`Z` or `+hh:mm`/`-hh:mm`), for ' +
      'example `2026-11-20T14:00:00+01:00`. Seconds and a fraction are optional; ' +
      'precision is kept to milliseconds.',
    example: '2026-11-20T14:00:00+01:00',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(RFC_3339_DATE_TIME_PATTERN, {
    message:
      'nextStepAt must be an RFC 3339 date-time with a time zone offset, for example 2026-11-20T14:00:00Z',
  })
  nextStepAt?: string | null;

  /** What the next step is, 1-200 characters after trimming. */
  @ApiPropertyOptional({
    type: String,
    minLength: TEXT_MIN_LENGTH,
    maxLength: NEXT_STEP_LABEL_MAX_LENGTH,
    nullable: true,
    example: 'Technical interview',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(TEXT_MIN_LENGTH, NEXT_STEP_LABEL_MAX_LENGTH)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  nextStepLabel?: string | null;

  /**
   * Free-text notes, at most 10000 characters, kept as sent. Tabs and line breaks are
   * allowed; other control characters are not. An empty or whitespace-only value is
   * stored as `null`, like an explicit `null` (on update it clears the notes).
   */
  @ApiPropertyOptional({
    type: String,
    maxLength: NOTES_MAX_LENGTH,
    nullable: true,
    description:
      'Free-text notes, kept as sent. An empty or whitespace-only value is stored ' +
      'as `null`.',
    example: 'Referred by a former colleague.',
  })
  @BlankToNull()
  @IsOptional()
  @IsString()
  @MaxLength(NOTES_MAX_LENGTH)
  @Matches(MULTI_LINE_TEXT_PATTERN, { message: MULTI_LINE_TEXT_MESSAGE })
  notes?: string | null;
}
