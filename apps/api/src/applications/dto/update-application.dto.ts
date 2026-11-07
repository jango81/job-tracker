import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateApplicationDto } from './create-application.dto.js';

/**
 * Body of `PATCH /api/v1/applications/:id`: any subset of the create fields except
 * `status`, which changes only by moving the card. An omitted field stays unchanged.
 * `null` clears a nullable field (`vacancyUrl`, `nextStepAt`, `nextStepLabel`,
 * `notes`, which keep their own `@IsOptional()`) and is rejected for `company` and
 * `role` (`skipNullProperties: false`). Unknown fields such as `status` or
 * `boardOrder` are rejected by the global `ValidationPipe` (`forbidNonWhitelisted`).
 */
export class UpdateApplicationDto extends PartialType(
  OmitType(CreateApplicationDto, ['status'] as const),
  { skipNullProperties: false },
) {}
