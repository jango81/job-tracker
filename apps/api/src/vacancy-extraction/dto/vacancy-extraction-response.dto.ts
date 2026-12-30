import { ApiProperty } from '@nestjs/swagger';
import { ExtractionQuotaDto } from './extraction-quota.dto.js';
import { VacancyLogoDto } from './vacancy-logo.dto.js';

/**
 * Draft read from a vacancy page. Nothing is saved in the database or in storage: the client
 * fills the form and the user saves it. A company logo waits 24 hours for the save. At least
 * one of `company` and `role` is set.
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
      'Facts from the page as short lines. Labels are wrapped in `**` (bold), lists use `- ` bullet lines under a label, and lines are separated by line breaks. Show it as text, never as HTML. Null when the page gives no facts.',
    example:
      '**Location:** Helsinki, hybrid\n**Employment:** Full-time, permanent\n\n**Requirements**\n- Python and PostgreSQL\n- Three years of backend development',
  })
  notes: string | null;

  /**
   * `true` when some facts were cut to their limits, dropped for length, or left out because a
   * list had more than 15 items. Repeated items do not count. `false` when `notes` is `null`.
   */
  @ApiProperty({
    type: Boolean,
    description:
      'True when some facts were cut to their limits, dropped for length, or left out because a list had more than 15 items. Repeated items do not count. False when notes is null. Show a notice that details did not fit into the notes.',
    example: false,
  })
  notesShortened: boolean;

  /** The user's quota after this attempt. */
  @ApiProperty({ type: () => ExtractionQuotaDto })
  quota: ExtractionQuotaDto;

  /**
   * Company logo of the employer, waiting for the save, or `null` when there is none. A logo
   * that cannot be found, loaded or stored never fails the extraction; the draft is returned
   * without it.
   */
  @ApiProperty({
    type: () => VacancyLogoDto,
    nullable: true,
    description:
      'Company logo of the employer, or null. The logo waits 24 hours for the save: send `logo.draftId` as `logoDraftId` when creating the application. A logo that cannot be found, loaded or stored never fails the extraction, and the draft is returned without it.',
  })
  logo: VacancyLogoDto | null;
}
