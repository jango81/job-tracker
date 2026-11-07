import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { isUUID } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  JWT_STRATEGY,
} from '../auth.constants.js';
import { InvalidAccessTokenException } from '../exceptions/invalid-access-token.exception.js';

/**
 * Validates the access token from `Authorization: Bearer`: HS256 only (so `alg: none`
 * and other algorithms are rejected), signed with `JWT_ACCESS_SECRET`, issued by
 * `ACCESS_TOKEN_ISSUER` for `ACCESS_TOKEN_AUDIENCE`, not expired.
 *
 * It is stateless and does not query the database: a token stays valid until it
 * expires (at most `JWT_ACCESS_TTL_SECONDS`), even after logout.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, JWT_STRATEGY) {
  constructor(config: ConfigService<EnvironmentVariables, true>) {
    // Keep secret, algorithm, issuer and audience in sync with JwtConfigFactory, which
    // signs the tokens.
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      ignoreExpiration: false,
    });
  }

  /**
   * Turns the verified claims into the authenticated caller.
   *
   * @param payload - Claims of a token whose signature and expiry are already verified.
   * @returns The user and session ids.
   * @throws InvalidAccessTokenException when `sub` or `sid` is not a UUID.
   */
  validate(payload: unknown): AuthenticatedUser {
    if (typeof payload !== 'object' || payload === null) {
      throw new InvalidAccessTokenException();
    }
    const sub: unknown = Reflect.get(payload, 'sub');
    const sid: unknown = Reflect.get(payload, 'sid');
    if (
      typeof sub !== 'string' ||
      typeof sid !== 'string' ||
      !isUUID(sub) ||
      !isUUID(sid)
    ) {
      throw new InvalidAccessTokenException();
    }
    return { userId: sub, sessionId: sid };
  }
}
