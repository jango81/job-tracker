import { http, HttpResponse, type HttpHandler } from 'msw';
import type { FieldProblem } from '../../../src/shared/api';

/**
 * Auth handlers and fixtures for MSW. Every response matches the API contract (see
 * `apps/api/src/auth/dto`, `apps/api/src/users/dto` and `apps/api/src/exceptions`), so a handler
 * fixture fails the same zod schema as a real response would.
 *
 * `instance` is the request path without the query, as the API sends it (`/api/v1/...`).
 */

export const LOGIN_URL = '/api/v1/auth/login';
export const REGISTER_URL = '/api/v1/auth/register';
export const REFRESH_URL = '/api/v1/auth/refresh';
export const ME_URL = '/api/v1/auth/me';

/** Called with every request a handler answers, so a test can count calls and read headers. */
export type RequestObserver = (request: Request) => void | Promise<void>;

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
  'validation-error': 'Request validation failed',
  unauthenticated: 'Authentication required',
  conflict: 'Conflict',
  'rate-limited': 'Too many requests',
  'application-not-found': 'Application not found',
  'service-unavailable': 'Service unavailable',
  'internal-error': 'Internal server error',
};

const PROBLEM_DETAILS: Readonly<Record<string, string>> = {
  'validation-error': 'One or more fields are invalid.',
  unauthenticated: 'Authentication is required.',
  // The register answer never echoes the email (`errors.md`, Authentication errors).
  conflict: 'The email address cannot be registered.',
  'rate-limited': 'Too many requests. Try again later.',
  'application-not-found': 'No application with the given id exists.',
  'service-unavailable': 'A required service is temporarily unavailable.',
  'internal-error': 'An unexpected error occurred.',
};

/** Extra members a problem document can carry, on top of the defaults. */
export interface ProblemExtra {
  retryAfterSeconds?: number;
  /** Field problems of a `validation-error`. */
  errors?: FieldProblem[];
  /** Replaces the default detail, for example the failed-login detail of the API. */
  detail?: string;
}

/**
 * A Problem Details response as the API sends it: `application/problem+json`, the type URI of
 * `errorType`, the title and the default detail the API uses for that type. `retryAfterSeconds`
 * is set for 429, `errors` for 400.
 */
export function problemResponse(
  status: number,
  errorType: string,
  instance: string,
  extra: ProblemExtra = {},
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
  return http.post(REFRESH_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: 900,
    });
  });
}

/** Answers `POST /auth/refresh` as the API does for a missing, invalid or expired refresh cookie. */
export function refreshFails(onRequest?: RequestObserver): HttpHandler {
  return http.post(REFRESH_URL, async ({ request }) => {
    await onRequest?.(request);
    return unauthenticatedResponse(REFRESH_URL);
  });
}

/** Answers `GET /auth/me` with the given account. */
export function meReturns(
  user: UserFixture,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(ME_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(user);
  });
}

/** Answers a sign-in with an access token, as `POST /auth/login` does (status 200). */
export function loginSucceeds(
  token: string,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(LOGIN_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json({
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: 900,
    });
  });
}

/** Answers a sign-up with an access token, as `POST /auth/register` does (status 201). */
export function registerSucceeds(
  token: string,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.post(REGISTER_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(
      { accessToken: token, tokenType: 'Bearer', expiresIn: 900 },
      { status: 201 },
    );
  });
}

/** Answers a credential endpoint with a Problem Details error. */
export function authFails(
  url: string,
  status: number,
  errorType: string,
  extra?: ProblemExtra,
): HttpHandler {
  return http.post(url, () => problemResponse(status, errorType, url, extra));
}

export const LOGOUT_URL = '/api/v1/auth/logout';

/** Answers `POST /auth/logout` with 204, as the API does whether or not a session was found. */
export function logoutSucceeds(onRequest?: RequestObserver): HttpHandler {
  return http.post(LOGOUT_URL, async ({ request }) => {
    await onRequest?.(request);
    return new HttpResponse(null, { status: 204 });
  });
}

/** Answers `POST /auth/logout` with an internal error, as the API does when it cannot serve it. */
export function logoutFails(onRequest?: RequestObserver): HttpHandler {
  return http.post(LOGOUT_URL, async ({ request }) => {
    await onRequest?.(request);
    return problemResponse(500, 'internal-error', LOGOUT_URL);
  });
}
