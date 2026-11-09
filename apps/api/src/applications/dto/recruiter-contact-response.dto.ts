import { ApiProperty } from '@nestjs/swagger';
import { RECRUITER_CONTACT_LIMITS } from '../applications.constants.js';

/**
 * Public view of a recruiter contact. Never contains the application id or the owner
 * id: the client already knows the application from the request path.
 */
export class RecruiterContactResponseDto {
  /** Contact id. */
  @ApiProperty({
    format: 'uuid',
    example: '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d',
  })
  id: string;

  /** Name of the contact. */
  @ApiProperty({
    maxLength: RECRUITER_CONTACT_LIMITS.nameMaxLength,
    example: 'Jane Recruiter',
  })
  name: string;

  /** Email address; `null` when not set. */
  @ApiProperty({
    type: String,
    format: 'email',
    maxLength: RECRUITER_CONTACT_LIMITS.emailMaxLength,
    nullable: true,
    example: 'jane.recruiter@example.com',
  })
  email: string | null;

  /** Phone number; `null` when not set. */
  @ApiProperty({
    type: String,
    maxLength: RECRUITER_CONTACT_LIMITS.phoneMaxLength,
    nullable: true,
    example: '+380 44 123-45-67',
  })
  phone: string | null;

  /** Link to a profile of the contact (for example LinkedIn); `null` when not set. */
  @ApiProperty({
    type: String,
    format: 'uri',
    maxLength: RECRUITER_CONTACT_LIMITS.profileUrlMaxLength,
    nullable: true,
    example: 'https://www.linkedin.com/in/jane-recruiter',
  })
  profileUrl: string | null;

  /** Free-text note; `null` when not set. */
  @ApiProperty({
    type: String,
    maxLength: RECRUITER_CONTACT_LIMITS.noteMaxLength,
    nullable: true,
    example: 'Prefers email in the morning.',
  })
  note: string | null;

  /** When the contact was created (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  createdAt: Date;

  /** When the contact was last changed (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  updatedAt: Date;
}
