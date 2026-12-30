import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Equals, ValidateIf } from 'class-validator';
import { CreateApplicationDto } from './create-application.dto.js';

/**
 * Body of `PATCH /api/v1/applications/:id`: any subset of the create fields except `status`,
 * which changes only by moving the card, and except `logoDraftId`, which is accepted only on
 * create. An omitted field stays unchanged. `null` clears a nullable field (`vacancyUrl`,
 * `nextStepAt`, `nextStepLabel`, `notes`, which keep their own `@IsOptional()`) and is rejected
 * for `company` and `role` (`skipNullProperties: false`). `logoUrl` accepts only `null`, which
 * removes the logo. Unknown fields such as `status` or `position` are rejected by the global
 * `ValidationPipe` (`forbidNonWhitelisted`).
 */
export class UpdateApplicationDto extends PartialType(
  OmitType(CreateApplicationDto, ['status', 'logoDraftId'] as const),
  { skipNullProperties: false },
) {
  /**
   * `null` removes the company logo. Any string is refused: a logo is attached only on create,
   * with `logoDraftId`. A company change to a different company also removes the logo; see
   * `ApplicationsService.update`.
   */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Only `null` is accepted: it removes the company logo. A logo is attached on create with ' +
      '`logoDraftId`; a string is rejected.',
    example: null,
  })
  @ValidateIf((_object: object, value: unknown) => value !== undefined)
  @Equals(null, {
    message:
      'logoUrl can only be null, which removes the logo; a logo is attached on create with logoDraftId',
  })
  logoUrl?: null;
}
