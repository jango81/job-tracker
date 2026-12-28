import { ApiProperty } from '@nestjs/swagger';

/** The user's daily vacancy extraction quota. */
export class ExtractionQuotaDto {
  /** Attempts per UTC day. */
  @ApiProperty({ example: 30 })
  limit: number;

  /** Attempts left today; never negative. */
  @ApiProperty({ example: 27 })
  remaining: number;

  /** Next midnight UTC, ISO 8601 without milliseconds. */
  @ApiProperty({ example: '2026-12-29T00:00:00Z' })
  resetsAt: string;
}
