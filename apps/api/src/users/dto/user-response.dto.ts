import { ApiProperty } from '@nestjs/swagger';

/** Public view of a user account. Contains no credentials. */
export class UserResponseDto {
  /** User id. */
  @ApiProperty({
    format: 'uuid',
    example: '6f1c2d0e-3b1a-4c55-9a39-0d3f7f1e8a10',
  })
  id: string;

  /** Login email, in lowercase. */
  @ApiProperty({ format: 'email', example: 'jane.doe@example.com' })
  email: string;

  /** When the account was created (ISO 8601, UTC). */
  @ApiProperty({ format: 'date-time', example: '2026-11-07T10:15:30.000Z' })
  createdAt: Date;
}
