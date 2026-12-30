import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Equals, ValidateIf } from 'class-validator';
import { CreateApplicationDto } from './create-application.dto.js';

/**
 * Body of `PATCH /api/v1/applications/:id`: any subset of the create fields except
 * `status`, which changes only by moving the card. An omitted field stays unchanged.
 * `null` clears a nullable field (`vacancyUrl`, `nextStepAt`, `nextStepLabel`,
 * `notes`, which keep their own `@IsOptional()`) and is rejected for `company` and
 * `role` (`skipNullProperties: false`). Unknown fields such as `status` or
 * `position` are rejected by the global `ValidationPipe` (`forbidNonWhitelisted`).
 * `logoKey` is not inherited: it can only be removed, never set.
 */
export class UpdateApplicationDto extends PartialType(
  OmitType(CreateApplicationDto, ['status', 'logoKey'] as const),
  { skipNullProperties: false },
) {
  /** `null` removes the logo; omitted leaves it unchanged. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: [null],
    description:
      'Only `null` is accepted and removes the logo. A logo cannot be set here.',
  })
  // Unlike `@IsOptional()`, only a missing value skips validation, so `null` is checked too.
  @ValidateIf((_object: object, value: unknown) => value !== undefined)
  @Equals(null, { message: 'logoKey can only be null, which removes the logo' })
  logoKey?: null;
}
