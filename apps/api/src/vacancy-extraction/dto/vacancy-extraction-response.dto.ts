import { ApiProperty } from '@nestjs/swagger';
import { ExtractionQuotaDto } from './extraction-quota.dto.js';

/**
 * Draft read from a vacancy page. Nothing is saved: the client fills the form and the user
 * saves it. At least one of `company` and `role` is set.
 */
export class VacancyExtractionResponseDto {
  /** Hiring employer as written on the page, or `null`. */
  @ApiProperty({ type: String, nullable: true, example: 'Acme Oy' })
  company: string | null;

  /** Job title as written on the page, or `null`. */
  @ApiProperty({ type: String, nullable: true, example: 'Backend Developer' })
  role: string | null;

  /** Plain-text facts from the page, or `null`. */
  @ApiProperty({ type: String, nullable: true })
  notes: string | null;

  /** The user's quota after this attempt. */
  @ApiProperty({ type: () => ExtractionQuotaDto })
  quota: ExtractionQuotaDto;
}
