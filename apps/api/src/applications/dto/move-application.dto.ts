import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt, Max, Min } from 'class-validator';
import { MAX_BOARD_POSITION } from '../applications.constants.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/**
 * Body of `PATCH /api/v1/applications/:id/move`: the target state of the card, not a
 * delta, so repeating the request gives the same result. Both fields are required;
 * unknown fields such as `userId` or `boardOrder` are rejected by the global
 * `ValidationPipe` (`forbidNonWhitelisted`).
 */
export class MoveApplicationDto {
  /** Board column to put the card in; may be the column it is already in. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    example: ApplicationStatus.INTERVIEW,
  })
  @IsEnum(ApplicationStatus)
  status: ApplicationStatus;

  /**
   * Final zero-based index of the card in the target column, an integer from 0 to
   * `MAX_BOARD_POSITION`. A position past the end of the column is not an error: the
   * service clamps it and the card goes last.
   */
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: MAX_BOARD_POSITION,
    example: 0,
    description:
      'Final zero-based index of the card in the target column. A value past the end ' +
      'of the column places the card last; negative, fractional and values above ' +
      `${MAX_BOARD_POSITION} are rejected.`,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_BOARD_POSITION)
  position: number;
}
