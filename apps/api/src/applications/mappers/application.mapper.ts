import { Injectable } from '@nestjs/common';
import { ApplicationResponseDto } from '../dto/application-response.dto.js';
import type { Application } from '../entities/application.entity.js';

/** Maps the internal `Application` entity to its public DTO. */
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
}
