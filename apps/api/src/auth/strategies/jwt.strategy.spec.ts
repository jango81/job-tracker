import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { InvalidAccessTokenException } from '../exceptions/invalid-access-token.exception.js';
import { JwtStrategy } from './jwt.strategy.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-chars';
const USER_ID = '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60';
const SESSION_ID = '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12';

describe('JwtStrategy.validate', () => {
  let strategy: JwtStrategy;

  beforeEach(() => {
    strategy = new JwtStrategy(
      new ConfigService<EnvironmentVariables, true>({
        JWT_ACCESS_SECRET: SECRET,
      }),
    );
  });

  it('returns the user and session ids from sub and sid', () => {
    const user = strategy.validate({ sub: USER_ID, sid: SESSION_ID });

    expect(user).toEqual({ userId: USER_ID, sessionId: SESSION_ID });
  });

  it('throws InvalidAccessTokenException when sid is missing', () => {
    expect(() => strategy.validate({ sub: USER_ID })).toThrow(
      InvalidAccessTokenException,
    );
  });

  it('throws InvalidAccessTokenException when sub is not a UUID', () => {
    expect(() => strategy.validate({ sub: 'admin', sid: SESSION_ID })).toThrow(
      InvalidAccessTokenException,
    );
  });

  it('throws InvalidAccessTokenException when sid is not a string', () => {
    expect(() => strategy.validate({ sub: USER_ID, sid: 42 })).toThrow(
      InvalidAccessTokenException,
    );
  });
});
