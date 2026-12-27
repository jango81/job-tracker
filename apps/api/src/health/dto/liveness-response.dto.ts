import { ApiProperty } from '@nestjs/swagger';

/**
 * Body of `GET /api/v1/health/live`. It only says that the process answers HTTP; it
 * reports nothing about PostgreSQL or Redis.
 */
export class LivenessResponseDto {
  /** Always `ok` while the process serves requests. */
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status: 'ok';
}
