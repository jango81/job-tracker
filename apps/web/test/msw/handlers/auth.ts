import { http, HttpResponse, type HttpHandler } from 'msw';

/**
 * Auth handlers and fixtures for MSW. Every response matches the API contract (see
 * `apps/api/src/auth/dto`, `apps/api/src/users/dto` and `apps/api/src/exceptions`), so a handler
 * fixture fails the same zod schema as a real response would.
 *
 * `instance` is the request path without the query, as the API sends it (`/api/v1/...`).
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

// The titles and the default details of the API (`apps/api/docs/errors.md`,
// `ProblemDetailsMapper.ERROR_DETAILS`). A response without its own detail gets these.
const PROBLEM_TITLES: Readonly<Record<string, string>> = {
  unauthenticated: 'Authentication required',
  'rate-limited': 'Too many requests',
  'service-unavailable': 'Service unavailable',
  'internal-error': 'Internal server error',
};

const PROBLEM_DETAILS: Readonly<Record<string, string>> = {
  unauthenticated: 'Authentication is required.',
  'rate-limited': 'Too many requests. Try again later.',
  'service-unavailable': 'A required service is temporarily unavailable.',
  'internal-error': 'An unexpected error occurred.',
};

/**
 * A Problem Details response as the API sends it: `application/problem+json`, the type URI of
 * `errorType`, the title and the default detail the API uses for that type. `retryAfterSeconds`
 * is set for 429.
 */
export function problemResponse(
  status: number,
  errorType: string,
  instance: string,
  extra: { retryAfterSeconds?: number } = {},
): Response {
  return new HttpResponse(
    JSON.stringify({
      type: `https://job-tracker.example/errors/${errorType}`,
      title: PROBLEM_TITLES[errorType] ?? errorType,
      status,
      detail: PROBLEM_DETAILS[errorType],
      instance,
      requestId: 'test-request-id',
      ...extra,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

/** The API's answer to a missing, invalid or expired token. */
export function unauthenticatedResponse(instance: string): Response {
  return problemResponse(401, 'unauthenticated', instance);
}

/** The API's answer while it cannot serve the request. */
export function unavailableResponse(instance: string): Response {
  return problemResponse(503, 'service-unavailable', instance);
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
