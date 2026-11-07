import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import type { AccessTokenPayload } from './interfaces/access-token-payload.interface.js';
import type { IssuedAccessToken } from './interfaces/issued-access-token.interface.js';

/**
 * Issues short-lived access tokens. Algorithm, secret and lifetime come from the
 * `JwtModule` configuration (see `JwtConfigFactory`).
 */
@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Signs an access token for a session.
   *
   * @param userId - Becomes the `sub` claim.
   * @param sessionId - Becomes the `sid` claim.
   * @returns The token and its lifetime in seconds.
   */
  async issue(userId: string, sessionId: string): Promise<IssuedAccessToken> {
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId };
    const accessToken = await this.jwt.signAsync(payload);
    return {
      accessToken,
      expiresIn: this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
    };
  }
}
