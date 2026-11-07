import { Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '@/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { JWT_STRATEGY } from '../auth.constants.js';
import { InvalidAccessTokenException } from '../exceptions/invalid-access-token.exception.js';

/**
 * Global authentication guard: every route requires a valid access token unless it
 * or its controller is marked `@Public()`. Failures become `InvalidAccessTokenException`
 * (one generic 401 problem) instead of Nest's `UnauthorizedException`.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard(JWT_STRATEGY) {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Lets public routes through and authenticates every other request.
   *
   * @param context - Execution context of the request.
   */
  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic === true) {
      return true;
    }
    return super.canActivate(context);
  }

  /**
   * Maps the Passport result: the user on success, otherwise one generic exception,
   * whatever the reason (no token, bad signature, expired, invalid claims).
   *
   * @throws InvalidAccessTokenException when authentication failed.
   */
  override handleRequest<TUser = AuthenticatedUser>(
    error: unknown,
    user: TUser | false | null | undefined,
  ): TUser {
    if (error !== null && error !== undefined) {
      throw new InvalidAccessTokenException();
    }
    if (user === false || user === null || user === undefined) {
      throw new InvalidAccessTokenException();
    }
    return user;
  }
}
