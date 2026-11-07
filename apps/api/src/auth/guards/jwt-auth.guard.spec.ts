import { Controller, Get } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { Public } from '@/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import { InvalidAccessTokenException } from '../exceptions/invalid-access-token.exception.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const AUTHENTICATED_USER: AuthenticatedUser = {
  userId: '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60',
  sessionId: '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12',
};

/** A controller marked public as a whole. */
@Public()
@Controller('public-fixture')
class PublicFixtureController {
  @Get()
  open(): void {}
}

/** A protected controller with one public route. */
@Controller('protected-fixture')
class MixedFixtureController {
  @Get('open')
  @Public()
  open(): void {}
}

/** Builds the execution context of a request without any Authorization header. */
function buildContext(
  controller: new (...args: never[]) => object,
  methodName: string,
): ExecutionContextHost {
  const handler: unknown = Reflect.get(controller.prototype, methodName);
  if (typeof handler !== 'function') {
    throw new Error(`${controller.name} has no method ${methodName}`);
  }
  return new ExecutionContextHost([{ headers: {} }, {}], controller, handler);
}

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    guard = new JwtAuthGuard(new Reflector());
  });

  describe('canActivate', () => {
    it('lets a request to a public controller through without a token', async () => {
      const allowed = await guard.canActivate(
        buildContext(PublicFixtureController, 'open'),
      );

      expect(allowed).toBe(true);
    });

    it('lets a request to a public route of a protected controller through', async () => {
      const allowed = await guard.canActivate(
        buildContext(MixedFixtureController, 'open'),
      );

      expect(allowed).toBe(true);
    });
  });

  describe('handleRequest', () => {
    it('returns the authenticated user when Passport succeeded', () => {
      const user = guard.handleRequest(null, AUTHENTICATED_USER);

      expect(user).toBe(AUTHENTICATED_USER);
    });

    it('throws InvalidAccessTokenException when no user was authenticated', () => {
      expect(() => guard.handleRequest(null, false)).toThrow(
        InvalidAccessTokenException,
      );
    });

    it('throws InvalidAccessTokenException instead of the strategy error', () => {
      expect(() =>
        guard.handleRequest(new Error('jwt expired'), false),
      ).toThrow(InvalidAccessTokenException);
    });
  });
});
