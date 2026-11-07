import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface.js';

/**
 * Injects the authenticated caller that the global guard attached to the request.
 * Handlers pass `userId` to services; they never read it from the body or query.
 *
 * @throws Error when used on a route without authentication (a programming error).
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    if (request.user === undefined) {
      throw new Error('@CurrentUser() used on a route without authentication');
    }
    return request.user;
  },
);
