import { Injectable } from '@nestjs/common';
import { ExtractionAvailabilityResponseDto } from './dto/extraction-availability-response.dto.js';
import type { ExtractionQuotaDto } from './dto/extraction-quota.dto.js';
import { VacancyExtractionResponseDto } from './dto/vacancy-extraction-response.dto.js';
import type { ExtractionQuota } from './quota/interfaces/extraction-quota.interface.js';
import type { VacancyExtractionAvailability } from './interfaces/vacancy-extraction-availability.interface.js';
import type { VacancyExtractionOutcome } from './interfaces/vacancy-extraction-outcome.interface.js';

/** Turns the service results into the public response DTOs. */
@Injectable()
export class VacancyExtractionResponseMapper {
  /**
   * @param outcome - A successful extraction.
   * @returns The response body of `POST /applications/extract`.
   */
  toExtractionResponse(
    outcome: VacancyExtractionOutcome,
  ): VacancyExtractionResponseDto {
    return {
      company: outcome.draft.company,
      role: outcome.draft.role,
      notes: outcome.draft.notes,
      notesShortened: outcome.draft.notesShortened,
      logoKey: outcome.logoKey,
      quota: this.toQuotaDto(outcome.quota),
    };
  }

  /**
   * @param availability - The status and quota of the user.
   * @returns The response body of `GET /applications/extract/availability`.
   */
  toAvailabilityResponse(
    availability: VacancyExtractionAvailability,
  ): ExtractionAvailabilityResponseDto {
    return {
      status: availability.status,
      quota:
        availability.quota === null
          ? null
          : this.toQuotaDto(availability.quota),
    };
  }

  /** Copies the three quota fields; nothing else of the internal shape leaves the API. */
  private toQuotaDto(quota: ExtractionQuota): ExtractionQuotaDto {
    return {
      limit: quota.limit,
      remaining: quota.remaining,
      resetsAt: quota.resetsAt,
    };
  }
}
