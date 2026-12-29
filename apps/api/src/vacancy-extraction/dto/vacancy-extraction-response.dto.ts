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

  /**
   * Facts from the page as short labelled lines, or `null`. Text with `**label**` bold labels,
   * line breaks and `- ` bullet lines under a label. Show it as text, never as HTML.
   */
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Facts from the page as short lines. Labels are wrapped in `**` (bold), lists use `- ` bullet lines under a label, and lines are separated by line breaks. Show it as text, never as HTML.',
    example:
      '**Location:** Helsinki, hybrid\n**Employment:** Full-time, permanent\n\n**Requirements**\n- Python and PostgreSQL\n- Three years of backend development',
  })
  notes: string | null;

  /** The user's quota after this attempt. */
  @ApiProperty({ type: () => ExtractionQuotaDto })
  quota: ExtractionQuotaDto;
}
