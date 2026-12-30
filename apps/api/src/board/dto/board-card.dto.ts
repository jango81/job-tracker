import { ApiProperty } from '@nestjs/swagger';
import { APPLICATION_LIMITS } from '@/applications/applications.constants.js';

/**
 * A card on the board: the summary of one application. It has no `notes`, link, owner
 * id or position (the position is the index of the card in its column), so a large
 * board stays small on the wire. Contacts are not included, only their number.
 */
export class BoardCardDto {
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

  /**
   * Public address of the company logo; `null` when the application has no logo or logo
   * storage is off. Logos cannot be saved yet, so it is `null` for now.
   */
  @ApiProperty({
    type: String,
    format: 'uri',
    nullable: true,
    example:
      'https://storage.example.com/company-logos/bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6.webp',
  })
  logoUrl: string | null;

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

  /** Number of recruiter contacts of the application; `0` when it has none. */
  @ApiProperty({ type: 'integer', minimum: 0, example: 2 })
  contactCount: number;
}
