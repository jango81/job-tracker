import { Injectable } from '@nestjs/common';
import { StatusHistoryEntryResponseDto } from '../dto/status-history-entry-response.dto.js';
import { StatusHistoryResponseDto } from '../dto/status-history-response.dto.js';
import type { StatusHistoryEntry } from '../entities/status-history-entry.entity.js';

/** Maps between the internal `StatusHistoryEntry` entity and its DTOs. */
@Injectable()
export class StatusHistoryMapper {
  /**
   * Copies only the public fields, so a new entity column never leaks by accident.
   *
   * @param entries - Stored entries of one application, in the order to return.
   * @returns The response body; it never contains the application id.
   */
  toResponse(entries: readonly StatusHistoryEntry[]): StatusHistoryResponseDto {
    const dto = new StatusHistoryResponseDto();
    dto.items = entries.map((entry) => this.toEntry(entry));
    return dto;
  }

  private toEntry(entry: StatusHistoryEntry): StatusHistoryEntryResponseDto {
    const dto = new StatusHistoryEntryResponseDto();
    dto.id = entry.id;
    dto.fromStatus = entry.fromStatus;
    dto.toStatus = entry.toStatus;
    dto.changedAt = entry.changedAt;
    return dto;
  }
}
