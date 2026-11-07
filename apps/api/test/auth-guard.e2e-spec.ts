import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AccessTokenService } from '@/auth/access-token.service.js';
import { ACCESS_TOKEN_ALGORITHM } from '@/auth/auth.constants.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { CurrentUser } from '@/common/decorators/current-user.decorator.js';
import { Public } from '@/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user.interface.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { createTestApp } from './utils/create-test-app.js';

const FIXTURE_ROUTE = 'test-fixtures/auth';
const PROTECTED_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}/me`;
const PUBLIC_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}/open`;
const USER_ID = '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60';
const SESSION_ID = '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12';
const OTHER_SECRET = 'another-secret-that-is-at-least-32-chars!';
const OTHER_ISSUER = 'another-service';
const OTHER_AUDIENCE = 'job-tracker-api:refresh';
/** Lifetime of hand-made tokens that must not fail on expiry. */
const VALID_FOR_SECONDS = 600;
/** Lifetime that makes a token expired the moment it is signed. */
const ALREADY_EXPIRED_SECONDS = -60;

/** Fixture routes: one protected route that echoes the caller, one public route. */
@Controller({ path: FIXTURE_ROUTE, version: API_VERSION })
class AuthFixtureController {
  @Get('me')
  whoAmI(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Get('open')
  @Public()
  open(): { ok: true } {
    return { ok: true };
  }
}

/** Encodes a JSON value as base64url, the way JWT segments are encoded. */
function encodeSegment(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** Asserts the generic unauthenticated problem document. */
function expectUnauthenticated(response: request.Response): void {
  expect(response.status).toBe(401);
  expect(response.headers['content-type']).toMatch(
    /application\/problem\+json/,
  );
  expect(response.body).toMatchObject({
    type: 'https://job-tracker.example/errors/unauthenticated',
    title: 'Authentication required',
    status: 401,
    detail: 'Authentication is required.',
  });
}

describe('global JWT guard (e2e)', () => {
  let app: NestExpressApplication;
  let accessTokens: AccessTokenService;
  let jwt: JwtService;
  let unboundJwt: JwtService;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [AuthFixtureController] });
    accessTokens = app.get(AccessTokenService, { strict: false });
    jwt = app.get(JwtService, { strict: false });
    const config =
      app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
    // Same secret and algorithm as the app, but without issuer and audience defaults.
    unboundJwt = new JwtService({
      secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
      signOptions: {
        algorithm: ACCESS_TOKEN_ALGORITHM,
        expiresIn: VALID_FOR_SECONDS,
      },
    });
  });

  /** Sends a request to the protected fixture route with the given access token. */
  function callProtected(token: string): request.Test {
    return request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', `Bearer ${token}`);
  }

  afterAll(async () => {
    await app.close();
  });

  it('passes the caller from a valid access token to @CurrentUser()', async () => {
    const { accessToken } = await accessTokens.issue(USER_ID, SESSION_ID);

    const response = await request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: USER_ID, sessionId: SESSION_ID });
  });

  it('lets a request to a @Public() route through without a token', async () => {
    const response = await request(app.getHttpServer()).get(PUBLIC_PATH);

    expect(response.status).toBe(200);
  });

  it('returns 401 unauthenticated without a token', async () => {
    const response = await request(app.getHttpServer()).get(PROTECTED_PATH);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for a malformed token', async () => {
    const response = await request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', 'Bearer not-a-jwt');

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for an expired token', async () => {
    const expired = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { expiresIn: ALREADY_EXPIRED_SECONDS },
    );

    const response = await request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', `Bearer ${expired}`);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for an unsigned token with alg none', async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const unsigned = `${encodeSegment({ alg: 'none', typ: 'JWT' })}.${encodeSegment(
      { sub: USER_ID, sid: SESSION_ID, iat: nowSeconds, exp: nowSeconds + 600 },
    )}.`;

    const response = await request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', `Bearer ${unsigned}`);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for a token signed with another secret', async () => {
    const forged = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { secret: OTHER_SECRET },
    );

    const response = await request(app.getHttpServer())
      .get(PROTECTED_PATH)
      .set('Authorization', `Bearer ${forged}`);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for a token from another issuer', async () => {
    const otherIssuer = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { issuer: OTHER_ISSUER },
    );

    const response = await callProtected(otherIssuer);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for a token for another audience', async () => {
    const otherAudience = await jwt.signAsync(
      { sub: USER_ID, sid: SESSION_ID },
      { audience: OTHER_AUDIENCE },
    );

    const response = await callProtected(otherAudience);

    expectUnauthenticated(response);
  });

  it('returns 401 unauthenticated for a token without issuer and audience', async () => {
    const unbound = await unboundJwt.signAsync({
      sub: USER_ID,
      sid: SESSION_ID,
    });

    const response = await callProtected(unbound);

    expectUnauthenticated(response);
  });
});
