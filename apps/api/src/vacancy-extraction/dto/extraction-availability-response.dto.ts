import { ApiProperty } from '@nestjs/swagger';
import { ExtractionAvailabilityStatus } from '../enums/extraction-availability-status.enum.js';
import { ExtractionQuotaDto } from './extraction-quota.dto.js';

/** Whether vacancy extraction can be used, and the user's quota when it can be shown. */
export class ExtractionAvailabilityResponseDto {
  /**
   * `available`: attempts are possible (possibly none left). `disabled`: no model is
   * configured, the button is hidden. `unavailable-today`: the application-wide limit is used up.
   */
  @ApiProperty({
    enum: ExtractionAvailabilityStatus,
    example: ExtractionAvailabilityStatus.AVAILABLE,
  })
  status: ExtractionAvailabilityStatus;

  /** The user's quota; `null` when the status is `disabled`. */
  @ApiProperty({ type: () => ExtractionQuotaDto, nullable: true })
  quota: ExtractionQuotaDto | null;
}
