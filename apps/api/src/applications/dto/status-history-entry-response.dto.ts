import { ApiProperty } from '@nestjs/swagger';
import { ApplicationStatus } from '../enums/application-status.enum.js';

/** Public view of one status change of an application. Never contains the application id. */
export class StatusHistoryEntryResponseDto {
  /** Id of the history entry. */
  @ApiProperty({
    format: 'uuid',
    example: '9b7e1d4c-3a5f-4c2b-8e6d-1f0a2b3c4d5e',
  })
  id: string;

  /** Status before the change; `null` for the first entry, written when the application was created. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    nullable: true,
    example: ApplicationStatus.WISHLIST,
  })
  fromStatus: ApplicationStatus | null;

  /** Status after the change. */
  @ApiProperty({
    enum: ApplicationStatus,
    enumName: 'ApplicationStatus',
    example: ApplicationStatus.APPLIED,
  })
  toStatus: ApplicationStatus;

  /** When the status changed (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  changedAt: Date;
}
