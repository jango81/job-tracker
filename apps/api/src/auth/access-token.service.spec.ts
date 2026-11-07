import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { AccessTokenService } from './access-token.service.js';
import { JwtConfigFactory } from './jwt-config.factory.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-chars';
const OTHER_SECRET = 'another-secret-that-is-at-least-32-chars!';
const TTL_SECONDS = 900;
const USER_ID = '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60';
const SESSION_ID = '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12';
/** 2026-03-01T12:00:00Z */
const NOW = new Date('2026-03-01T12:00:00.000Z');
const NOW_SECONDS = 1_772_366_400;

const ISSUER = 'job-tracker-api';
const AUDIENCE = 'job-tracker-api:access';

interface DecodedToken {
  header: { alg: string; typ: string };
  payload: {
    sub: string;
    sid: string;
    iat: number;
    exp: number;
    iss: string;
    aud: string;
  };
}

describe('AccessTokenService.issue', () => {
  let jwt: JwtService;
  let service: AccessTokenService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const config = new ConfigService<EnvironmentVariables, true>({
      JWT_ACCESS_SECRET: SECRET,
      JWT_ACCESS_TTL_SECONDS: TTL_SECONDS,
    });
    jwt = new JwtService(new JwtConfigFactory(config).createJwtOptions());
    service = new AccessTokenService(jwt, config);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the user id into sub and the session id into sid', async () => {
    const { accessToken } = await service.issue(USER_ID, SESSION_ID);

    expect(jwt.decode<DecodedToken['payload']>(accessToken)).toMatchObject({
      sub: USER_ID,
      sid: SESSION_ID,
    });
  });

  it('sets exp to iat plus the configured lifetime', async () => {
    const { accessToken } = await service.issue(USER_ID, SESSION_ID);

    expect(jwt.decode<DecodedToken['payload']>(accessToken)).toMatchObject({
      iat: NOW_SECONDS,
      exp: NOW_SECONDS + TTL_SECONDS,
    });
  });

  it('sets the issuer and audience claims of access tokens', async () => {
    const { accessToken } = await service.issue(USER_ID, SESSION_ID);

    expect(jwt.decode<DecodedToken['payload']>(accessToken)).toMatchObject({
      iss: ISSUER,
      aud: AUDIENCE,
    });
  });

  it('returns the configured lifetime as expiresIn', async () => {
    const { expiresIn } = await service.issue(USER_ID, SESSION_ID);

    expect(expiresIn).toBe(TTL_SECONDS);
  });

  it('signs the token with HS256', async () => {
    const { accessToken } = await service.issue(USER_ID, SESSION_ID);

    const decoded = jwt.decode<DecodedToken>(accessToken, { complete: true });

    expect(decoded.header).toEqual({ alg: 'HS256', typ: 'JWT' });
  });
});

describe('JwtConfigFactory', () => {
  const config = new ConfigService<EnvironmentVariables, true>({
    JWT_ACCESS_SECRET: SECRET,
    JWT_ACCESS_TTL_SECONDS: TTL_SECONDS,
  });
  const jwt = new JwtService(new JwtConfigFactory(config).createJwtOptions());

  it('rejects a token signed with another secret', async () => {
    const forged = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { secret: OTHER_SECRET },
    );

    await expect(jwt.verifyAsync(forged)).rejects.toThrow(/invalid signature/);
  });

  it('rejects a token from another issuer', async () => {
    const otherIssuer = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { issuer: 'another-service' },
    );

    await expect(jwt.verifyAsync(otherIssuer)).rejects.toThrow(
      /jwt issuer invalid/,
    );
  });

  it('rejects a token for another audience', async () => {
    const otherAudience = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { audience: 'job-tracker-api:refresh' },
    );

    await expect(jwt.verifyAsync(otherAudience)).rejects.toThrow(
      /jwt audience invalid/,
    );
  });

  it('rejects a token signed with another HMAC algorithm and the same secret', async () => {
    const otherAlgorithm = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { algorithm: 'HS512' },
    );

    await expect(jwt.verifyAsync(otherAlgorithm)).rejects.toThrow(
      /invalid algorithm/,
    );
  });
});
