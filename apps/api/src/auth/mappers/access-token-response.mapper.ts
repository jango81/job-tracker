import { Injectable } from '@nestjs/common';
import { ACCESS_TOKEN_TYPE } from '../auth.constants.js';
import { AccessTokenResponseDto } from '../dto/access-token-response.dto.js';
import type { IssuedAccessToken } from '../interfaces/issued-access-token.interface.js';

/** Maps issued tokens to the response body; the refresh token never goes into it. */
@Injectable()
export class AccessTokenResponseMapper {
  /**
   * @param issued - Tokens of a session; only the access token part is used.
   * @returns The response DTO.
   */
  toResponse(issued: IssuedAccessToken): AccessTokenResponseDto {
    const dto = new AccessTokenResponseDto();
    dto.accessToken = issued.accessToken;
    dto.tokenType = ACCESS_TOKEN_TYPE;
    dto.expiresIn = issued.expiresIn;
    return dto;
  }
}
