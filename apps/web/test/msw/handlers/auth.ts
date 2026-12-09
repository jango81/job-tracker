import { http, HttpResponse, type HttpHandler } from 'msw';

/**
 * Auth handlers and fixtures for MSW. Every response matches the API contract (see
 * `apps/api/src/auth/dto` and `apps/api/src/users/dto`), so a handler fixture fails the same
 * zod schema as a real response would.
 */

export const REFRESH_URL = '/api/v1/auth/refresh';
export const ME_URL = '/api/v1/auth/me';

/** Called with every request a handler answers, so a test can count calls and read headers. */
export type RequestObserver = (request: Request) => void;

export interface UserFixture {
  id: string;
  email: string;
  createdAt: string;
}

export function buildUser(overrides: Partial<UserFixture> = {}): UserFixture {
  return {
    id: '6f1c2d0e-3b1a-4c55-9a39-0d3f7f1e8a10',
    email: 'jane.doe@example.com',
    createdAt: '2026-11-07T10:15:30.000Z',
    ...overrides,
  };
}

/** The API's answer to a missing, invalid or expired token, as Problem Details. */
export function unauthenticatedResponse(instance: string): Response {
  return new HttpResponse(
    JSON.stringify({
      type: 'https://job-tracker.example/errors/unauthenticated',
      title: 'Authentication required',
      status: 401,
      detail: 'Authentication is required.',
      instance,
      requestId: 'test-request-id',
    }),
    {
      status: 401,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

/** The API's answer while it cannot serve the request, as Problem Details. */
export function unavailableResponse(instance: string): Response {
  return new HttpResponse(
    JSON.stringify({
      type: 'https://job-tracker.example/errors/service-unavailable',
      title: 'Service unavailable',
      status: 503,
      instance,
      requestId: 'test-request-id',
    }),
    {
      status: 503,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

/** Answers `POST /auth/refresh` with a new access token, as the API does. */
export function refreshSucceeds(
  token: string,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(REFRESH_URL, ({ request }) => {
    onRequest?.(request);
    return HttpResponse.json({
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: 900,
    });
  });
}

/** Answers `POST /auth/refresh` as the API does for a missing, invalid or expired refresh cookie. */
export function refreshFails(onRequest?: RequestObserver): HttpHandler {
  return http.post(REFRESH_URL, ({ request }) => {
    onRequest?.(request);
    return unauthenticatedResponse(REFRESH_URL);
  });
}

/** Answers `GET /auth/me` with the given account. */
export function meReturns(
  user: UserFixture,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(ME_URL, ({ request }) => {
    onRequest?.(request);
    return HttpResponse.json(user);
  });
}
