import { ApiProperty } from '@nestjs/swagger';
import { ACCESS_TOKEN_TYPE } from '../auth.constants.js';

/**
 * Access token returned by register, login and refresh. The refresh token is never in
 * the body; it is set as the HttpOnly `refresh_token` cookie.
 */
export class AccessTokenResponseDto {
  /** Signed JWT to send as `Authorization: Bearer <accessToken>`. */
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  /** Always `Bearer`. */
  @ApiProperty({ enum: [ACCESS_TOKEN_TYPE], example: ACCESS_TOKEN_TYPE })
  tokenType: typeof ACCESS_TOKEN_TYPE;

  /** Seconds until the access token expires. */
  @ApiProperty({ type: 'integer', example: 900 })
  expiresIn: number;
}
