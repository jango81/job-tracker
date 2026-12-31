import { ApiProperty } from '@nestjs/swagger';
import { LOGO_KEY } from '@/logos/logos.constants.js';
import {
  APPLICATION_FORMATS,
  APPLICATION_LIMITS,
} from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/** Public view of a job application. Never contains the owner id. */
export class ApplicationResponseDto {
  /** Application id. */
  @ApiProperty({
    format: 'uuid',
    example: '5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d',
  })
  id: string;

  /** Company name. */
  @ApiProperty({
    maxLength: APPLICATION_LIMITS.companyMaxLength,
    example: 'Acme Corp',
  })
  company: string;

  /** Role (vacancy title). */
  @ApiProperty({
    maxLength: APPLICATION_LIMITS.roleMaxLength,
    example: 'Backend Developer',
  })
  role: string;

  /** Link to the vacancy; `null` when not set. */
  @ApiProperty({
    type: String,
    format: 'uri',
    maxLength: APPLICATION_LIMITS.vacancyUrlMaxLength,
    nullable: true,
    example: 'https://jobs.example.com/backend-developer',
  })
  vacancyUrl: string | null;

  /** Hiring stage: the board column of the card. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    example: ApplicationStatus.APPLIED,
  })
  status: ApplicationStatus;

  /** Zero-based position of the card in its column. */
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  position: number;

  /** When the next step happens (ISO 8601, UTC); `null` when none is planned. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-11-20T13:00:00.000Z',
  })
  nextStepAt: Date | null;

  /** What the next step is; `null` when not set. */
  @ApiProperty({
    type: String,
    maxLength: APPLICATION_LIMITS.nextStepLabelMaxLength,
    nullable: true,
    example: 'Technical interview',
  })
  nextStepLabel: string | null;

  /** Free-text notes; `null` when not set. */
  @ApiProperty({
    type: String,
    maxLength: APPLICATION_LIMITS.notesMaxLength,
    nullable: true,
    example: 'Referred by a former colleague.',
  })
  notes: string | null;

  /** Object key of the company logo (SHA-256 hex); `null` when there is none. */
  @ApiProperty({
    type: String,
    pattern: LOGO_KEY.PATTERN.source,
    minLength: LOGO_KEY.LENGTH,
    maxLength: LOGO_KEY.LENGTH,
    nullable: true,
    example: null,
  })
  logoKey: string | null;

  /** When the application was created (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  createdAt: Date;

  /** When the application was last changed (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  updatedAt: Date;
}
