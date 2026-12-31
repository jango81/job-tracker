import { ApiProperty } from '@nestjs/swagger';
import { LOGO_KEY } from '@/logos/logos.constants.js';
import { ExtractionQuotaDto } from './extraction-quota.dto.js';

/**
 * Draft read from a vacancy page. No application is saved: the client fills the form and the
 * user saves it. A found company logo is already stored. At least one of `company` and `role`
 * is set.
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

  /**
   * Key of the stored company logo, or `null`. Send it on `POST /applications` to attach the
   * logo; it is valid for the caller for 24 hours.
   */
  @ApiProperty({
    type: String,
    nullable: true,
    pattern: LOGO_KEY.PATTERN.source,
    minLength: LOGO_KEY.LENGTH,
    maxLength: LOGO_KEY.LENGTH,
    description:
      'Key of the stored company logo. Send it back on `POST /applications` to attach the logo. It is valid for the caller for 24 hours. Null when no logo was found or stored.',
    example: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  })
  logoKey: string | null;

  /** The user's quota after this attempt. */
  @ApiProperty({ type: () => ExtractionQuotaDto })
  quota: ExtractionQuotaDto;
}
