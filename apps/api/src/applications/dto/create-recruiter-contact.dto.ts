import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { BlankToNull } from '@/common/decorators/blank-to-null.decorator.js';
import { IsWebLink } from '@/common/decorators/is-web-link.decorator.js';
import { Trim } from '@/common/decorators/trim.decorator.js';
import {
  MULTI_LINE_TEXT_MESSAGE,
  MULTI_LINE_TEXT_PATTERN,
  SINGLE_LINE_TEXT_MESSAGE,
  SINGLE_LINE_TEXT_PATTERN,
} from '@/common/validation/text-patterns.js';
import {
  RECRUITER_CONTACT_FORMATS,
  RECRUITER_CONTACT_LIMITS,
} from '../applications.constants.js';

/**
 * Body of `POST /api/v1/applications/:id/contacts`: a recruiter or another contact
 * person of the application.
 *
 * Single-line texts (`name`, `email`, `phone`, `profileUrl`) are trimmed before
 * validation, so whitespace-only values are rejected and stored values never carry
 * stray spaces. `note` is free multi-line text and is kept as sent, except that an
 * empty or whitespace-only value becomes `null`. Optional nullable fields may be
 * omitted or sent as `null`; both mean "not set".
 */
export class CreateRecruiterContactDto {
  /** Name of the contact, 1-200 characters after trimming. */
  @ApiProperty({
    minLength: RECRUITER_CONTACT_LIMITS.nameMinLength,
    maxLength: RECRUITER_CONTACT_LIMITS.nameMaxLength,
    example: 'Jane Recruiter',
  })
  @Trim()
  @IsString()
  @Length(
    RECRUITER_CONTACT_LIMITS.nameMinLength,
    RECRUITER_CONTACT_LIMITS.nameMaxLength,
  )
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  name: string;

  /**
   * Email address, at most 254 characters after trimming. Stored as sent, not
   * lowercased. Quoted local parts, display names, IP-literal domains and characters
   * such as `<`, `>` or `"` are rejected (`RECRUITER_CONTACT_FORMATS.emailPattern`).
   */
  @ApiPropertyOptional({
    type: String,
    format: 'email',
    maxLength: RECRUITER_CONTACT_LIMITS.emailMaxLength,
    nullable: true,
    example: 'jane.recruiter@example.com',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(RECRUITER_CONTACT_LIMITS.emailMaxLength)
  @IsEmail()
  @Matches(RECRUITER_CONTACT_FORMATS.emailPattern, {
    message: RECRUITER_CONTACT_FORMATS.emailMessage,
  })
  email?: string | null;

  /**
   * Phone number, at most 50 characters after trimming: at least one digit, plus
   * spaces, parentheses, dots, hyphens and an optional leading `+`.
   */
  @ApiPropertyOptional({
    type: String,
    maxLength: RECRUITER_CONTACT_LIMITS.phoneMaxLength,
    pattern: RECRUITER_CONTACT_FORMATS.phonePattern.source,
    nullable: true,
    example: '+380 44 123-45-67',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(RECRUITER_CONTACT_LIMITS.phoneMaxLength)
  @Matches(RECRUITER_CONTACT_FORMATS.phonePattern, {
    message: RECRUITER_CONTACT_FORMATS.phoneMessage,
  })
  phone?: string | null;

  /**
   * Link to a profile of the contact (for example LinkedIn): an absolute `http` or
   * `https` URL without credentials, at most 2048 characters after trimming (see
   * `IsWebLink`). Any host is accepted.
   */
  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    maxLength: RECRUITER_CONTACT_LIMITS.profileUrlMaxLength,
    nullable: true,
    example: 'https://www.linkedin.com/in/jane-recruiter',
  })
  @IsOptional()
  @IsWebLink(RECRUITER_CONTACT_LIMITS.profileUrlMaxLength)
  profileUrl?: string | null;

  /**
   * Free-text note, at most 2000 characters, kept as sent. Tabs and line breaks are
   * allowed; other control characters are not. An empty or whitespace-only value is
   * stored as `null`, like an explicit `null` (on update it clears the note).
   */
  @ApiPropertyOptional({
    type: String,
    maxLength: RECRUITER_CONTACT_LIMITS.noteMaxLength,
    nullable: true,
    description:
      'Free-text note, kept as sent. An empty or whitespace-only value is stored ' +
      'as `null`.',
    example: 'Prefers email in the morning.',
  })
  @BlankToNull()
  @IsOptional()
  @IsString()
  @MaxLength(RECRUITER_CONTACT_LIMITS.noteMaxLength)
  @Matches(MULTI_LINE_TEXT_PATTERN, { message: MULTI_LINE_TEXT_MESSAGE })
  note?: string | null;
}
