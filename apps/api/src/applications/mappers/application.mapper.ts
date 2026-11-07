import { Injectable } from '@nestjs/common';
import { ApplicationResponseDto } from '../dto/application-response.dto.js';
import type { UpdateApplicationDto } from '../dto/update-application.dto.js';
import type { Application } from '../entities/application.entity.js';
import type { ApplicationChanges } from '../interfaces/application-changes.interface.js';

/** Maps between the internal `Application` entity and its DTOs. */
@Injectable()
export class ApplicationMapper {
  /**
   * Copies only the public fields, so a new entity column never leaks by accident.
   *
   * @param application - The stored application.
   * @returns The DTO sent to the client; it never contains the owner id.
   */
  toResponse(application: Application): ApplicationResponseDto {
    const dto = new ApplicationResponseDto();
    dto.id = application.id;
    dto.company = application.company;
    dto.role = application.role;
    dto.vacancyUrl = application.vacancyUrl;
    dto.status = application.status;
    dto.boardOrder = application.boardOrder;
    dto.nextStepAt = application.nextStepAt;
    dto.nextStepLabel = application.nextStepLabel;
    dto.notes = application.notes;
    dto.createdAt = application.createdAt;
    dto.updatedAt = application.updatedAt;
    return dto;
  }

  /**
   * Turns an update body into column values. Only properties present in the body are
   * included; `null` is kept (it clears the field) and `nextStepAt` becomes a `Date`.
   * Fields are copied one by one, so nothing outside the editable set can get in.
   *
   * @param dto - Validated update body.
   * @returns The values to write; empty when the body changes nothing.
   */
  toChanges(dto: UpdateApplicationDto): ApplicationChanges {
    const changes: ApplicationChanges = {};
    if (dto.company !== undefined) {
      changes.company = dto.company;
    }
    if (dto.role !== undefined) {
      changes.role = dto.role;
    }
    if (dto.vacancyUrl !== undefined) {
      changes.vacancyUrl = dto.vacancyUrl;
    }
    if (dto.nextStepAt !== undefined) {
      changes.nextStepAt =
        dto.nextStepAt === null ? null : new Date(dto.nextStepAt);
    }
    if (dto.nextStepLabel !== undefined) {
      changes.nextStepLabel = dto.nextStepLabel;
    }
    if (dto.notes !== undefined) {
      changes.notes = dto.notes;
    }
    return changes;
  }
}
