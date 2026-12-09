import axios from 'axios';
import { createAuthRefresh } from './auth-refresh';
import { toProblemDetailsError } from './problem-details';
import { getAccessToken } from './token-store';

const API_BASE_URL = '/api/v1';

/** Matches absolute (`https://host/x`) and protocol-relative (`//host/x`, `/\host/x`) URLs. */
const ABSOLUTE_URL_PATTERN = /^([a-z][a-z\d+.-]*:)?[/\\]{2}/i;

/**
 * The single HTTP client of the app. Nothing outside `shared/api` imports `axios` or calls `fetch`.
 *
 * Every request function takes `signal?: AbortSignal` and passes it on as
 * `api.get(url, { signal })`. Query hooks pass TanStack Query's signal through:
 * `queryFn: ({ signal }) => fetchX(signal)`, so leaving a page aborts its requests.
 */
export const api = axios.create({
  baseURL: API_BASE_URL,
  // Absolute request URLs stay under baseURL, so a request never leaves the API origin.
  allowAbsoluteUrls: false,
});

api.interceptors.request.use((config) => {
  // Read at request time, so a token set after this module loaded is used.
  const token = getAccessToken();
  // Defense in depth: the token is never attached to a URL that names a host.
  const isAbsoluteUrl =
    config.url !== undefined && ABSOLUTE_URL_PATTERN.test(config.url);
  if (token !== null && !isAbsoluteUrl) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const authRefresh = createAuthRefresh(api);

/** Refreshes the access token once for all callers; see `auth-refresh.ts`. */
export const refreshAccessToken = authRefresh.refreshAccessToken;

// Response interceptors are registered in this order, and axios runs them in
// registration order:
// 1. Token refresh and one retry on 401 (task 13.3). It must run BEFORE the problem
//    mapper, so a 401 is retried before it is turned into an error. A refused refresh
//    rethrows the original 401, which the mapper then turns into a `ProblemDetailsError`.
// 2. Problem Details mapper: turns `application/problem+json` responses into a
//    typed `ProblemDetailsError`; a problem body that fails its schema is logged and
//    thrown as a `ContractError`; every other failure is rethrown unchanged.
api.interceptors.response.use(
  (response) => response,
  authRefresh.handleUnauthorized,
);
api.interceptors.response.use((response) => response, toProblemDetailsError);
