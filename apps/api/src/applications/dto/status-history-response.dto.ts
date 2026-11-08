import { ApiProperty } from '@nestjs/swagger';
import { StatusHistoryEntryResponseDto } from './status-history-entry-response.dto.js';

/**
 * Status history of one application. The entries are wrapped in an object, not returned
 * as a bare array, so pagination members can be added later without breaking clients.
 */
export class StatusHistoryResponseDto {
  /** Status changes, oldest first. The first entry has a `null` `fromStatus`. */
  @ApiProperty({ type: () => [StatusHistoryEntryResponseDto] })
  items: StatusHistoryEntryResponseDto[];
}
